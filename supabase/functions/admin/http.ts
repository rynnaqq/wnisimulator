import type { AdminResponse } from '../../../packages/admin/src/types.ts';
import type { AdminService } from './service.ts';

export const MAX_ADMIN_BYTES = 16 * 1024;

interface AdminContext {
  actor?: unknown;
  sessionId?: unknown;
  service: AdminService;
}

function response(body: AdminResponse, status: number): Response {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

export async function handleAdminRequest(request: Request, context: AdminContext): Promise<Response> {
  if (typeof context.actor !== 'string' || typeof context.sessionId !== 'string') {
    return response({ ok: false, code: 'INVALID_SESSION', error: 'Sesi login tidak valid.' }, 401);
  }
  const declared = Number(request.headers.get('Content-Length'));
  if (Number.isFinite(declared) && declared > MAX_ADMIN_BYTES) {
    return response({ ok: false, code: 'VALIDATION', error: 'Perintah admin terlalu besar.' }, 413);
  }

  let command: unknown;
  try {
    const bytes = new Uint8Array(await request.arrayBuffer());
    if (bytes.byteLength > MAX_ADMIN_BYTES) return response({ ok: false, code: 'VALIDATION', error: 'Perintah admin terlalu besar.' }, 413);
    command = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return response({ ok: false, code: 'VALIDATION', error: 'JSON perintah tidak valid.' }, 400);
  }

  try {
    const result = await context.service.execute(context.actor, context.sessionId, command);
    return response(result.response, result.status);
  } catch {
    return response({ ok: false, code: 'RETRYABLE', error: 'Layanan admin sedang sibuk. Coba lagi.' }, 500);
  }
}
