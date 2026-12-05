import { withSupabase } from "@supabase/server";
import { createCloudService } from "../../../packages/cloud/src/index.ts";
import {
  createCorsGateway,
  parseAllowedOrigins,
} from "./http.ts";
import { type RpcClient, SupabaseRpcStore } from "./rpc-store.ts";
import { handleVerifiedGameRequest } from "./session.ts";
import { accountUsername } from "../../../packages/accounts/src/identity.ts";
import { activeManagedSession } from "../accounts/rpc-store.ts";
import { publishedCardCopies, verifiedAccess } from './admin-context.ts';

const authenticatedFetch = withSupabase(
  { auth: "user", cors: "disabled" },
  async (request, context) => {
    try {
    const client = context.supabaseAdmin as unknown as RpcClient;
    const [access, sessionVerified] = await Promise.all([
      verifiedAccess(client, context.userClaims?.id, context.jwtClaims?.session_id),
      activeManagedSession(client, context.userClaims?.id, context.jwtClaims?.session_id),
    ]);
    const store = new SupabaseRpcStore(client);
    const service = createCloudService(store, {
      trustedActor: {
        id: context.userClaims?.id ?? '',
        isAdmin: access?.isAdmin === true && !access.suspended,
        showAdminBadge: access?.showAdminBadge !== false,
      },
      loadCardCopies: () => publishedCardCopies(client),
    });
    return await handleVerifiedGameRequest(request, {
      actor: context.userClaims?.id,
      playerName: accountUsername({ email: context.jwtClaims?.email, user_metadata: context.jwtClaims?.user_metadata }),
      sessionId: context.jwtClaims?.session_id,
      sessionVerified,
      client,
      service,
    });
    } catch {
      return Response.json({ ok: false, code: 'RETRYABLE', error: 'Layanan akun sedang sibuk. Coba lagi sebentar.' }, { status: 500 });
    }
  },
);

const allowedOrigins = parseAllowedOrigins(Deno.env.get("ALLOWED_ORIGINS"));

export default {
  fetch: createCorsGateway(authenticatedFetch, allowedOrigins),
};
