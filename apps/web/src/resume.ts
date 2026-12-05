import type { ServerResponse, Session } from '../../../packages/protocol/src/index';

export const SESSION_KEY = 'wni-room-session-v1';

/** A temporary server/storage error must never destroy the only credential for a reserved seat. */
export function applyResumeFailure(response: ServerResponse, saved: Session, storage: Pick<Storage, 'removeItem'>): Session | null {
  if (response.code === 'INVALID_SESSION') {
    storage.removeItem(SESSION_KEY);
    return null;
  }
  return saved;
}

/** randomUUID is HTTPS-only in browsers; game request IDs also work on a local HTTP network. */
export function newRequestId(source: Pick<Crypto, 'getRandomValues'> & Partial<Pick<Crypto, 'randomUUID'>> = globalThis.crypto): string {
  if (source.randomUUID) return source.randomUUID();
  const bytes = source.getRandomValues(new Uint8Array(16));
  return [...bytes].map(byte => byte.toString(16).padStart(2, '0')).join('');
}
