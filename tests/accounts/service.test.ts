import { describe, expect, it, vi } from 'vitest';
import { createAccountService } from '../../packages/accounts/src/index.ts';
import { AccountAdminError, type AccountAdmin, type AccountProfile, type AccountStore } from '../../packages/accounts/src/types.ts';

const ID = '00000000-0000-4000-8000-000000000111';
const registration = { action: 'register', username: 'warga_62', password: 'Password-test-42!' };

class MemoryStore implements AccountStore {
  profiles = new Map<string, AccountProfile>();
  buckets = new Map<string, number>();
  failSave = false;
  failLimit = false;

  async rateLimit(bucket: string, limit: number, _window: number) {
    if (this.failLimit) throw new Error('private DB error');
    const count = (this.buckets.get(bucket) ?? 0) + 1;
    this.buckets.set(bucket, count);
    return { allowed: count <= limit, retryAfterSeconds: count > limit ? 900 : 0 };
  }

  async getProfile(username: string) {
    return this.profiles.get(username) ?? null;
  }

  async saveProfile(profile: AccountProfile) {
    if (this.failSave) throw new Error('private insert error');
    if (this.profiles.has(profile.username) || [...this.profiles.values()].some(({ userId }) => userId === profile.userId)) return false;
    this.profiles.set(profile.username, { ...profile });
    return true;
  }
}

function setup() {
  const store = new MemoryStore();
  const admin: AccountAdmin = {
    createUser: vi.fn(async () => ({ id: ID })),
    verifyPassword: vi.fn(async () => null),
    deleteUser: vi.fn(async () => {}),
  };
  return { store, admin, service: createAccountService(store, admin) };
}

describe('email-free account service', () => {
  it('registers with username and password only while preserving display capitalization', async () => {
    const { store, admin, service } = setup();

    expect(await service.execute({ ...registration, username: ' WaRgA_62 ' }, '192.0.2.1')).toEqual({ ok: true });
    expect(admin.createUser).toHaveBeenCalledWith('warga_62@accounts.wni.invalid', registration.password, 'WaRgA_62');
    expect(store.profiles.get('warga_62')).toEqual({ username: 'warga_62', userId: ID });
    expect(JSON.stringify(store.profiles.get('warga_62'))).not.toContain(registration.password);
  });

  it('ignores harmless legacy answers on registration instead of storing them', async () => {
    const { store, service } = setup();
    const answers = { realName: 'Siti Aminah', favoriteAnimal: 'Kucing', city: 'Bandung' };

    expect(await service.execute({ ...registration, answers }, '192.0.2.1')).toEqual({ ok: true });
    expect(JSON.stringify(store.profiles.get('warga_62'))).not.toContain('Siti Aminah');
  });

  it('rejects reset-password and malformed registration before privileged work', async () => {
    const { store, admin, service } = setup();
    const badCommands = [
      null,
      [],
      { ...registration, action: 'reset-password' },
      { ...registration, action: 'delete' },
      { ...registration, username: 'a@b.test' },
      { ...registration, password: 'short' },
      { ...registration, password: 'a'.repeat(129) },
    ];

    for (const command of badCommands) {
      const result = await service.execute(command, '192.0.2.1');
      expect(result).toMatchObject({ ok: false, code: 'VALIDATION' });
    }
    expect(admin.createUser).not.toHaveBeenCalled();
    expect(admin.verifyPassword).not.toHaveBeenCalled();
    expect(store.buckets.size).toBe(0);
  });

  it('rejects duplicate profiles without recovery instructions or profile replacement', async () => {
    const { store, admin, service } = setup();
    await service.execute(registration, '192.0.2.1');

    const result = await service.execute(registration, '192.0.2.2');
    expect(result).toMatchObject({ ok: false, code: 'USERNAME_TAKEN' });
    expect(JSON.stringify(result).toLowerCase()).not.toMatch(/pulih|recovery|jawaban/);
    expect(store.profiles.get('warga_62')).toEqual({ username: 'warga_62', userId: ID });
    expect(admin.createUser).toHaveBeenCalledTimes(1);
  });

  it('repairs an interrupted signup only after proving the orphaned identity password', async () => {
    const { store, admin, service } = setup();
    vi.mocked(admin.createUser).mockRejectedValue(new AccountAdminError('DUPLICATE'));

    expect(await service.execute(registration, '192.0.2.1')).toMatchObject({ ok: false, code: 'USERNAME_TAKEN' });
    expect(store.profiles.size).toBe(0);
    vi.mocked(admin.verifyPassword).mockResolvedValue({ id: ID });
    expect(await service.execute(registration, '192.0.2.2')).toEqual({ ok: true });
    expect(store.profiles.get('warga_62')).toEqual({ username: 'warga_62', userId: ID });
    expect(admin.deleteUser).not.toHaveBeenCalled();
  });

  it('compensates Auth creation when profile persistence fails and hides internal errors', async () => {
    const { store, admin, service } = setup();
    store.failSave = true;

    const result = await service.execute(registration, '192.0.2.1');
    expect(result).toMatchObject({ ok: false, code: 'RETRYABLE' });
    expect(admin.deleteUser).toHaveBeenCalledWith(ID);
    expect(JSON.stringify(result)).not.toContain('private');
  });

  it('fails closed when persistent rate limiting is unavailable', async () => {
    const { store, admin, service } = setup();
    store.failLimit = true;

    expect(await service.execute(registration, '192.0.2.1')).toMatchObject({ ok: false, code: 'RETRYABLE' });
    expect(admin.createUser).not.toHaveBeenCalled();
  });

  it('rejects an exhausted IP before allocating rows for new usernames', async () => {
    const { store, admin, service } = setup();
    await service.execute(registration, '192.0.2.1');
    const ipBucket = [...store.buckets.keys()].find(key => key.includes(':ip:'))!;
    store.buckets.set(ipBucket, 5);
    const before = [...store.buckets.keys()];

    expect(await service.execute({ ...registration, username: 'rotating_name' }, '192.0.2.1')).toMatchObject({ ok: false, code: 'RATE_LIMITED' });
    expect([...store.buckets.keys()]).toEqual(before);
    expect(admin.createUser).toHaveBeenCalledTimes(1);
  });

  it('bounds total registration allocations across rotating usernames and addresses', async () => {
    const { store, admin, service } = setup();
    await service.execute(registration, '192.0.2.1');
    const globalBucket = [...store.buckets.keys()].find(key => key === 'register:global')!;
    store.buckets.set(globalBucket, 100);
    const before = [...store.buckets.keys()];

    expect(await service.execute({ ...registration, username: 'rotating_name' }, '198.51.100.88')).toMatchObject({ ok: false, code: 'RATE_LIMITED' });
    expect([...store.buckets.keys()]).toEqual(before);
    expect(admin.createUser).toHaveBeenCalledTimes(1);
  });
});
