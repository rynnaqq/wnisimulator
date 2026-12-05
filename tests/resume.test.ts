import { describe, expect, it } from 'vitest';
import { applyResumeFailure, newRequestId } from '../apps/web/src/resume';
import type { Session } from '../packages/protocol/src/index';

describe('guest-seat recovery', () => {
  const saved: Session = { code: 'ABC234', playerId: 'player-a', token: 'private-credential-that-must-survive' };
  it('keeps the exact guest credential on a transient save error or an older unclassified error', () => {
    const removed: string[] = [];
    const storage = { removeItem: (key: string) => { removed.push(key); } };
    expect(applyResumeFailure({ ok: false, code: 'RETRYABLE', error: 'Penyimpanan sementara tidak tersedia.' }, saved, storage)).toBe(saved);
    expect(applyResumeFailure({ ok: false, error: 'Server error' }, saved, storage)).toBe(saved);
    expect(removed).toEqual([]);
  });
  it('forgets the credential only when the server explicitly rejects the seat identity', () => {
    const removed: string[] = [];
    expect(applyResumeFailure({ ok: false, code: 'INVALID_SESSION' }, saved, { removeItem: key => { removed.push(key); } })).toBeNull();
    expect(removed).toEqual(['wni-room-session-v1']);
  });
  it('generates unique request IDs on HTTP LAN browsers where randomUUID is unavailable', () => {
    const source = { getRandomValues: crypto.getRandomValues.bind(crypto) };
    const ids = Array.from({ length: 200 }, () => newRequestId(source));
    expect(new Set(ids).size).toBe(200);
    expect(ids.every(id => /^[0-9a-f]{32}$/.test(id))).toBe(true);
  });
});
