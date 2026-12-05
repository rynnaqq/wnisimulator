import { activeManagedSession } from '../accounts/rpc-store.ts';
import { handleAuthenticatedGameRequest, type AuthenticatedContext } from './http.ts';
import type { RpcClient } from './rpc-store.ts';
import { displayUsername } from '../../../packages/accounts/src/identity.ts';

export async function handleVerifiedGameRequest(
  request: Request,
  context: AuthenticatedContext & { sessionId?: unknown; client: RpcClient; sessionVerified?: boolean },
): Promise<Response> {
  try {
    if (
      typeof context.playerName !== 'string'
      || !displayUsername(context.playerName)
      || (context.sessionVerified !== undefined
        ? !context.sessionVerified
        : !await activeManagedSession(context.client, context.actor, context.sessionId))
    ) {
      return Response.json({ ok: false, code: 'INVALID_SESSION', error: 'Sesi akun sudah berakhir. Masuk lagi dengan username dan password.' }, { status: 401 });
    }
  } catch {
    return Response.json({ ok: false, code: 'RETRYABLE', error: 'Layanan akun sedang sibuk. Coba lagi sebentar.' }, { status: 500 });
  }
  return handleAuthenticatedGameRequest(request, context);
}
