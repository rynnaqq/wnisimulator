import { describe, expect, it } from 'vitest';
import { createCloudService } from '../../packages/cloud/src/index.ts';
import type {
  CloudCommand, CloudRoom, CloudStore, CommitInput, CommitResult, Projection, SavedRequest,
} from '../../packages/cloud/src/types.ts';
import { MAX_ADMIN_CASH } from '../../packages/game/src/admin-abuse.ts';

const A = '10000000-0000-4000-8000-000000000001';
const B = '20000000-0000-4000-8000-000000000002';
const C = '30000000-0000-4000-8000-000000000003';
const D = '40000000-0000-4000-8000-000000000004';

const clone = <T>(value: T): T => structuredClone(value);
const command = (event: string, requestId: string, code?: string, payload?: unknown): CloudCommand => ({
  event, requestId, ...(code ? { code } : {}), ...(payload === undefined ? {} : { payload }),
});

class AbuseStore implements CloudStore {
  rooms = new Map<string, CloudRoom>();
  requests = new Map<string, SavedRequest>();
  projections = new Map<string, Projection>();
  memberships = new Map<string, string>();
  conflicts = 0;
  commits = 0;

  async findRoom(userId: string) { return this.memberships.get(userId) ?? null; }
  async loadRoom(code: string) { return clone(this.rooms.get(code) ?? null); }
  async readRequest(userId: string, requestId: string) { return clone(this.requests.get(`${userId}:${requestId}`) ?? null); }
  async rateLimit() { return true; }
  async commit(input: CommitInput): Promise<CommitResult> {
    this.commits += 1;
    const receipt = `${input.actor}:${input.requestId}`;
    const saved = this.requests.get(receipt);
    if (saved) return saved.fingerprint === input.fingerprint
      ? { status: 'duplicate', response: clone(saved.response), fingerprint: saved.fingerprint }
      : { status: 'request_mismatch' };
    if (this.conflicts > 0) { this.conflicts -= 1; return { status: 'conflict' }; }
    const current = this.rooms.get(input.record.code);
    if ((current?.revision ?? 0) !== input.expectedRevision) return { status: 'conflict' };
    this.rooms.set(input.record.code, clone(input.record));
    for (const [userId, roomCode] of [...this.memberships]) {
      if (roomCode === input.record.code && !input.record.players.some((player) => !player.isBot && player.id === userId)) {
        this.memberships.delete(userId);
        this.projections.delete(userId);
      }
    }
    for (const player of input.record.players.filter((entry) => !entry.isBot)) this.memberships.set(player.id, input.record.code);
    for (const projection of input.views) this.projections.set(projection.user_id, clone(projection));
    this.requests.set(receipt, { fingerprint: input.fingerprint, response: clone(input.response) });
    return { status: 'committed' };
  }
}

async function fixture() {
  const store = new AbuseStore();
  const execute = (actor: string, isAdmin: boolean, request: CloudCommand, showAdminBadge = true) => createCloudService(store, {
    now: () => 1_800_000_000_000,
    rng: () => 0,
    makeCode: () => 'ABU234',
    trustedActor: { id: actor, isAdmin, showAdminBadge },
  }).execute(actor, request);
  await execute(A, false, command('room:create', 'abuse-create-a', undefined, { name: 'Host', character: 0 }));
  await execute(B, true, command('room:join', 'abuse-join-b01', 'ABU234', { name: 'Admin', character: 1 }));
  await execute(C, false, command('room:join', 'abuse-join-c01', 'ABU234', { name: 'Target', character: 2 }));
  for (const [actor, admin] of [[A, false], [B, true], [C, false]] as const) {
    await execute(actor, admin, command('room:ready', `abuse-ready-${actor}`, 'ABU234', { ready: true }));
  }
  const started = await execute(A, false, command('room:start', 'abuse-start-a1', 'ABU234', { firstPlayerId: A }));
  return { store, execute, started, code: 'ABU234' };
}

const abuse = (requestId: string, version: number, action: unknown, code = 'ABU234') =>
  command('game:admin-abuse', requestId, code, { version, action });

describe('privileged match actions', () => {
  it('strictly rejects malformed payload keys, unsafe numeric values, and invalid dice', async () => {
    const f = await fixture();
    const inheritedAction = Object.create({ type: 'toggle', enabled: true });
    const malformed = [
      command('game:admin-abuse', 'abuse-bad-key1', f.code, { version: 0, action: { type: 'toggle', enabled: true }, isAdmin: true }),
      abuse('abuse-bad-key2', -1, { type: 'toggle', enabled: true }),
      abuse('abuse-bad-key3', 0, { type: 'add_cash', playerId: C, amount: 1.5 }),
      abuse('abuse-bad-key4', 0, { type: 'add_cash', playerId: C, amount: MAX_ADMIN_CASH + 1 }),
      abuse('abuse-bad-key5', 0, { type: 'rig_dice', playerId: C, context: 'movement', values: [6] }),
      abuse('abuse-bad-key6', 0, { type: 'rig_dice', playerId: C, context: 'movement', values: [6, 7] }),
      abuse('abuse-bad-key7', 0, { type: 'rig_dice', playerId: C, context: 'card', values: [2], extra: true }),
      abuse('abuse-bad-key8', 0, inheritedAction),
      abuse('abuse-bad-key9', 0, { type: 'add_cash', playerId: C, amount: Number.NaN }),
      abuse('abuse-bad-key10', 0, { type: 'remove_cash', playerId: C, amount: Number.POSITIVE_INFINITY }),
      abuse('abuse-bad-key11', 0, { type: 'remove_cash', playerId: C, amount: 0 }),
      abuse('abuse-bad-key12', 0, { type: 'remove_cash', playerId: C, amount: -1 }),
      abuse('abuse-bad-key13', 0, { type: 'rig_dice', playerId: C, context: 'unknown', values: [2] }),
      abuse('abuse-bad-key14', 0, { type: 'protect_tax' }),
      abuse('abuse-bad-key15', 0, { type: 'toggle', enabled: 'true' }),
      abuse('abuse-bad-key16', 0, { type: 'unknown', playerId: C }),
      abuse('abuse-bad-key17', 0, null),
    ];
    const before = f.store.commits;
    for (const request of malformed) {
      expect(await f.execute(B, true, request)).toMatchObject({ ok: false, code: 'VALIDATION' });
    }
    expect(f.store.commits).toBe(before);
  });

  it('authorizes only the fresh trusted role while allowing a non-host admin off turn', async () => {
    const f = await fixture();
    expect(f.started.room?.game?.decision.playerId).toBe(A);

    expect(await f.execute(A, false, abuse('abuse-forged-a1', 0, { type: 'toggle', enabled: true }))).toMatchObject({ ok: false });
    expect(await f.execute(D, true, abuse('abuse-outsider1', 0, { type: 'toggle', enabled: true }))).toMatchObject({ ok: false });

    const enableRequest = abuse('abuse-enable-b1', 0, { type: 'toggle', enabled: true });
    const enabled = await f.execute(B, true, enableRequest);
    expect(enabled, enabled.error).toMatchObject({ ok: true, room: { hostId: A, myPlayerId: B, game: { version: 1, adminAbuse: { enabled: true } } } });
    expect((await f.execute(B, false, enableRequest)).ok).toBe(false);

    const demoted = await f.execute(B, false, abuse('abuse-demoted1', 1, { type: 'add_cash', playerId: C, amount: 500_000 }));
    expect(demoted.ok).toBe(false);
    expect(f.store.rooms.get(f.code)!.game!.players.find((player) => player.id === C)!.cash).toBe(20_000_000);
  });

  it('requires an exact trusted identity even when the cached seat has an admin badge', async () => {
    const f = await fixture();
    const request = abuse('abuse-identity1', 0, { type: 'toggle', enabled: true });
    const withoutIdentity = createCloudService(f.store).execute(B, request);
    const otherIdentity = createCloudService(f.store, { trustedActor: { id: A, isAdmin: true } }).execute(B, request);
    const before = f.store.commits;
    expect(await withoutIdentity).toMatchObject({ ok: false });
    expect(await otherIdentity).toMatchObject({ ok: false });
    expect(f.store.commits).toBe(before);
    expect(f.store.rooms.get(f.code)!.game!.adminAbuse).toBeUndefined();
  });

  it('rechecks the current human seat and active match before returning a privileged receipt', async () => {
    const f = await fixture();
    const request = abuse('abuse-replay-b1', 0, { type: 'toggle', enabled: true });
    expect((await f.execute(B, true, request)).ok).toBe(true);
    const room = f.store.rooms.get(f.code)!;
    const before = f.store.commits;

    f.store.memberships.set(B, 'OTH234');
    const otherSeat = await f.execute(B, true, request);
    expect(otherSeat.ok).toBe(false);
    expect(otherSeat.room).toBeUndefined();
    f.store.memberships.set(B, f.code);

    room.players.find((player) => player.id === B)!.isBot = true;
    expect((await f.execute(B, true, request)).ok).toBe(false);
    delete room.players.find((player) => player.id === B)!.isBot;

    room.game!.players.find((player) => player.id === B)!.status = 'bankrupt';
    expect((await f.execute(B, true, request)).ok).toBe(false);
    room.game!.players.find((player) => player.id === B)!.status = 'active';

    room.status = 'finished';
    room.game!.status = 'finished';
    expect((await f.execute(B, true, request)).ok).toBe(false);
    expect(f.store.commits).toBe(before);
  });

  it('denies saved privileged receipts after the admin leaves the room', async () => {
    const f = await fixture();
    const request = abuse('abuse-leave-b01', 0, { type: 'toggle', enabled: true });
    expect((await f.execute(B, true, request)).ok).toBe(true);
    expect((await f.execute(B, true, command('room:leave', 'abuse-leave-b02', f.code))).ok).toBe(true);
    expect(await f.store.findRoom(B)).toBeNull();
    const before = f.store.commits;
    const replay = await f.execute(B, true, request);
    expect(replay.ok).toBe(false);
    expect(replay.room).toBeUndefined();
    expect(f.store.commits).toBe(before);
  });

  it('requires a running match, current membership, active human actor, valid target, and current version', async () => {
    const lobbyStore = new AbuseStore();
    const lobby = createCloudService(lobbyStore, { makeCode: () => 'LOB234', trustedActor: { id: B, isAdmin: true } });
    await createCloudService(lobbyStore, { makeCode: () => 'LOB234', trustedActor: { id: B, isAdmin: true } })
      .execute(B, command('room:create', 'abuse-lobby-b1', undefined, { name: 'Admin', character: 0 }));
    expect((await lobby.execute(B, abuse('abuse-lobby-b2', 0, { type: 'toggle', enabled: true }, 'LOB234'))).ok).toBe(false);

    const f = await fixture();
    await f.execute(B, true, abuse('abuse-enable-b2', 0, { type: 'toggle', enabled: true }));
    expect((await f.execute(B, true, abuse('abuse-stale-b01', 0, { type: 'add_cash', playerId: C, amount: 1 }))).ok).toBe(false);
    expect((await f.execute(B, true, abuse('abuse-target-b1', 1, { type: 'add_cash', playerId: D, amount: 1 }))).ok).toBe(false);

    const room = f.store.rooms.get(f.code)!;
    room.game!.players.find((player) => player.id === C)!.status = 'bankrupt';
    f.store.rooms.set(f.code, room);
    expect((await f.execute(B, true, abuse('abuse-target-b2', 1, { type: 'add_cash', playerId: C, amount: 1 }))).ok).toBe(false);
    room.game!.players.find((player) => player.id === C)!.status = 'active';
    f.store.memberships.set(B, 'OTH234');
    f.store.rooms.set(f.code, room);
    expect((await f.execute(B, true, abuse('abuse-no-seat01', 1, { type: 'add_cash', playerId: C, amount: 1 }))).ok).toBe(false);
    f.store.memberships.set(B, f.code);
    room.players.find((player) => player.id === B)!.isBot = true;
    f.store.rooms.set(f.code, room);
    expect((await f.execute(B, true, abuse('abuse-bot-actor1', 1, { type: 'add_cash', playerId: C, amount: 1 }))).ok).toBe(false);
    delete room.players.find((player) => player.id === B)!.isBot;
    room.game!.players.find((player) => player.id === B)!.status = 'bankrupt';
    f.store.rooms.set(f.code, room);
    expect((await f.execute(B, true, abuse('abuse-bankrupt1', 1, { type: 'add_cash', playerId: C, amount: 1 }))).ok).toBe(false);

    room.game!.players.find((player) => player.id === B)!.status = 'active';
    room.status = 'finished';
    room.game!.status = 'finished';
    f.store.rooms.set(f.code, room);
    expect((await f.execute(B, true, abuse('abuse-finished1', 1, { type: 'add_cash', playerId: C, amount: 1 }))).ok).toBe(false);
  });

  it('applies once across a CAS replay and duplicate receipt, then snapshots every human projection', async () => {
    const f = await fixture();
    await f.execute(B, true, abuse('abuse-enable-b3', 0, { type: 'toggle', enabled: true }));
    f.store.conflicts = 1;
    const request = abuse('abuse-cash-b001', 1, { type: 'add_cash', playerId: C, amount: 750_000 });
    const applied = await f.execute(B, true, request);
    const revision = f.store.rooms.get(f.code)!.revision;
    const duplicate = await f.execute(B, true, request);

    expect(applied.ok, applied.error).toBe(true);
    expect(duplicate).toEqual(applied);
    expect(f.store.rooms.get(f.code)!.revision).toBe(revision);
    expect(f.store.rooms.get(f.code)!.game!.players.find((player) => player.id === C)!.cash).toBe(20_750_000);
    for (const id of [A, B, C]) {
      const view = f.store.projections.get(id)!.view.game!;
      expect(view.players.find((player) => player.id === C)!.cash).toBe(20_750_000);
      if (id === B) expect(view.adminAbuse?.history.at(-1)?.action).toEqual({ type: 'add_cash', playerId: C, amount: 750_000 });
      else expect(view.adminAbuse).toBeUndefined();
    }
  });

  it('redacts secret abuse metadata from ordinary live views and historical receipts', async () => {
    const f = await fixture();
    await f.execute(B, true, abuse('abuse-secret-on', 0, { type: 'toggle', enabled: true }));
    const applied = await f.execute(B, true, abuse('abuse-secret-rig', 1, { type: 'rig_dice', playerId: A, context: 'movement', values: [6, 6] }));
    expect(applied.room?.game?.adminAbuse?.effects[A]?.nextDice?.values).toEqual([6, 6]);

    const ordinary = await f.execute(A, false, command('room:heartbeat', 'abuse-secret-heart', f.code));
    expect(ordinary.room?.game?.adminAbuse).toBeUndefined();
    expect(JSON.stringify(ordinary)).not.toMatch(/Admin Abuse|nextDice|rig_dice|blockedByAdmin/i);
    expect(f.store.projections.get(A)?.view.game?.adminAbuse).toBeUndefined();
    expect(f.store.projections.get(C)?.view.game?.adminAbuse).toBeUndefined();

    const currentReceipt = f.store.requests.get(`${A}:abuse-secret-heart`)!;
    currentReceipt.response = applied;
    const replay = await f.execute(A, false, command('room:heartbeat', 'abuse-secret-heart', f.code));
    expect(replay.room?.game?.adminAbuse).toBeUndefined();
    expect(JSON.stringify(replay)).not.toMatch(/Admin Abuse|nextDice|rig_dice|blockedByAdmin/i);
  });

  it('keeps abuse rights independent from the cosmetic badge preference', async () => {
    const f = await fixture();
    const hidden = await f.execute(B, true, command('room:heartbeat', 'abuse-hide-badge', f.code), false);
    expect(hidden.room?.players.find(player => player.id === B)?.isAdmin).toBeUndefined();
    expect((await f.execute(B, true, abuse('abuse-hidden-on', 0, { type: 'toggle', enabled: true }, f.code), false)).ok).toBe(true);
  });

  it('removes secrets from a retained admin seat projection after bankruptcy', async () => {
    const f = await fixture();
    await f.execute(B, true, abuse('abuse-eliminate-on', 0, { type: 'toggle', enabled: true }));
    await f.execute(B, true, abuse('abuse-eliminate-rig', 1, { type: 'rig_dice', playerId: A, context: 'movement', values: [6, 6] }));
    expect(f.store.projections.get(B)?.view.game?.adminAbuse).toBeDefined();
    const retired = await f.execute(B, true, command('game:action', 'abuse-eliminate-resign', f.code, { version: 2, action: { type: 'resign' } }));
    expect(retired.ok).toBe(true);
    expect(retired.room?.players.some(player => player.id === B)).toBe(true);
    expect(retired.room?.game?.adminAbuse).toBeUndefined();
    expect(f.store.rooms.get(f.code)!.game!.adminAbuse!.effects[A].nextDice!.values).toEqual([6, 6]);
    expect(f.store.projections.get(B)?.view.game?.adminAbuse).toBeUndefined();
    expect(JSON.stringify(f.store.projections.get(B)?.view)).not.toMatch(/adminAbuse|Admin Abuse|nextDice|blockedByAdmin/);
  });

  it('never exposes cached privileged data through failed commands or an unverified caller', async () => {
    const f = await fixture();
    await f.execute(B, true, abuse('abuse-cached-on', 0, { type: 'toggle', enabled: true }));
    const stale = await f.execute(B, false, command('game:action', 'abuse-demoted-stale', f.code, { version: 0, action: { type: 'roll' } }));
    expect(stale.ok).toBe(false);
    expect(stale.room?.game?.adminAbuse).toBeUndefined();
    expect(JSON.stringify(stale)).not.toMatch(/adminAbuse|Admin Abuse|nextDice|blockedByAdmin/);
    const unverified = await createCloudService(f.store, { now: () => 1_800_000_000_000 }).execute(B, command('room:heartbeat', 'abuse-no-identity', f.code));
    expect(unverified.room?.game?.adminAbuse).toBeUndefined();
  });

  it('redacts a privileged receipt returned by a commit race after demotion', async () => {
    const f = await fixture();
    await f.execute(B, true, abuse('abuse-race-on', 0, { type: 'toggle', enabled: true }));
    const request = command('room:heartbeat', 'abuse-race-heart', f.code);
    const original = await f.execute(B, true, request);
    expect(original.room?.game?.adminAbuse).toBeDefined();
    f.store.readRequest = async () => null;
    const duplicate = await f.execute(B, false, request);
    expect(duplicate.ok).toBe(true);
    expect(duplicate.room?.game?.adminAbuse).toBeUndefined();
    expect(JSON.stringify(duplicate)).not.toMatch(/adminAbuse|Admin Abuse|blockedByAdmin/);
  });

  it('debits cash once across CAS retries, clamps the balance, and rejects altered duplicate commands', async () => {
    const f = await fixture();
    await f.execute(B, true, abuse('abuse-enable-b4', 0, { type: 'toggle', enabled: true }));
    f.store.conflicts = 1;
    const request = abuse('abuse-debit-b01', 1, { type: 'remove_cash', playerId: C, amount: 3_000_000 });
    const applied = await f.execute(B, true, request);
    expect(applied.ok, applied.error).toBe(true);
    const revision = f.store.rooms.get(f.code)!.revision;
    expect(await f.execute(B, true, request)).toEqual(applied);
    expect(f.store.rooms.get(f.code)!.revision).toBe(revision);
    expect(f.store.rooms.get(f.code)!.game!.players.find((player) => player.id === C)!.cash).toBe(17_000_000);
    expect(f.store.rooms.get(f.code)!.game!.stateCash).toBe(3_000_000);
    expect(await f.execute(B, true, abuse('abuse-debit-b01', 1, { type: 'remove_cash', playerId: C, amount: 4_000_000 })))
      .toMatchObject({ ok: false, code: 'VALIDATION' });

    const clamped = await f.execute(B, true, abuse('abuse-debit-b02', 2, { type: 'remove_cash', playerId: C, amount: MAX_ADMIN_CASH }));
    expect(clamped.ok, clamped.error).toBe(true);
    expect(f.store.rooms.get(f.code)!.game!.players.find((player) => player.id === C)!.cash).toBe(0);
    expect(f.store.rooms.get(f.code)!.game!.players.find((player) => player.id === C)!.status).toBe('active');
    expect(f.store.rooms.get(f.code)!.game!.stateCash).toBe(20_000_000);
  });

  it('resolves a pending debt once without drawing a doubles bonus card or consuming randomness', async () => {
    const f = await fixture();
    await f.execute(B, true, abuse('abuse-enable-b5', 0, { type: 'toggle', enabled: true }));
    const game = f.store.rooms.get(f.code)!.game!;
    game.players.find((player) => player.id === C)!.cash = 0;
    game.stateCash = 10_000_000;
    game.debt = { playerId: C, creditorId: A, amount: 1_000, reason: 'Tagihan kartu' };
    game.decision = { kind: 'liquidate', playerId: C, title: '', description: '', options: [] };
    game.pendingDoubles = true;
    game.decks.takdir = [];
    game.discards.takdir = ['doa-orang-tua', 'main-dukun'];
    f.store.conflicts = 1;
    let calls = 0;
    const service = createCloudService(f.store, {
      now: () => 1_800_000_000_000,
      rng: () => calls++ === 0 ? 0 : 0.99,
      trustedActor: { id: B, isAdmin: true },
    });

    const response = await service.execute(B, abuse('abuse-rng-b001', 1, { type: 'add_cash', playerId: C, amount: 1_000 }));
    expect(response.ok, response.error).toBe(true);
    expect(calls).toBe(0);
    const saved = f.store.rooms.get(f.code)!.game!;
    expect(saved.debt).toBeNull();
    expect(saved.players.find((player) => player.id === A)!.hand).toEqual([]);
    expect(saved.players.find((player) => player.id === A)!.cash).toBe(20_001_000);
    expect(saved.players.find((player) => player.id === C)!.cash).toBe(0);
    expect(saved.decks.takdir).toEqual([]);
    expect(saved.discards.takdir).toEqual(['doa-orang-tua', 'main-dukun']);
    expect(saved.lastCard).toBeNull();
  });

  it('does not route privileged actions through the ordinary game action channel', async () => {
    const f = await fixture();
    const ordinary = command('game:action', 'abuse-normal-b1', f.code, {
      version: 0, action: { type: 'add_cash', playerId: C, amount: 1_000_000 },
    });
    expect((await f.execute(B, true, ordinary)).ok).toBe(false);
    for (const [index, type] of ['protect_tax', 'protect_cards', 'release_jail', 'skip_turn', 'clear_effects'].entries()) {
      expect((await f.execute(A, true, command('game:action', `abuse-normal-a${index}`, f.code, {
        version: 0, action: { type, playerId: C },
      }))).ok).toBe(false);
    }
    expect(f.store.rooms.get(f.code)!.game!.players.find((player) => player.id === C)!.cash).toBe(20_000_000);
    expect(f.store.rooms.get(f.code)!.game!.adminAbuse).toBeUndefined();
  });
});
