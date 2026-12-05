import { readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { PGlite, type Transaction } from '@electric-sql/pglite';
import type { CloudStore } from '../../../packages/cloud/src/types.ts';
import {
  SupabaseRpcStore,
  type RpcClient,
  type RpcResult,
} from '../../../supabase/functions/game/rpc-store.ts';

const projectRoot = fileURLToPath(new URL('../../../', import.meta.url));

function json(value: unknown): string {
  return JSON.stringify(value);
}

function rpcError(error: unknown): RpcResult {
  const detail = error as { code?: unknown; message?: unknown };
  return {
    data: null,
    error: {
      ...(typeof detail.code === 'string' ? { code: detail.code } : {}),
      message: typeof detail.message === 'string' ? detail.message : 'Database RPC failed',
    },
  };
}

async function scalar(
  tx: Transaction,
  sql: string,
  params: unknown[],
): Promise<RpcResult> {
  const result = await tx.query<{ data: unknown }>(sql, params);
  return { data: result.rows[0]?.data ?? null, error: null };
}

async function callRpc(
  tx: Transaction,
  name: string,
  args: Record<string, unknown>,
): Promise<RpcResult> {
  switch (name) {
    case 'wni_find_room':
      return scalar(
        tx,
        'select public.wni_find_room(p_user_id => $1::uuid) as data',
        [args.p_user_id],
      );
    case 'wni_load_room':
      return scalar(
        tx,
        'select public.wni_load_room(p_code => $1::text) as data',
        [args.p_code],
      );
    case 'wni_read_request':
      return scalar(
        tx,
        `select public.wni_read_request(
          p_user_id => $1::uuid,
          p_request_id => $2::text
        ) as data`,
        [args.p_user_id, args.p_request_id],
      );
    case 'wni_commit_room':
      return scalar(
        tx,
        `select public.wni_commit_room(
          p_actor => $1::uuid,
          p_request_id => $2::text,
          p_fingerprint => $3::text,
          p_expected_revision => $4::bigint,
          p_record => $5::jsonb,
          p_views => $6::jsonb,
          p_response => $7::jsonb
        ) as data`,
        [
          args.p_actor,
          args.p_request_id,
          args.p_fingerprint,
          args.p_expected_revision,
          json(args.p_record),
          json(args.p_views),
          json(args.p_response),
        ],
      );
    case 'wni_rate_limit':
      return scalar(
        tx,
        'select public.wni_rate_limit(p_user_id => $1::uuid) as data',
        [args.p_user_id],
      );
    default:
      return {
        data: null,
        error: { code: '42883', message: `RPC ${name} is not whitelisted` },
      };
  }
}

async function multiplayerMigration(): Promise<string> {
  const migrationsDir = resolve(projectRoot, 'supabase/migrations');
  const names = (await readdir(migrationsDir))
    .filter((name) => name.endsWith('_wni_multiplayer.sql'));
  if (names.length !== 1) {
    throw new Error(`Expected one WNI multiplayer migration, found ${names.length}`);
  }
  const continuationNames = (await readdir(migrationsDir))
    .filter((name) => name.endsWith('_computer_players.sql') || name.endsWith('_host_continuation.sql'))
    .sort();
  return (await Promise.all([names[0], ...continuationNames].map((name) => readFile(resolve(migrationsDir, name), 'utf8')))).join('\n');
}

export async function createPgCloudStore(): Promise<{
  store: CloudStore;
  db: PGlite;
  close: () => Promise<void>;
}> {
  const db = new PGlite();
  const [bootstrap, migration] = await Promise.all([
    readFile(
      resolve(projectRoot, 'tests/cloud/fixtures/supabase-bootstrap.sql'),
      'utf8',
    ),
    multiplayerMigration(),
  ]);

  try {
    await db.exec(bootstrap);
    await db.exec(migration);
  } catch (error) {
    await db.close();
    throw error;
  }

  const rpcClient: RpcClient = {
    async rpc(name, args = {}) {
      try {
        return await db.transaction(async (tx) => {
          await tx.exec('set local role service_role');
          return callRpc(tx, name, args);
        });
      } catch (error) {
        return rpcError(error);
      }
    },
  };

  let closed = false;
  return {
    store: new SupabaseRpcStore(rpcClient),
    db,
    close: async () => {
      if (closed) return;
      closed = true;
      await db.close();
    },
  };
}
