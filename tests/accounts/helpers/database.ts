import { readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { PGlite } from '@electric-sql/pglite';

const projectRoot = fileURLToPath(new URL('../../../', import.meta.url));

async function oneMigration(suffix: string): Promise<string> {
  const migrationsDir = resolve(projectRoot, 'supabase/migrations');
  const names = (await readdir(migrationsDir))
    .filter((name) => name.endsWith(suffix));
  if (names.length !== 1) {
    throw new Error(`Expected one ${suffix} migration, found ${names.length}`);
  }
  return readFile(resolve(migrationsDir, names[0]), 'utf8');
}

export async function createLegacyAccountDatabase(): Promise<PGlite> {
  const db = new PGlite();
  const [bootstrap, multiplayerMigration, accountMigration] = await Promise.all([
    readFile(
      resolve(projectRoot, 'tests/cloud/fixtures/supabase-bootstrap.sql'),
      'utf8',
    ),
    oneMigration('_wni_multiplayer.sql'),
    oneMigration('_username_accounts.sql'),
  ]);

  try {
    await db.exec(bootstrap);
    await db.exec(`
      create table auth.users (
        id uuid primary key
      );

      create table auth.sessions (
        id uuid primary key,
        user_id uuid not null references auth.users(id) on delete cascade
      );

      revoke all on auth.users, auth.sessions
        from public, anon, authenticated, service_role;
    `);
    await db.exec(multiplayerMigration);
    await db.exec(accountMigration);
    return db;
  } catch (error) {
    await db.close();
    throw error;
  }
}

export async function createAccountDatabase(): Promise<PGlite> {
  const db = await createLegacyAccountDatabase();
  try {
    await db.exec(await oneMigration('_remove_account_recovery.sql'));
    return db;
  } catch (error) {
    await db.close();
    throw error;
  }
}

export async function asRole<T>(
  db: PGlite,
  role: 'anon' | 'authenticated' | 'service_role',
  work: () => Promise<T>,
): Promise<T> {
  await db.exec(`set role ${role}`);
  try {
    return await work();
  } finally {
    await db.exec('reset role');
  }
}
