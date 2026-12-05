import { withSupabase } from '@supabase/server';
import { createSocialService } from '../../../packages/social/src/index.ts';
import { createCorsGateway, parseAllowedOrigins } from '../game/http.ts';
import { handleSocialRequest } from './http.ts';

const authenticatedFetch = withSupabase(
  { auth: 'user', cors: 'disabled' },
  (request, context) => handleSocialRequest(request, {
    actor: context.userClaims?.id,
    sessionId: context.jwtClaims?.session_id,
    service: createSocialService(context.supabaseAdmin),
  }),
);

export default {
  fetch: createCorsGateway(
    authenticatedFetch,
    parseAllowedOrigins(Deno.env.get('ALLOWED_ORIGINS')),
  ),
};
