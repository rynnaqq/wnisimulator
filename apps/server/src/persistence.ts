import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { Pool } from 'pg';
import type { GameState } from '../../../packages/game/src/types';

export interface StoredPlayer {
  id: string;
  name: string;
  character: number;
  ready: boolean;
  connected: boolean;
  tokenHash: string;
  isBot?: boolean;
}

export interface StoredRequest {
  bodyHash: string;
  ok: boolean;
  version: number;
}

export interface RoomRecord {
  code: string;
  hostId: string;
  status: 'lobby' | 'playing' | 'finished' | 'abandoned';
  players: StoredPlayer[];
  game: GameState | null;
  requests: Record<string, StoredRequest>;
  createdAt: string;
  updatedAt: string;
  nextBotActionAt?: number;
}

export interface RoomStore {
  loadAll(): Promise<RoomRecord[]>;
  save(room: RoomRecord): Promise<void>;
  delete(code: string): Promise<void>;
  close(): Promise<void>;
}

function copy<T>(value: T): T {
  return structuredClone(value);
}

export class FileRoomStore implements RoomStore {
  private readonly file: string;
  private rooms = new Map<string, RoomRecord>();
  private loaded = false;
  private tail: Promise<void> = Promise.resolve();

  constructor(file = process.env.ROOM_STORE_FILE || '.data/rooms.json') {
    this.file = resolve(file);
  }

  async loadAll(): Promise<RoomRecord[]> {
    if (!this.loaded) {
      try {
        const parsed = JSON.parse(await readFile(this.file, 'utf8')) as { rooms?: RoomRecord[] };
        for (const room of parsed.rooms ?? []) this.rooms.set(room.code, room);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      }
      this.loaded = true;
    }
    return [...this.rooms.values()].map(copy);
  }

  save(room: RoomRecord): Promise<void> {
    return this.enqueue(async () => {
      await this.loadAll();
      const next = new Map(this.rooms);
      next.set(room.code, copy(room));
      await this.flush(next);
      this.rooms = next;
    });
  }

  delete(code: string): Promise<void> {
    return this.enqueue(async () => {
      await this.loadAll();
      const next = new Map(this.rooms);
      next.delete(code);
      await this.flush(next);
      this.rooms = next;
    });
  }

  async close(): Promise<void> {
    await this.tail;
  }

  private enqueue(operation: () => Promise<void>): Promise<void> {
    const next = this.tail.then(operation, operation);
    this.tail = next.catch(() => undefined);
    return next;
  }

  private async flush(rooms: Map<string, RoomRecord>): Promise<void> {
    await mkdir(dirname(this.file), { recursive: true });
    const temporary = `${this.file}.${process.pid}.${Date.now()}.tmp`;
    await writeFile(temporary, JSON.stringify({ rooms: [...rooms.values()] }), { encoding: 'utf8', mode: 0o600 });
    await rename(temporary, this.file);
  }
}

export class PostgresRoomStore implements RoomStore {
  private readonly pool: Pool;
  private ready: Promise<void> | null = null;

  constructor(connectionString: string) {
    this.pool = new Pool({ connectionString });
  }

  async loadAll(): Promise<RoomRecord[]> {
    await this.ensureTable();
    const result = await this.pool.query<{ data: RoomRecord }>('SELECT data FROM wni_rooms');
    return result.rows.map(({ data }) => copy(data));
  }

  async save(room: RoomRecord): Promise<void> {
    await this.ensureTable();
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `INSERT INTO wni_rooms (code, data, updated_at) VALUES ($1, $2::jsonb, NOW())
         ON CONFLICT (code) DO UPDATE SET data = EXCLUDED.data, updated_at = NOW()`,
        [room.code, JSON.stringify(room)],
      );
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async delete(code: string): Promise<void> {
    await this.ensureTable();
    await this.pool.query('DELETE FROM wni_rooms WHERE code = $1', [code]);
  }

  async close(): Promise<void> {
    await this.pool.end();
  }

  private ensureTable(): Promise<void> {
    this.ready ??= this.pool.query(
      `CREATE TABLE IF NOT EXISTS wni_rooms (
        code varchar(6) PRIMARY KEY,
        data jsonb NOT NULL,
        updated_at timestamptz NOT NULL DEFAULT NOW()
      )`,
    ).then(() => undefined);
    return this.ready;
  }
}

export function createRoomStore(): RoomStore {
  return process.env.DATABASE_URL
    ? new PostgresRoomStore(process.env.DATABASE_URL)
    : new FileRoomStore();
}
