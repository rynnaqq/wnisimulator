import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

// These are executable Node CLIs. Importing them must not run their main routines.
// @ts-ignore JavaScript CLI modules intentionally have no declaration file.
import { migrateTableRows } from '../scripts/migrate-website.mjs';
// @ts-ignore JavaScript CLI modules intentionally have no declaration file.
import { createRemoteD1, exportD1Backup, parseMaintenanceArguments, runDatabaseMaintenance, safeMaintenanceOutput } from '../scripts/cloud-maintenance.mjs';

type QueryResult = {
  results?: Array<Record<string, unknown>>;
  success: boolean;
  meta?: { changes?: number };
};

function sqliteExecutor(database: DatabaseSync) {
  return async (sql: string, params: SQLInputValue[]): Promise<QueryResult> => {
    const statement = database.prepare(sql);
    if (/^\s*(SELECT|PRAGMA)/i.test(sql)) {
      return { success: true, results: statement.all(...params) as Array<Record<string, unknown>>, meta: { changes: 0 } };
    }
    const result = statement.run(...params);
    return { success: true, results: [], meta: { changes: Number(result.changes) } };
  };
}

describe('website snapshot migration conflict checks', () => {
  it('rejects a conflicting destination row without exposing row values', async () => {
    const calls: Array<{ sql: string; params: unknown[] }> = [];
    const query = async (sql: string, params: unknown[]) => {
      calls.push({ sql, params });
      if (/^INSERT/i.test(sql)) return [];
      return [{ id: 'project-private-id', slug: 'remote-private-slug', status: 'published' }];
    };

    let message = '';
    try {
      await migrateTableRows('projects', [
        { id: 'project-private-id', slug: 'local-private-slug', status: 'published' },
      ], query);
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }

    expect(message).toMatch(/projects migration requires conflict review/i);
    expect(message).not.toMatch(/project-private-id|local-private-slug|remote-private-slug/i);
    expect(calls.at(-1)).toEqual({
      sql: 'SELECT id, slug, status FROM projects WHERE id = ?',
      params: ['project-private-id'],
    });
  });

  it('allows destination-only rows while verifying every source column', async () => {
    const calls: Array<{ sql: string; params: unknown[] }> = [];
    const source = { id: 'p-1', slug: 'same', status: 'draft', featured_order: 7 };
    const query = async (sql: string, params: unknown[]) => {
      calls.push({ sql, params });
      if (/^INSERT/i.test(sql)) return [];
      return [source];
    };

    await expect(migrateTableRows('projects', [source], query)).resolves.toBe(1);
    expect(calls.some(({ sql }) => /COUNT\s*\(/i.test(sql))).toBe(false);
    expect(calls.at(-1)?.sql).toBe('SELECT id, slug, status, featured_order FROM projects WHERE id = ?');
  });
});

describe('Cloudflare maintenance CLI', () => {
  it('requires an explicit environment and keeps lead purge in dry-run mode by default', () => {
    expect(() => parseMaintenanceArguments(['purge-leads', '--days=30'])).toThrow(/target/i);
    expect(parseMaintenanceArguments(['purge-leads', '--target=preview', '--days=30'])).toEqual({
      command: 'purge-leads',
      target: 'preview',
      days: 30,
      apply: false,
    });
  });

  it('does not repeat unknown option values or local backup paths in log output', () => {
    expect(() => parseMaintenanceArguments([
      'backup', '--target=preview', '--credential=private-value',
    ])).toThrowError(expect.not.objectContaining({ message: expect.stringContaining('private-value') }));
    expect(safeMaintenanceOutput('preview', {
      destination: 'C:\\Users\\private-name\\snapshot.sql',
      bytes: 123,
    })).toEqual({ backup: true, environment: 'preview', bytes: 123 });
  });

  it('requires apply before a notification retry can send messages', () => {
    expect(() => parseMaintenanceArguments(['retry-notifications', '--target=production'])).toThrow(/--apply/i);
    expect(parseMaintenanceArguments([
      'retry-notifications', '--target=production', '--limit=25', '--apply',
    ])).toEqual({ command: 'retry-notifications', target: 'production', limit: 25, apply: true });
  });

  it('passes bound values through the remote D1 adapter and reports mutation counts', async () => {
    const database = new DatabaseSync(':memory:');
    database.exec('CREATE TABLE queue (id TEXT PRIMARY KEY, state TEXT NOT NULL); INSERT INTO queue VALUES (\'a\', \'pending\');');
    try {
      const remote = createRemoteD1(sqliteExecutor(database));
      const row = await remote.prepare('SELECT id, state FROM queue WHERE id = ?').bind('a').first();
      const result = await remote.prepare('UPDATE queue SET state = ? WHERE id = ?').bind('sent', 'a').run();

      expect(row).toEqual({ id: 'a', state: 'pending' });
      expect(result.success).toBe(true);
      expect(result.meta?.changes).toBe(1);
      expect(database.prepare('SELECT state FROM queue WHERE id = ?').get('a')).toEqual({ state: 'sent' });
    } finally {
      database.close();
    }
  });

  it('uses the website database API for dry-run and applied cloud lead retention', async () => {
    const database = new DatabaseSync(':memory:');
    database.exec(readFileSync(path.resolve('../Website/cloudflare/migrations/0001_initial.sql'), 'utf8'));
    const now = new Date();
    const oldDate = new Date(now.getTime() - 400 * 86_400_000).toISOString();
    const recentDate = new Date(now.getTime() - 10 * 86_400_000).toISOString();
    database.prepare('INSERT INTO projects VALUES (?, ?, ?, ?, ?, ?, ?)').run('p', 'p', 'published', 1, recentDate, '{}', recentDate);
    database.prepare('INSERT INTO site_settings VALUES (1, ?, ?)').run('{}', recentDate);
    const insert = database.prepare(`
      INSERT INTO leads
        (id, submission_id, payload, created_at, consent_at, status, notification_status)
      VALUES (?, ?, ?, ?, ?, 'new', 'pending')
    `);
    insert.run('old', 'old-submission', '{}', oldDate, oldDate);
    insert.run('recent', 'recent-submission', '{}', recentDate, recentDate);
    const remote = createRemoteD1(sqliteExecutor(database));

    try {
      const dryRun = await runDatabaseMaintenance(
        { command: 'purge-leads', target: 'preview', days: 365, apply: false },
        remote,
        now,
      );
      expect(dryRun).toEqual({ command: 'purge-leads', applied: false, matched: 1, days: 365 });
      expect(database.prepare('SELECT COUNT(*) AS count FROM leads').get()).toEqual({ count: 2 });

      const applied = await runDatabaseMaintenance(
        { command: 'purge-leads', target: 'preview', days: 365, apply: true },
        remote,
        now,
      );
      expect(applied).toEqual({ command: 'purge-leads', applied: true, deleted: 1, days: 365 });
      expect(database.prepare('SELECT id FROM leads ORDER BY id').all()).toEqual([{ id: 'recent' }]);
    } finally {
      database.close();
    }
  });

  it('exports a private backup without overwriting an existing destination', async () => {
    const directory = mkdtempSync(path.join(os.tmpdir(), 'ruang-cloud-backup-'));
    const destination = path.join(directory, 'snapshot.sql');
    const calls: string[][] = [];
    const run = (arguments_: string[]) => {
      calls.push(arguments_);
      writeFileSync(destination, 'CREATE TABLE example (id TEXT);\n', { flag: 'wx' });
      return { status: 0, error: undefined };
    };

    const result = await exportD1Backup({
      target: 'preview',
      databaseName: 'ruang-website-preview',
      destination,
      run,
    });

    expect(result).toEqual({ destination, bytes: 32 });
    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain('--remote');
    expect(calls[0]).toContain('--skip-confirmation');
    expect(calls[0]).toContain('--env');
    expect(calls[0]).toContain('preview');
    if (process.platform !== 'win32') expect(statSync(destination).mode & 0o777).toBe(0o600);
    await expect(exportD1Backup({
      target: 'preview',
      databaseName: 'ruang-website-preview',
      destination,
      run,
    })).rejects.toThrow(/already exists/i);
  });
});
