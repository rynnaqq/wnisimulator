import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { FileRoomStore, type RoomRecord } from '../../apps/server/src/persistence';

const directories: string[] = [];

function room(code: string): RoomRecord {
  return {
    code,
    hostId: 'p1',
    status: 'lobby',
    players: [{ id: 'p1', name: 'Satu', character: 0, ready: false, connected: true, tokenHash: 'hash' }],
    game: null,
    requests: {},
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

afterEach(async () => {
  for (const directory of directories.splice(0)) await rm(directory, { recursive: true, force: true });
});

describe('FileRoomStore', () => {
  it('atomically persists complete room snapshots across adapter restarts', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'wni-store-'));
    directories.push(directory);
    const file = join(directory, 'rooms.json');
    const first = new FileRoomStore(file);
    const saved = room('ABC234');
    await first.save(saved);
    saved.players[0].name = 'mutated after save';
    await first.close();

    const second = new FileRoomStore(file);
    const loaded = await second.loadAll();
    expect(loaded).toHaveLength(1);
    expect(loaded[0].players[0].name).toBe('Satu');
    expect(JSON.parse(await readFile(file, 'utf8')).rooms[0].code).toBe('ABC234');

    loaded[0].players[0].ready = true;
    loaded[0].requests.request0001 = { bodyHash: 'body', ok: true, version: 1 };
    await second.save(loaded[0]);
    const third = new FileRoomStore(file);
    expect((await third.loadAll())[0]).toMatchObject({
      players: [{ ready: true }],
      requests: { request0001: { version: 1 } },
    });
  });

  it('deletes a room durably', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'wni-store-'));
    directories.push(directory);
    const file = join(directory, 'rooms.json');
    const store = new FileRoomStore(file);
    await store.save(room('ABC234'));
    await store.delete('ABC234');
    expect(await new FileRoomStore(file).loadAll()).toEqual([]);
  });
});
