import fs from 'node:fs';
import { mkdir, chmod, stat, unlink } from 'node:fs/promises';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { tsImport } from 'tsx/esm/api';
import { cloudflareApi, readCloudState } from './cloudflare-client.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const website = path.resolve(root, '../Website');
const wrangler = path.join(website, 'node_modules/wrangler/bin/wrangler.js');
const workerConfig = path.join(website, 'cloudflare/wrangler.jsonc');

function integerOption(value, name, minimum, maximum) {
  if (!/^\d+$/.test(value ?? '')) throw new Error(`${name} must be an integer from ${minimum} to ${maximum}.`);
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < minimum || number > maximum) {
    throw new Error(`${name} must be an integer from ${minimum} to ${maximum}.`);
  }
  return number;
}

export function parseMaintenanceArguments(arguments_) {
  const [command, ...options] = arguments_;
  if (!['backup', 'purge-leads', 'retry-notifications'].includes(command)) {
    throw new Error('Choose backup, purge-leads, or retry-notifications.');
  }

  let target;
  let output;
  let days = 365;
  let limit = 50;
  let apply = false;
  for (let index = 0; index < options.length; index += 1) {
    const option = options[index];
    if (option.startsWith('--target=')) {
      if (target !== undefined) throw new Error('--target may only be provided once.');
      target = option.slice('--target='.length);
      continue;
    }
    if (option.startsWith('--output=')) {
      if (command !== 'backup' || output !== undefined) throw new Error('Invalid --output option.');
      output = option.slice('--output='.length);
      continue;
    }
    if (option === '--output') {
      if (command !== 'backup' || output !== undefined || !options[index + 1] || options[index + 1].startsWith('--')) {
        throw new Error('--output requires one file path.');
      }
      output = options[index + 1];
      index += 1;
      continue;
    }
    if (option.startsWith('--days=')) {
      if (command !== 'purge-leads') throw new Error('--days is only valid for purge-leads.');
      days = integerOption(option.slice('--days='.length), '--days', 1, 36_500);
      continue;
    }
    if (option.startsWith('--limit=')) {
      if (command !== 'retry-notifications') throw new Error('--limit is only valid for retry-notifications.');
      limit = integerOption(option.slice('--limit='.length), '--limit', 1, 100);
      continue;
    }
    if (option === '--apply') {
      if (command === 'backup') throw new Error('--apply is not valid for backup.');
      if (apply) throw new Error('--apply may only be provided once.');
      apply = true;
      continue;
    }
    throw new Error('Unknown maintenance option.');
  }

  if (!['preview', 'production'].includes(target)) {
    throw new Error('Choose --target=preview or --target=production explicitly.');
  }
  if (output !== undefined && !output.trim()) throw new Error('--output requires one file path.');

  if (command === 'backup') return { command, target, ...(output ? { output } : {}) };
  if (command === 'purge-leads') return { command, target, days, apply };
  if (!apply) throw new Error('Notification retry sends messages; run it again with --apply.');
  return { command, target, limit, apply };
}

class RemoteD1Statement {
  constructor(execute, sql, values = []) {
    this.execute = execute;
    this.sql = sql;
    this.values = values;
  }

  bind(...values) {
    return new RemoteD1Statement(this.execute, this.sql, values);
  }

  async all() {
    return this.execute(this.sql, this.values);
  }

  async first(columnName) {
    const result = await this.all();
    if (result.success === false) throw new Error('A remote D1 maintenance query failed.');
    const row = result.results?.[0];
    if (!row) return null;
    return columnName === undefined ? row : row[columnName] ?? null;
  }

  async run() {
    return this.execute(this.sql, this.values);
  }
}

export function createRemoteD1(execute) {
  if (typeof execute !== 'function') throw new Error('A remote D1 query executor is required.');
  return {
    prepare(sql) {
      if (typeof sql !== 'string' || !sql.trim()) throw new Error('A D1 query is required.');
      return new RemoteD1Statement(execute, sql);
    },
    async batch(statements) {
      const results = [];
      for (const statement of statements) results.push(await statement.run());
      return results;
    },
  };
}

function defaultBackupPath(target, now = new Date()) {
  const timestamp = now.toISOString().replace(/[:.]/g, '-');
  return path.join(root, '.data', 'backups', 'cloudflare', target, `ruang-${target}-${timestamp}.sql`);
}

function runWrangler(arguments_) {
  return spawnSync(process.execPath, [wrangler, ...arguments_], {
    cwd: root,
    encoding: 'utf8',
    stdio: 'pipe',
    timeout: 10 * 60_000,
    windowsHide: true,
  });
}

export async function exportD1Backup({ target, databaseName, destination, run = runWrangler }) {
  if (!['preview', 'production'].includes(target)) throw new Error('Invalid backup target.');
  if (!databaseName || typeof databaseName !== 'string') throw new Error('The target D1 database is unavailable.');
  const resolvedDestination = path.resolve(destination);
  if (fs.existsSync(resolvedDestination)) throw new Error('Backup destination already exists; no file was overwritten.');
  await mkdir(path.dirname(resolvedDestination), { recursive: true });

  const arguments_ = [
    'd1', 'export', databaseName,
    '--remote',
    '--skip-confirmation',
    '--output', resolvedDestination,
    '--config', workerConfig,
  ];
  if (target === 'preview') arguments_.push('--env', 'preview');

  let completed = false;
  try {
    const result = run(arguments_);
    if (result?.error || result?.status !== 0 || !fs.existsSync(resolvedDestination)) {
      throw new Error('Cloudflare D1 backup export failed. No command output or database content was logged.');
    }
    const information = await stat(resolvedDestination);
    if (!information.isFile() || information.size === 0) throw new Error('Cloudflare D1 backup export produced an empty file.');
    await chmod(resolvedDestination, 0o600);
    completed = true;
    return { destination: resolvedDestination, bytes: information.size };
  } finally {
    if (!completed) await unlink(resolvedDestination).catch(() => undefined);
  }
}

export function safeMaintenanceOutput(environment, result) {
  return { backup: true, environment, bytes: result.bytes };
}

function installWebsitePlatform(database) {
  const unavailableUploads = {
    async get() { return null; },
    async put() { throw new Error('Uploads are unavailable during database maintenance.'); },
  };
  Object.defineProperty(globalThis, '__RUANG_PLATFORM', {
    value: { DB: database, UPLOADS: unavailableUploads },
    configurable: true,
    enumerable: false,
    writable: true,
  });
}

async function websiteModules() {
  const database = await tsImport(pathToFileURL(path.join(website, 'lib/db.ts')).href, import.meta.url);
  const notifications = await tsImport(pathToFileURL(path.join(website, 'lib/notifications.ts')).href, import.meta.url);
  return { database, notifications };
}

export async function runDatabaseMaintenance(command, remoteDatabase, now = new Date()) {
  installWebsitePlatform(remoteDatabase);
  const { database, notifications } = await websiteModules();
  try {
    if (command.command === 'purge-leads') {
      const cutoff = new Date(now.getTime() - command.days * 86_400_000).toISOString();
      if (!command.apply) {
        const matched = await database.countLeadsBefore(cutoff);
        return { command: command.command, applied: false, matched, days: command.days };
      }
      const deleted = await database.purgeLeadsBefore(cutoff);
      return { command: command.command, applied: true, deleted, days: command.days };
    }

    if (command.command === 'retry-notifications') {
      if (!process.env.RESEND_API_KEY || !process.env.NOTIFICATION_FROM || !process.env.NOTIFICATION_TO) {
        throw new Error('Notification delivery environment is incomplete; nothing was sent.');
      }
      const summary = await notifications.retryPendingNotifications(command.limit);
      return { command: command.command, applied: true, ...summary };
    }

    throw new Error('Unsupported database maintenance command.');
  } finally {
    await database.closeDatabase();
  }
}

async function remoteExecutor(state, databaseId) {
  return async (sql, params = []) => {
    const response = await cloudflareApi(`/accounts/${state.accountId}/d1/database/${databaseId}/query`, {
      method: 'POST',
      body: { sql, params },
    });
    if (!Array.isArray(response) || response.length === 0 || response.some(result => result.success === false)) {
      throw new Error('A remote D1 maintenance query failed. No query values were logged.');
    }
    const result = response.at(-1);
    return {
      success: result.success !== false,
      results: result.results ?? [],
      meta: { changes: Number(result.meta?.changes ?? 0) },
    };
  };
}

export async function main(arguments_ = process.argv.slice(2)) {
  const command = parseMaintenanceArguments(arguments_);
  const state = readCloudState();
  const target = state[command.target];
  if (!target?.databaseId || !target?.databaseName || !state.accountId) {
    throw new Error('Cloudflare database state is incomplete. Run cloudflare-prepare.mjs first.');
  }

  if (command.command === 'backup') {
    const destination = command.output ? path.resolve(command.output) : defaultBackupPath(command.target);
    const result = await exportD1Backup({
      target: command.target,
      databaseName: target.databaseName,
      destination,
    });
    console.log(JSON.stringify(safeMaintenanceOutput(command.target, result)));
    return;
  }

  const execute = await remoteExecutor(state, target.databaseId);
  const result = await runDatabaseMaintenance(command, createRemoteD1(execute));
  console.log(JSON.stringify({ environment: command.target, ...result }));
  if (result.failed > 0) process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : 'Cloud maintenance failed.');
    process.exitCode = 1;
  });
}
