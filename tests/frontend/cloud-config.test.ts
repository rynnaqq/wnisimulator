import { describe, expect, it } from 'vitest';
import { resolveBackendConfig, authRedirectUrl } from '../../apps/web/src/backend-config';
import { acceptProjection } from '../../apps/web/src/cloud-state';
import type { RoomView } from '../../packages/protocol/src/index';

describe('cloud configuration and account redirects', () => {
  it('defaults to the login experience and reports missing configuration', () => {
    expect(resolveBackendConfig({})).toMatchObject({ mode: 'supabase', configured: false });
    expect(resolveBackendConfig({ VITE_GAME_BACKEND: 'socket' })).toMatchObject({ mode: 'socket' });
  });
  it('accepts a public key and prevents accidentally shipping a secret key', () => {
    const url = 'https://wni.supabase.co';
    expect(resolveBackendConfig({ VITE_SUPABASE_URL: url, VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_example' }).configured).toBe(true);
    const rejected = resolveBackendConfig({ VITE_SUPABASE_URL: url, VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_secret_do_not_print' });
    expect(rejected.configured).toBe(false);
    expect(rejected.key).toBe('');
    expect(JSON.stringify(rejected)).not.toContain('do_not_print');
  });
  it('rejects non-local unencrypted endpoints and unknown backend modes', () => {
    expect(resolveBackendConfig({ VITE_SUPABASE_URL: 'http://example.com', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_example' }).configured).toBe(false);
    expect(resolveBackendConfig({ VITE_GAME_BACKEND: 'cloudflaer' }).configured).toBe(false);
  });
  it('preserves an invitation but removes callback tokens and unrelated query parameters', () => {
    const url = authRedirectUrl('https://game.example/?room=ABC234&access_token=private&next=https://evil.test#access_token=private', 'recovery');
    expect(url).toBe('https://game.example/?room=ABC234&auth=recovery');
    expect(authRedirectUrl('https://game.example/?room=invalid-code', 'welcome')).toBe('https://game.example/?auth=welcome');
  });
});

describe('Realtime projection ordering', () => {
  const view = (revision: number, version = 1): RoomView => ({ code: 'ABC234', myPlayerId: 'ayu', hostId: 'ayu', status: 'lobby', players: [{ id: 'ayu', name: 'Ayu', character: 0, ready: false, connected: true }], game: null, revision });
  it('does not let a delayed response revert a rematch or a newer lobby state', () => {
    expect(acceptProjection(view(10), view(9), 'ayu')).toBe(false);
    expect(acceptProjection(view(10), view(11), 'ayu')).toBe(true);
  });
  it('rejects another account projection and retired room revisions', () => {
    expect(acceptProjection(null, { ...view(8), myPlayerId: 'bima' }, 'ayu')).toBe(false);
    expect(acceptProjection(null, view(8), 'ayu', 8)).toBe(false);
    expect(acceptProjection(null, view(9), 'ayu', 8, 'lookup')).toBe(true);
  });
  it('a delayed event cannot reopen a left room or replace a different room', () => {
    expect(acceptProjection(null, view(9), 'ayu', 8)).toBe(false);
    expect(acceptProjection({ ...view(2), code: 'DEF234' }, view(9), 'ayu')).toBe(false);
  });
});
