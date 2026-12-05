export interface D1PreparedStatementLike {
  bind(...values: unknown[]): D1PreparedStatementLike;
  first<T = Record<string, unknown>>(): Promise<T | null>;
}

export interface D1DatabaseLike {
  prepare(sql: string): D1PreparedStatementLike;
}

export interface FetcherLike {
  fetch(request: Request): Promise<Response>;
}

export interface GatewayEnv {
  DB: D1DatabaseLike;
  WEBSITE: FetcherLike;
  BETA_ACCESS_CODE: string;
  BETA_SESSION_SECRET: string;
}

export interface GatewayContext {
  request: Request;
  env: GatewayEnv;
  next: () => Promise<Response>;
}

const ACCESS_PATH = '/api/beta/access';
const COOKIE_NAME = 'beta_session';
const MAX_BODY_BYTES = 2_048;
const MAX_CODE_LENGTH = 256;
const MAX_RETURN_TO_LENGTH = 1_024;
const SESSION_SECONDS = 8 * 60 * 60;
const RATE_WINDOW_MS = 10 * 60 * 1_000;
const RATE_LIMIT = 10;
const encoder = new TextEncoder();

const ATTEMPT_SQL = `
  INSERT INTO beta_attempts (ip_hash, window_start, attempts)
  VALUES (?1, ?2, 1)
  ON CONFLICT (ip_hash)
  DO UPDATE SET
    attempts = CASE
      WHEN beta_attempts.window_start <= excluded.window_start - ?3 THEN 1
      ELSE beta_attempts.attempts + 1
    END,
    window_start = CASE
      WHEN beta_attempts.window_start <= excluded.window_start - ?3 THEN excluded.window_start
      ELSE beta_attempts.window_start
    END
  RETURNING attempts, window_start
`;

class BodyTooLargeError extends Error {}

function secureHeaders(extra: HeadersInit = {}): Headers {
  const headers = new Headers(extra);
  headers.set('Cache-Control', 'no-store');
  headers.set('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'; base-uri 'none'");
  headers.set('Referrer-Policy', 'no-referrer');
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('X-Frame-Options', 'DENY');
  return headers;
}

function jsonResponse(status: number, body: Record<string, unknown>, extra: HeadersInit = {}): Response {
  const headers = secureHeaders(extra);
  headers.set('Content-Type', 'application/json; charset=utf-8');
  return new Response(JSON.stringify(body), { status, headers });
}

function genericUnavailable(): Response {
  return jsonResponse(503, { ok: false, message: 'Layanan sementara tidak tersedia.' });
}

type UpstreamFailure = 'cpu-limit' | 'memory-limit' | 'resource-limit' | 'unavailable';

function classifyUpstreamFailure(error: unknown): UpstreamFailure {
  let message = '';
  try {
    if (typeof error === 'string') message = error;
    else if (typeof error === 'object' && error !== null) {
      const candidate = Reflect.get(error, 'message') as unknown;
      if (typeof candidate === 'string') message = candidate;
    }
  } catch {
    return 'unavailable';
  }

  if (/\b(?:cpu(?: time)? limit|exceeded (?:the )?cpu)\b/iu.test(message)) return 'cpu-limit';
  if (/\b(?:memory limit|exceeded (?:the )?memory)\b/iu.test(message)) return 'memory-limit';
  if (/\bworker exceeded resource limits\b/iu.test(message)) return 'resource-limit';
  return 'unavailable';
}

function upstreamUnavailable(error: unknown): Response {
  const response = genericUnavailable();
  response.headers.set('X-Upstream-Failure', classifyUpstreamFailure(error));
  return response;
}

function invalidRequest(status = 400): Response {
  return jsonResponse(status, { ok: false, message: 'Permintaan tidak valid.' });
}

function isConfiguredSecrets(env: GatewayEnv): boolean {
  return typeof env.BETA_ACCESS_CODE === 'string'
    && env.BETA_ACCESS_CODE.length >= 1
    && env.BETA_ACCESS_CODE.length <= MAX_CODE_LENGTH
    && typeof env.BETA_SESSION_SECRET === 'string'
    && encoder.encode(env.BETA_SESSION_SECRET).byteLength >= 32
    && encoder.encode(env.BETA_SESSION_SECRET).byteLength <= 1_024;
}

function hasDatabase(value: unknown): value is D1DatabaseLike {
  return typeof value === 'object'
    && value !== null
    && typeof (value as D1DatabaseLike).prepare === 'function';
}

function hasWebsite(value: unknown): value is FetcherLike {
  return typeof value === 'object'
    && value !== null
    && typeof (value as FetcherLike).fetch === 'function';
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  );
}

async function hmac(key: CryptoKey, value: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(value)));
}

function ownedBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

async function validAccessCode(key: CryptoKey, submitted: string, configured: string): Promise<boolean> {
  const expected = await hmac(key, configured);
  return crypto.subtle.verify('HMAC', key, ownedBuffer(expected), encoder.encode(submitted));
}

function base64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/u, '');
}

function decodeBase64Url(value: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]+$/u.test(value)) return null;
  const padding = '='.repeat((4 - (value.length % 4)) % 4);
  try {
    const binary = atob(value.replace(/-/g, '+').replace(/_/g, '/') + padding);
    const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
    return base64Url(bytes) === value ? bytes : null;
  } catch {
    return null;
  }
}

async function createSessionToken(key: CryptoKey, nowMs: number): Promise<string> {
  const nonce = crypto.getRandomValues(new Uint8Array(24));
  const expiresAt = Math.floor(nowMs / 1_000) + SESSION_SECONDS;
  const payload = `${expiresAt}.${base64Url(nonce)}`;
  const encodedPayload = base64Url(encoder.encode(payload));
  const signature = base64Url(await hmac(key, encodedPayload));
  return `${encodedPayload}.${signature}`;
}

async function isValidSession(token: string | null, key: CryptoKey, nowMs: number): Promise<boolean> {
  if (!token || token.length > 512) return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [encodedPayload, encodedSignature] = parts;
  const payloadBytes = decodeBase64Url(encodedPayload);
  const signature = decodeBase64Url(encodedSignature);
  if (!payloadBytes || !signature || signature.byteLength !== 32) return false;
  const authentic = await crypto.subtle.verify('HMAC', key, ownedBuffer(signature), encoder.encode(encodedPayload));
  if (!authentic) return false;

  let payload: string;
  try {
    payload = new TextDecoder('utf-8', { fatal: true }).decode(payloadBytes);
  } catch {
    return false;
  }
  const match = /^(\d{10})\.([A-Za-z0-9_-]{32})$/u.exec(payload);
  if (!match) return false;
  const expiresAt = Number(match[1]);
  const nowSeconds = Math.floor(nowMs / 1_000);
  return Number.isSafeInteger(expiresAt)
    && expiresAt > nowSeconds
    && expiresAt <= nowSeconds + SESSION_SECONDS;
}

function readCookie(request: Request): string | null {
  const cookieHeader = request.headers.get('Cookie');
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(';')) {
    const separator = part.indexOf('=');
    if (separator === -1) continue;
    if (part.slice(0, separator).trim() === COOKIE_NAME) return part.slice(separator + 1).trim();
  }
  return null;
}

function isLocalHttp(url: URL): boolean {
  return url.protocol === 'http:'
    && (url.hostname === 'localhost' || url.hostname === '127.0.0.1' || url.hostname === '[::1]');
}

function sessionCookie(token: string, url: URL, nowMs: number): string {
  const expires = new Date(nowMs + SESSION_SECONDS * 1_000).toUTCString();
  const secure = isLocalHttp(url) ? '' : '; Secure';
  return `${COOKIE_NAME}=${token}; Max-Age=${SESSION_SECONDS}; Expires=${expires}; HttpOnly${secure}; SameSite=Lax; Path=/`;
}

async function readBoundedBody(request: Request): Promise<string> {
  const declaredLength = request.headers.get('Content-Length');
  if (declaredLength !== null) {
    const parsed = Number(declaredLength);
    if (Number.isFinite(parsed) && parsed > MAX_BODY_BYTES) throw new BodyTooLargeError();
  }
  if (!request.body) return '';

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BODY_BYTES) {
      await reader.cancel();
      throw new BodyTooLargeError();
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}

type AccessBody = { code: string; returnTo?: string };

function parseAccessBody(text: string): AccessBody | null {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record);
  if (keys.some((key) => key !== 'code' && key !== 'returnTo')) return null;
  if (typeof record.code !== 'string' || record.code.length < 1 || record.code.length > MAX_CODE_LENGTH) return null;
  if (record.returnTo !== undefined
    && (typeof record.returnTo !== 'string' || record.returnTo.length > MAX_RETURN_TO_LENGTH)) return null;
  return { code: record.code, ...(record.returnTo === undefined ? {} : { returnTo: record.returnTo }) };
}

function safeReturnTo(raw: string | undefined, origin: string): string | null {
  if (raw === undefined) return '/game/';
  if (!raw.startsWith('/game/') || raw.includes('\\') || /%(?:2e|2f|5c|25)/iu.test(raw)) return null;
  try {
    const target = new URL(raw, origin);
    if (target.origin !== origin || !target.pathname.startsWith('/game/') || target.username || target.password) return null;
    return `${target.pathname}${target.search}`;
  } catch {
    return null;
  }
}

interface AttemptResult {
  attempts: number;
  windowStart: number;
}

async function recordAttempt(env: GatewayEnv, request: Request, key: CryptoKey, nowMs: number): Promise<AttemptResult> {
  const address = (request.headers.get('CF-Connecting-IP') ?? 'unknown').slice(0, 128);
  const ipHash = base64Url(await hmac(key, `ip:${address}`));
  const row = await env.DB.prepare(ATTEMPT_SQL).bind(ipHash, nowMs, RATE_WINDOW_MS).first<{
    attempts: number;
    window_start: number;
  }>();
  if (!row
    || !Number.isInteger(row.attempts)
    || row.attempts < 1
    || !Number.isSafeInteger(row.window_start)
    || row.window_start > nowMs) throw new Error('invalid rate limit result');
  return { attempts: row.attempts, windowStart: row.window_start };
}

function contentTypeIsJson(request: Request): boolean {
  const contentType = request.headers.get('Content-Type') ?? '';
  return /^application\/json(?:\s*;\s*charset=(?:utf-8|"utf-8"))?\s*$/iu.test(contentType);
}

async function handleAccess(request: Request, env: GatewayEnv, url: URL): Promise<Response> {
  if (request.method !== 'POST') return invalidRequest(405);
  if (!isConfiguredSecrets(env) || !hasDatabase(env.DB)) return genericUnavailable();
  if (request.headers.get('Origin') !== url.origin) return invalidRequest(403);
  if (!contentTypeIsJson(request)) return invalidRequest(415);

  let text: string;
  try {
    text = await readBoundedBody(request);
  } catch (error) {
    if (error instanceof BodyTooLargeError) return invalidRequest(413);
    return invalidRequest();
  }
  const body = parseAccessBody(text);
  if (!body) return invalidRequest();
  const redirectTo = safeReturnTo(body.returnTo, url.origin);
  if (!redirectTo) return invalidRequest();

  try {
    const key = await importHmacKey(env.BETA_SESSION_SECRET);
    const nowMs = Date.now();
    const attempt = await recordAttempt(env, request, key, nowMs);
    if (attempt.attempts > RATE_LIMIT) {
      const retryAfter = Math.max(1, Math.ceil((attempt.windowStart + RATE_WINDOW_MS - nowMs) / 1_000));
      return jsonResponse(429, { ok: false, message: 'Terlalu banyak percobaan. Coba lagi nanti.' }, {
        'Retry-After': String(retryAfter),
      });
    }
    if (!await validAccessCode(key, body.code, env.BETA_ACCESS_CODE)) {
      return jsonResponse(401, { ok: false, message: 'Kode akses tidak valid.' });
    }
    const token = await createSessionToken(key, nowMs);
    return jsonResponse(200, { ok: true, redirectTo }, {
      'Set-Cookie': sessionCookie(token, url, nowMs),
    });
  } catch {
    return genericUnavailable();
  }
}

function isGameNamespace(pathname: string): boolean {
  return pathname === '/game'
    || pathname.startsWith('/game/')
    || /^\/game(?:%2f|%5c)/iu.test(pathname);
}

function hasDangerousGameEncoding(pathname: string): boolean {
  return /%(?:2e|2f|5c|25)/iu.test(pathname) || pathname.includes('\\');
}

function canonicalGameRedirect(url: URL): Response {
  return new Response(null, {
    status: 308,
    headers: secureHeaders({ Location: `/game/${url.search}` }),
  });
}

function isHtmlNavigation(request: Request): boolean {
  return request.headers.get('Sec-Fetch-Mode') === 'navigate'
    || (request.headers.get('Accept') ?? '').toLowerCase().includes('text/html');
}

function unauthorizedGame(request: Request, url: URL): Response {
  if (isHtmlNavigation(request)) {
    const query = new URLSearchParams({ play: '1', returnTo: `${url.pathname}${url.search}` });
    return new Response(null, {
      status: 302,
      headers: secureHeaders({ Location: `/?${query.toString()}` }),
    });
  }
  return jsonResponse(401, { ok: false, message: 'Akses beta diperlukan.' });
}

function websiteProxyRequest(request: Request): Request {
  const headers = new Headers(request.headers);
  const clientAddress = request.headers.get('CF-Connecting-IP')?.trim() || 'unknown';
  headers.set('X-Forwarded-For', clientAddress);
  headers.set('X-Real-IP', clientAddress);
  return new Request(request, { headers });
}

async function handleGame(context: GatewayContext, url: URL): Promise<Response> {
  if (!isConfiguredSecrets(context.env)) return genericUnavailable();
  if (url.pathname === '/game') return canonicalGameRedirect(url);
  if (hasDangerousGameEncoding(url.pathname)) return invalidRequest();

  try {
    const key = await importHmacKey(context.env.BETA_SESSION_SECRET);
    const valid = await isValidSession(readCookie(context.request), key, Date.now());
    if (!valid) return unauthorizedGame(context.request, url);
    const response = await context.next();
    const headers = new Headers(response.headers);
    headers.set('Cache-Control', 'private, no-store');
    headers.set('X-Content-Type-Options', 'nosniff');
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  } catch {
    return genericUnavailable();
  }
}

export async function handleRequest(context: GatewayContext): Promise<Response> {
  const url = new URL(context.request.url);
  if (url.pathname === ACCESS_PATH) {
    const response = await handleAccess(context.request, context.env, url);
    if (response.status === 405) response.headers.set('Allow', 'POST');
    return response;
  }
  if (isGameNamespace(url.pathname)) return handleGame(context, url);
  if (!hasWebsite(context.env.WEBSITE)) return genericUnavailable();
  try {
    return await context.env.WEBSITE.fetch(websiteProxyRequest(context.request));
  } catch (error) {
    return upstreamUnavailable(error);
  }
}
