# Firebase Game Failover Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox syntax for tracking.

**Goal:** Keep existing multiplayer matches playable through Supabase outages using Firebase project `wni-simulator-eebac`, then safely synchronize and recover.

**Architecture:** A dedicated Cloudflare Worker and one SQLite Durable Object serialize the portable game service and journal its exact decisions. Fenced Supabase and Firestore adapters persist ordered commits/checkpoints. Independent bounded match credentials and one browser API retain active sessions and pending request IDs.

**Tech Stack:** Existing TypeScript engine, Cloudflare Worker/Durable Object SQLite, Firestore REST/IAM, Supabase Postgres RPC, React, Vitest/PGlite/Playwright.

**Spec:** `docs/superpowers/specs/2026-10-24-firebase-game-failover-design.md`

## Global Constraints

- Existing matches first. No new login/new room/social/admin availability promise during outage; no password migration.
- Primary operation timeout 3 seconds; probes every 15 seconds; recovery after at least 120 continuous seconds AND eight successes; final barrier at most 10 seconds.
- Credential absolute lifetime at most 24 hours; at most five credentials per managed session. No browser service credentials or private game state.
- SQLite journal precedes provider writes; receipt/sequence/hash fences prevent replay and uncertain-write recomputation. Retain 24-hour receipts.
- Firestore immutable chunks at most 256 KiB, atomically published manifest; no paid plan or destructive rule replacement.
- Preserve existing gameplay, host continuation, board geometry, light/dark and audio. Use a new Worker/config; do not change neighboring Website resources.
- Shared workspace has no Git repository. Keep source-hash baseline and progress ledger instead of inventing commits/worktrees.
- User already approved implementation and selected orchestration through AGENTS.md. Proceed with bounded independent coding tasks and parent integration; no repeated plan approval gate.

## Review Focus

- A primary write succeeds but its reply is lost: one exact stored result survives promotion and restart.
- A late primary response or direct legacy/admin writer arrives during recovery: reject stale authority and preserve the newer membership and money.
- Supabase refresh fails on mobile reload: retain only independently verified existing-match access; logout/expiry still revoke it.
- Firestore mirror is behind or unavailable: never claim standby readiness or acknowledge an unpersisted result.
- Catch-up crosses leave/expiry and new commands: ordered replay, tombstones and a bounded barrier preserve all rooms and seats.

## Shared interfaces (parent-owned)

`packages/ha/src/types.ts` defines `JournalStore`/`JournalTransaction`, `ReplicaHead`, `ReplicatedEntry`, `HaCheckpoint`, `ReplicaStore`, `HaActor`, `HaStatus`, `HaResponse`, and `CoordinatorOptions`. Adapters never execute the engine. `ReplicatedEntry.input` retains unchanged `CommitInput`.

### Task 1: Durable coordinator and health policy

**Files:** Create `packages/ha/src/coordinator.ts`, `packages/ha/src/hash.ts`, `tests/ha/coordinator.test.ts`, `tests/ha/helpers.ts`.
**Interfaces:** `new HaCoordinator(journal, {primary,firebase}, options?)`; `execute(actor, command)`, `tick()`, `status()`, `checkpoint()`, `adopt(checkpoint)`, `readRoom(code)`, `findRoom(actor)`.

- [x] Write tests proving failover with exact request ID/dice result, CAS/seat isolation, restart from decided entry, unavailable standby, false-health exclusion and 120-second/eight-success recovery.
- [x] Run the targeted tests and observe missing behavior fail.
- [x] Implement journaled CloudStore using existing `createCloudService`, one serialized command path, strict receipt publication, ordered replication, authority/checkpoint install, health timers and recovery barrier.
- [x] Run targeted tests to green and report cases and remaining limitations.

### Task 2: Real database adapters and SQL fences

**Files:** Create `packages/ha/src/firestore.ts`, `packages/ha/src/supabase.ts`, a new CLI-generated Supabase migration, `tests/ha/replicas.test.ts`, `tests/ha/sql.test.ts`; scoped Firebase rules/config.
**Interfaces:** `new FirestoreReplicaStore({projectId,databaseId?,token,fetch?,prefix?})`, `new SupabaseReplicaStore({url,key,fetch?})`, both implement `ReplicaStore`. `token():Promise<string>` supplies server OAuth token. No client dependency on Firebase SDK.

- [x] Test conditional atomic writes, prefix/epoch gaps, duplicate equality/hash mismatch, immutable chunk manifest/readback, read/write health probe and service-only grants with PGlite.
- [x] Observe failures; implement adapters and isolated HA schemas/records plus inactive legacy fence, export/adoption RPC and explicit control RPC.
- [x] Tests must prove migration defaults preserve existing primary-only tests and no public role can read private backup state or invoke mutating HA RPCs.
- [x] Run affected SQL/adapter tests and return exact RPC signatures for runtime/deployment integration.

### Task 3: Browser transport and match continuity

**Files:** Modify `apps/web/src/Auth.tsx`, `supabaseConnection.ts`, `App.tsx`, browser config/types only as needed; create `apps/web/src/ha-client.ts`, focused unit/browser tests.
**Interfaces:** Optional `VITE_GAME_GATEWAY_URL`; POST `/session` with Supabase bearer returns `{ok,continuity:{token,expiresAt,user:{id,name},roomCode,sessionId}}`; POST `/game` uses continuity bearer or Supabase bearer and returns `HaResponse`; POST `/logout` revokes the continuity session. GET `/status` has no private data.

- [x] Test credential expiry/account namespace/logout, pending IDs across endpoint recovery, Supabase Auth failure with valid server-confirmed continuity, stale envelopes and failover status.
- [x] Observe failures; implement optional gateway routing while preserving default Supabase/socket behavior and existing hook API.
- [x] Keep normal signup/social/admin flows unchanged; limit continuity mode to matched existing-room actions and hide/disable unsupported tools. Never synthesize authorization from local profile alone.
- [x] Run relevant unit/type/browser checks and report exact paths and evidence.

### Task 4: Runtime, authentication and deployment setup (parent)

**Files:** Create `cloudflare/ha/worker.ts`, `journal.ts`, `auth.ts`, `firebase-auth.ts`, `wrangler.jsonc`, `tests/ha/runtime.test.ts`, `scripts/ha-*.mjs`, docs/env examples.

- [x] Authenticate Firebase CLI through OAuth, verify project/database/location without exposing credentials; request only required user browser authorization.
- [x] Test SQLite transaction wrapper, CORS/body limits, credential issuance/revocation/scope/expiry, primary session checks and operator-only inactive adoption.
- [x] Implement dedicated Worker/DO, secret-only IAM OAuth, bounded requests, alarm-driven health/outbox, redacted status and safe inactive configuration.
- [x] Prepare staged checkpoint adoption, legacy fencing, preview verification and guarded activation/rollback scripts. Stop live activation if access or integrity prerequisites are not satisfied; continue all local work.

### Task 5: Integration and verification (parent)

- [x] Integrate all contracts; run typecheck, targeted HA suite, existing units/SQL and affected Playwright cases. Fix real regressions, retain evidence of any flaky existing checks.
- [x] Verify isolated native Firestore read/write/delete and hosted Worker journal operation before activation; never disable production Supabase for testing.
- [x] Inject primary outage/uncertain response and flapping recovery into a synthetic human/bot game through the actual HTTP runtime to a winner; prove one money/dice effect and 1:1 board geometry.
- [x] Independent bounded correctness/security review, resolve material findings, rerun affected checks.
- [x] Build/privacy checks, guarded migration/deployment/adoption, byte/hash verification on production domains, final hosted smoke, implementation log and exact deployment status.
