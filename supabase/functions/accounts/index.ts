import { withSupabase } from '@supabase/server';
import { createAccountService } from '../../../packages/accounts/src/index.ts';
import { createCorsGateway, parseAllowedOrigins } from '../game/http.ts';
import type { RpcClient } from '../game/rpc-store.ts';
import { SupabaseAccountAdmin, type AccountAdminClient, type AccountPasswordClient } from './admin.ts';
import { handleAccountRequest } from './http.ts';
import { SupabaseAccountStore } from './rpc-store.ts';

// Registration necessarily starts without a logged-in user.
// Every privileged operation is validated and throttled by the account service.
const publicFetch = withSupabase({ auth: 'none', cors: 'disabled' }, (request, context) => {
  const store = new SupabaseAccountStore(context.supabaseAdmin as unknown as RpcClient);
  const admin = new SupabaseAccountAdmin(context.supabaseAdmin as unknown as AccountAdminClient, context.supabase as unknown as AccountPasswordClient);
  return handleAccountRequest(request, createAccountService(store, admin));
});

export default {
  fetch: createCorsGateway(publicFetch, parseAllowedOrigins(Deno.env.get('ALLOWED_ORIGINS'))),
};
