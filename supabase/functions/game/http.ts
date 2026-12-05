import type { ServerResponse } from "../../../packages/protocol/src/index.ts";
import type { CloudCommand } from "../../../packages/cloud/src/types.ts";
import { displayUsername, normalizeUsername } from "../../../packages/accounts/src/identity.ts";

const DEFAULT_ALLOWED_ORIGINS = [
  "https://aurvy.ai.id",
  "https://wni-simulator-1ne.pages.dev",
  "http://localhost:5173",
  "http://127.0.0.1:5173",
] as const;

export const MAX_COMMAND_BYTES = 32 * 1024;

const ALLOWED_HEADERS = [
  "authorization",
  "x-client-info",
  "apikey",
  "content-type",
  "x-retry-count",
  "traceparent",
  "tracestate",
  "baggage",
].join(", ");

export interface CommandService {
  execute(actor: string, command: CloudCommand): Promise<ServerResponse>;
}

export interface AuthenticatedContext {
  actor?: string | null;
  playerName?: string | null;
  service: CommandService;
}

export type FetchHandler = (request: Request) => Response | Promise<Response>;

function json(body: unknown, status: number, headers?: HeadersInit): Response {
  return Response.json(body, { status, headers });
}

function failure(
  error: string,
  code: "INVALID_SESSION" | "RETRYABLE" | "VALIDATION",
): ServerResponse {
  return { ok: false, error, code };
}

function isAllowedOriginValue(value: string): boolean {
  try {
    const parsed = new URL(value);
    return (parsed.protocol === "http:" || parsed.protocol === "https:") &&
      parsed.origin === value.replace(/\/$/, "");
  } catch {
    return false;
  }
}

export function parseAllowedOrigins(raw?: string | null): ReadonlySet<string> {
  const values =
    raw?.split(",").map((value) => value.trim().replace(/\/$/, "")).filter(
      Boolean,
    ) ?? [];
  const valid = values.filter(isAllowedOriginValue);
  return new Set(valid.length > 0 ? valid : DEFAULT_ALLOWED_ORIGINS);
}

function copyWithCors(response: Response, origin: string | null): Response {
  const headers = new Headers(response.headers);
  const previousVary = headers.get("Vary");
  if (
    !previousVary?.split(",").some((value) =>
      value.trim().toLowerCase() === "origin"
    )
  ) {
    headers.set("Vary", previousVary ? `${previousVary}, Origin` : "Origin");
  }
  if (origin) headers.set("Access-Control-Allow-Origin", origin);

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function preflight(origin: string): Response {
  return new Response(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Headers": ALLOWED_HEADERS,
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Max-Age": "86400",
      "Vary": "Origin",
    },
  });
}

/**
 * Applies the deployment origin allow-list outside `withSupabase`, so auth errors
 * and preflight responses carry the same CORS policy as successful commands.
 */
export function createCorsGateway(
  authenticatedFetch: FetchHandler,
  allowedOrigins = parseAllowedOrigins(),
): FetchHandler {
  return async (request) => {
    const origin = request.headers.get("Origin");
    if (origin && !allowedOrigins.has(origin)) {
      return copyWithCors(
        json(failure("Origin tidak diizinkan.", "VALIDATION"), 403),
        null,
      );
    }

    if (request.method === "OPTIONS") {
      if (!origin) {
        return copyWithCors(
          json(failure("Header Origin diperlukan.", "VALIDATION"), 400),
          null,
        );
      }
      return preflight(origin);
    }

    if (request.method !== "POST") {
      return copyWithCors(
        json(failure("Gunakan metode POST.", "VALIDATION"), 405, {
          Allow: "POST, OPTIONS",
        }),
        origin,
      );
    }

    const response = await authenticatedFetch(request);
    return copyWithCors(response, origin);
  };
}

export async function handleAuthenticatedGameRequest(
  request: Request,
  context: AuthenticatedContext,
): Promise<Response> {
  if (!context.actor || typeof context.actor !== "string") {
    return json(failure("Sesi login tidak valid.", "INVALID_SESSION"), 401);
  }

  const declaredSize = Number(request.headers.get("Content-Length"));
  if (Number.isFinite(declaredSize) && declaredSize > MAX_COMMAND_BYTES) {
    return json(failure("Perintah terlalu besar.", "VALIDATION"), 413);
  }

  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await request.arrayBuffer());
  } catch {
    return json(
      failure("Badan permintaan tidak dapat dibaca.", "VALIDATION"),
      400,
    );
  }
  if (bytes.byteLength > MAX_COMMAND_BYTES) {
    return json(failure("Perintah terlalu besar.", "VALIDATION"), 413);
  }

  let command: unknown;
  try {
    command = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return json(failure("JSON perintah tidak valid.", "VALIDATION"), 400);
  }

  if (context.playerName && command && typeof command === 'object' && !Array.isArray(command)) {
    const envelope = command as Record<string, unknown>;
    const payload = envelope.payload;
    if ((envelope.event === 'room:create' || envelope.event === 'room:join') && payload && typeof payload === 'object' && !Array.isArray(payload)) {
      // A display-case update may precede JWT refresh. Accept only a casing
      // variant of this same account, never an unrelated client nickname.
      const supplied = (payload as Record<string, unknown>).name;
      const name = typeof supplied === 'string' && normalizeUsername(supplied) === normalizeUsername(context.playerName)
        ? displayUsername(supplied) ?? context.playerName : context.playerName;
      command = { ...envelope, payload: { ...payload, name } };
    }
  }

  try {
    const response = await context.service.execute(
      context.actor,
      command as CloudCommand,
    );
    return json(response, 200);
  } catch {
    return json(
      failure("Server game sedang sibuk. Coba lagi.", "RETRYABLE"),
      500,
    );
  }
}
