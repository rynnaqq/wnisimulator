import { withSupabase } from '@supabase/server';
import { CARDS } from '../../../packages/content/src/index.ts';
import { createCorsGateway, parseAllowedOrigins } from '../game/http.ts';
import type { RpcClient } from '../game/rpc-store.ts';
import { handleAdminRequest } from './http.ts';
import { createAdminService } from './service.ts';
import { SupabaseAdminStore } from './store.ts';

const authenticatedFetch = withSupabase(
  { auth: 'user', cors: 'disabled' },
  (request, context) => handleAdminRequest(request, {
    actor: context.userClaims?.id,
    sessionId: context.jwtClaims?.session_id,
    service: createAdminService(
      new SupabaseAdminStore(context.supabaseAdmin as unknown as RpcClient),
      CARDS,
    ),
  }),
);

export default {
  fetch: createCorsGateway(authenticatedFetch, parseAllowedOrigins(Deno.env.get('ALLOWED_ORIGINS'))),
};
