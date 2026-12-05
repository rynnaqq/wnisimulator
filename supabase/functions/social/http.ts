import type { SocialResponse } from '../../../packages/social/src/types.ts';

export const MAX_SOCIAL_BYTES = 8 * 1024;

interface SocialService {
  execute(actor: string, sessionId: string, input: unknown): Promise<SocialResponse>;
}

interface SocialContext {
  actor?: unknown;
  sessionId?: unknown;
  service: SocialService;
}

function json(body: SocialResponse, status: number): Response {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

export async function handleSocialRequest(request: Request, context: SocialContext): Promise<Response> {
  if (typeof context.actor !== 'string' || typeof context.sessionId !== 'string') {
    return json({ ok: false, code: 'INVALID_SESSION', error: 'Sesi login tidak valid.' }, 401);
  }
  const declared = Number(request.headers.get('Content-Length'));
  if (Number.isFinite(declared) && declared > MAX_SOCIAL_BYTES) {
    return json({ ok: false, code: 'VALIDATION', error: 'Perintah sosial terlalu besar.' }, 413);
  }

  let input: unknown;
  try {
    const bytes = new Uint8Array(await request.arrayBuffer());
    if (bytes.byteLength > MAX_SOCIAL_BYTES) {
      return json({ ok: false, code: 'VALIDATION', error: 'Perintah sosial terlalu besar.' }, 413);
    }
    input = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return json({ ok: false, code: 'VALIDATION', error: 'JSON perintah sosial tidak valid.' }, 400);
  }

  try {
    const result = await context.service.execute(context.actor, context.sessionId, input);
    const status = result.ok ? 200
      : result.code === 'INVALID_SESSION' ? 401
      : result.code === 'RATE_LIMITED' ? 429
      : result.code === 'RETRYABLE' ? 500 : 400;
    return json(result, status);
  } catch {
    return json({ ok: false, code: 'RETRYABLE', error: 'Layanan sosial sedang sibuk. Coba lagi.' }, 500);
  }
}

