import type { AccountResponse } from '../../../packages/accounts/src/types.ts';

export const MAX_ACCOUNT_BYTES = 8 * 1024;

interface AccountService {
  execute(command: unknown, address: string): Promise<AccountResponse>;
}

function response(body: AccountResponse, status: number, retryAfter?: number): Response {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store', ...(retryAfter ? { 'Retry-After': String(retryAfter) } : {}) } });
}

function failure(code: 'VALIDATION' | 'RETRYABLE', error: string, status: number): Response {
  return response({ ok: false, code, error }, status);
}

function parseAddress(raw: string | null | undefined): string | null {
  const value = raw?.trim();
  if (!value || value.length > 64) return null;
  if (/^(?:\d{1,3}\.){3}\d{1,3}$/.test(value)) {
    const parts = value.split('.');
    return parts.every(part => Number(part) <= 255) ? parts.map(part => String(Number(part))).join('.') : null;
  }
  if (/^[a-f0-9:]+$/i.test(value) && value.includes(':')) {
    try { return new URL(`http://[${value}]/`).hostname.slice(1, -1); } catch { return null; }
  }
  return null;
}

export function accountClientAddress(request: Request): string {
  // Headers provide an extra limit, never authorization. Global and username
  // budgets remain independent of proxy-header trust and address rotation.
  return parseAddress(request.headers.get('cf-connecting-ip')) ??
    parseAddress(request.headers.get('x-forwarded-for')?.split(',').at(-1)) ?? 'unknown';
}

export async function handleAccountRequest(request: Request, service: AccountService): Promise<Response> {
  if (Number(request.headers.get('Content-Length')) > MAX_ACCOUNT_BYTES) return failure('VALIDATION', 'Form akun terlalu besar.', 413);
  let command: unknown;
  try {
    const bytes = new Uint8Array(await request.arrayBuffer());
    if (bytes.byteLength > MAX_ACCOUNT_BYTES) return failure('VALIDATION', 'Form akun terlalu besar.', 413);
    command = JSON.parse(new TextDecoder().decode(bytes));
  } catch { return failure('VALIDATION', 'Form akun tidak valid.', 400); }

  try {
    // Provider-forwarded address is an extra abuse limit. The independent
    // persistent username limit never trusts a client-supplied address.
    const address = accountClientAddress(request);
    const result = await service.execute(command, address);
    if (result.ok) return response(result, 200);
    const status = result.code === 'RATE_LIMITED' ? 429 : result.code === 'USERNAME_TAKEN' ? 409 : result.code === 'RETRYABLE' ? 500 : 400;
    return response(result, status, result.retryAfterSeconds);
  } catch { return failure('RETRYABLE', 'Layanan akun sedang sibuk. Coba lagi sebentar.', 500); }
}
