# Supabase multiplayer and static hosting

Approved scope: prepare configuration first; the owner has no Supabase project yet.
The existing game and card rules remain the basis of this migration.

## Deployment architecture

- Cloudflare Pages serves the React build in `dist/client`. The same build can be hosted by Netlify or another static host.
- Supabase Auth provides managed sessions for username/password accounts. The `accounts` Edge Function creates confirmed internal identities without SMTP and resets passwords only after all three private recovery answers match. This supersedes the original email-confirmation plan at the owner's request.
- An authenticated `game` Edge Function validates every room command and runs the existing game engine. Dice and hidden decks stay on the server.
- Postgres holds private room snapshots and idempotent command receipts. Atomic compare-and-swap commits serialize competing actions and enforce one active seat per account.
- Only per-account projections enter the public Realtime table. Row Level Security allows an account to read only its own projection, including only its own hand. Browsers cannot write game state.
- Realtime delivers changes; periodic authenticated resynchronization recovers missed updates. Account identity restores a seat after refresh or device changes. Verified heartbeats provide presence and host transfer.

## Implementation sequence

1. Add the cloud store contract, database migration, privilege/RLS tests, and deployment configuration.
2. Add a portable command service and authenticated Edge adapter, with tests for privacy, authorization, races, retries, and multiplayer lifecycle.
3. Add the login experience and Supabase client transport while preserving explicit local Socket.IO development mode.
4. Configure static builds and document Supabase, redirect URLs, CORS, Pages settings, and deployment commands.
5. Verify the existing rules, cloud command service, SQL policies, browser login flows, reconnect behavior, and production build. Record limits honestly: a live Supabase/Auth/Realtime deployment requires the owner's new project.

## Shared contract

`packages/cloud/src/types.ts` is the integration boundary. Public RPC functions `wni_find_room`, `wni_load_room`, `wni_read_request`, `wni_commit_room`, and `wni_rate_limit` are executable only by `service_role`. Every function is security invoker with a fixed search path. The Edge Function derives the actor from verified Auth, never request data.

RPC arguments use `p_` names. `wni_commit_room` receives `p_actor`, `p_request_id`, `p_fingerprint`, `p_expected_revision`, `p_record`, `p_views`, `p_response` and returns the `CommitResult` JSON contract. Creation expects revision zero; updates expect the prior revision. `wni_find_room(p_user_id)` returns a code or null, `wni_load_room(p_code)` returns the private record or null, `wni_read_request(p_user_id,p_request_id)` returns a saved receipt or null, and `wni_rate_limit(p_user_id)` returns a boolean.

`public.wni_room_views` has `user_id` (primary key), `room_code`, `revision`, and `view` JSON. Only authenticated SELECT of `(select auth.uid()) = user_id` is granted. The client subscribes only to filtered INSERT/UPDATE, because Postgres Changes DELETE events do not receive RLS filtering. Authenticated heartbeats detect membership removal. Private tables live in `wni_private` with RLS and no browser grants.

Cloud commands carry event, requestId, optional code and payload. All mutations use idempotency, and game actions additionally carry engine version. Public room snapshots include a room revision, so delayed responses cannot undo a newer turn or rematch.
