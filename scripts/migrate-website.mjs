import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { cloudflareApi, readCloudState, writeCloudState } from './cloudflare-client.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const website = path.resolve(root, '../Website');

const tablePrimaryKeys = Object.freeze({
  projects: 'id',
  site_settings: 'singleton',
  leads: 'id',
  users: 'id',
  sessions: 'token_hash',
  rate_limits: 'bucket_key',
});

function comparable(value) {
  if (typeof value === 'bigint') return value.toString();
  if (value instanceof ArrayBuffer) return Buffer.from(value).toString('base64');
  if (ArrayBuffer.isView(value)) return Buffer.from(value.buffer, value.byteOffset, value.byteLength).toString('base64');
  return value;
}

function sameValue(left, right) {
  if ((typeof left === 'bigint' && typeof right === 'number') || (typeof left === 'number' && typeof right === 'bigint')) {
    return Number.isSafeInteger(Number(left)) && Number(left) === Number(right);
  }
  return Object.is(comparable(left), comparable(right));
}

/**
 * Insert source rows without modifying existing destination rows, then verify every
 * source column. Extra destination rows are intentionally allowed so a safe rerun
 * does not reject leads or other records created after the initial migration.
 */
export async function migrateTableRows(table, rows, query) {
  const primaryKey = tablePrimaryKeys[table];
  if (!primaryKey) throw new Error('Unexpected source table.');

  for (const row of rows) {
    const columns = Object.keys(row);
    if (
      columns.length === 0
      || !columns.includes(primaryKey)
      || columns.some(column => !/^[a-z_]+$/.test(column))
    ) {
      throw new Error('Unexpected source schema identifier.');
    }

    const parameters = columns.map(column => row[column]);
    await query(
      `INSERT OR IGNORE INTO ${table} (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`,
      parameters,
    );

    const destination = await query(
      `SELECT ${columns.join(', ')} FROM ${table} WHERE ${primaryKey} = ?`,
      [row[primaryKey]],
    );
    if (
      destination.length !== 1
      || columns.some(column => !sameValue(row[column], destination[0]?.[column]))
    ) {
      throw new Error(`The ${table} migration requires conflict review; an existing row was not overwritten.`);
    }
  }
  return rows.length;
}

export async function main(arguments_ = process.argv.slice(2)) {
  const state = readCloudState();
  const target = arguments_.find(value => value.startsWith('--target='))?.slice(9);
  if (!['preview', 'production'].includes(target)) throw new Error('Choose --target=preview or --target=production.');
  const databaseId = state[target]?.databaseId;
  if (!databaseId) throw new Error('Run cloudflare-prepare.mjs --apply first.');
  const snapshot = process.env.WEBSITE_MIGRATION_SNAPSHOT || path.resolve(root, '../.integration-private/2026-10-19/website-original.sqlite');
  if (!fs.existsSync(snapshot)) throw new Error('A consistent private SQLite snapshot is required.');

  async function query(sql, params = []) {
    const result = await cloudflareApi(`/accounts/${state.accountId}/d1/database/${databaseId}/query`, {
      method: 'POST', body: { sql, params },
    });
    if (!Array.isArray(result) || result.some(statement => statement.success === false)) {
      throw new Error('A private database migration query failed. No row data was logged.');
    }
    return result.at(-1)?.results || [];
  }

  const migrations = [
    path.join(website, 'cloudflare/migrations/0001_initial.sql'),
    path.join(website, 'cloudflare/migrations/0002_uploads.sql'),
    path.join(root, 'cloudflare/migrations/0001_beta.sql'),
  ];
  for (const file of migrations) {
    if (!fs.existsSync(file)) throw new Error(`Migration schema is not ready: ${path.basename(file)}`);
    await query(fs.readFileSync(file, 'utf8'));
  }

  const source = new DatabaseSync(snapshot, { readOnly: true });
  const counts = {};
  try {
    for (const table of Object.keys(tablePrimaryKeys)) {
      const rows = source.prepare(`SELECT * FROM ${table}`).all();
      counts[table] = await migrateTableRows(table, rows, query);
    }
  } finally {
    source.close();
  }

  state.migrationCompleted = { ...state.migrationCompleted, [target]: new Date().toISOString() };
  writeCloudState(state);
  console.log(JSON.stringify({ migrated: true, environment: target, tableCounts: counts, uploadFilesAtInitialSnapshot: 0 }));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : 'Website migration failed.');
    process.exitCode = 1;
  });
}
