# Supabase primary and Firebase standby for active games

Status: approved by the owner with “Yes!”; implementation in progress. Approval covers the recommended Cloudflare coordinator design and existing-match scope.
Date: 24 October 2026.

## Confirmed request

Keep an existing multiplayer match playable when Supabase is unavailable. Firebase is the secondary database. Continue checking Supabase during fallback, and return only after it is consistently healthy and has received the newer game state.

The owner selected **existing matches first**. Fresh logins, registration, new rooms, friends/chat, spectators and admin tools are not promised during an outage. Firebase project: **wni-simulator-eebac**. Firebase authorization and the availability/location of its Firestore database have not yet been verified.

## What the project already has

- `packages/cloud/src/types.ts` defines a portable `CloudStore`: room lookup/load, request receipt lookup, atomic commit, and rate limiting.
- `packages/cloud/src/index.ts` is the authoritative shared game service. It already checks command fingerprints, expected revisions, duplicate receipts, membership, bots, quiz deadlines and host continuation.
- `supabase/functions/game/rpc-store.ts` implements that store with private Postgres RPCs. The latest `wni_commit_room` atomically updates room, memberships, private per-player projections and receipts.
- `apps/web/src/supabaseConnection.ts` saves the pending command before sending it. Stable request IDs can survive an uncertain network response. The current transport and Auth boundary nevertheless depend entirely on Supabase.
- The existing Cloudflare gateway is for beta access and another website integration. It is not an independent game server. The standalone game is currently served by Cloudflare Pages.

## Approaches considered

1. **Recommended: independent Cloudflare game gateway and durable command coordinator, Supabase preferred persistence, Firestore standby.** The coordinator supplies one write order and a durable journal across either database's outage. This adds a Cloudflare durability dependency but avoids requiring Firebase to be available for every healthy-primary move.
2. **Firestore transaction as the journal/coordinator on every move, without Durable Objects.** Fewer infrastructure types, but Firestore becomes required even while Supabase is healthy. A Firebase outage would prevent primary-mode moves. This is a valid alternative if that tradeoff is preferred.

A scheduled export or independent browser switching does not meet the requirement: a stale backup can lose confirmed moves, and different players can otherwise update different copies of the same match. Those are not proposed implementations.

## Proposed architecture

```mermaid
flowchart LR
    Browser[Players and pending command IDs] --> API[Independent Cloudflare game API]
    API --> Coordinator[Durable coordinator and command journal]
    Coordinator --> Primary[Supabase preferred database]
    Coordinator --> Standby[Firestore standby]
    Coordinator --> Health[Health probes and recovery alarms]
```

The browser uses one independent HTTPS game API. It does not select the active database. The same existing server-side engine executes commands in both modes; the browser never receives the private room record, deck order, quiz answer bank or another player's hand.

For the first version, use **one SQLite-backed Durable Object coordinator for this small game's rooms**, not independent per-room writers. Its transactions also maintain the user-to-room index, so a player cannot acquire two seats by racing joins across rooms. Keep the coordinator interface separable for later scaling; sharding and a cross-shard membership protocol are outside this version.

Use a new dedicated Worker and configuration under this repository. Do not repurpose the beta-access gateway, its D1 database, the neighboring Website project or its private service bindings. Pages remains the static frontend. The independent API endpoint is supplied through browser configuration and allows only the production origins and explicit development origins.

### Durable ordering and acknowledgments

For each command:

1. Validate the authenticated gateway session, allowed action, actor and expected game version. Resolve an existing request receipt before executing the engine.
2. Serialize the operation and transactionally record its command fingerprint, resulting private room snapshot, public projections, response receipt, monotonic storage sequence, authority epoch and pending replication work in the coordinator.
3. Persist that exact result to the selected database. External writes contain the storage sequence, epoch and snapshot hash. A write with an older sequence cannot replace a newer snapshot. An identical write is an idempotent success; a same-version different hash is an integrity failure.
4. Acknowledge the action only after the journal and active database confirm persistence. If the primary write is unavailable or its reply is uncertain, retain the decided result and promote/retry it to Firestore. Never recompute dice or apply a money change a second time.
5. Update the warm standby from the same journal, with durable retry work. The coordinator closes any replication gap before a standby promotion is acknowledged. A warm mirror can lag briefly; preservation of confirmed actions depends on the durable coordinator, not a claim that asynchronous replication has zero data loss.

If Firestore is unavailable while Supabase is healthy, primary play can continue with a recorded standby-degraded state and pending mirror work. If neither database accepts the decided write, retain the command and pause safely; do not acknowledge an unpersisted move. A Cloudflare coordinator outage is also outside the availability guarantee. Its durable storage must recover pending operations after a restart.

All room-mutating entrypoints must use the coordinator. Add a primary-side write fence before activation: legacy unfenced commits and admin room mutations may not independently change protected rooms. The old Supabase game endpoint may act as a compatibility proxy while healthy, but must no longer execute a separate writer. Delayed old writes cannot overwrite later storage sequences. Supabase realtime becomes a derived notification source; it does not establish authority.

### State to replicate

Replicate the full private room snapshot, membership index, versioned per-player projections, request fingerprints/receipts, terminal tombstones, creation/update/expiry timestamps, bot scheduling, quiz deadlines and card-copy snapshot required by that match. Keep public and private data distinct even though only the gateway can access storage.

Do not copy passwords, Supabase refresh tokens, service-role keys or arbitrary Auth metadata to Firestore. Backend credentials remain deployment secrets. Use a dedicated server identity with Firestore IAM permissions; browser Firestore access is denied. Do not replace unrelated existing Firebase rules or collections.

Firestore documents are bounded. Encode snapshots as immutable chunks of at most 256 KiB, with a small manifest containing hash, epoch, sequence and chunk IDs. Publish the manifest and receipt atomically after all chunks exist. Readers verify the manifest/hash and do not use orphaned chunks. Keep request receipts separate, preserve the current 24-hour idempotency window, and use bounded application cleanup; do not enable a paid TTL/backup feature without need. Chunking and request-byte limits must be enforced before external writes. Existing database TTLs remain explicit checks rather than depending on asynchronous cleanup.

### Sessions during an outage

After a normal Supabase sign-in, exchange the valid token for a gateway-issued, random, revocable **match continuity credential**. Issuance checks the current managed Supabase session and suspension status on the server. The credential is bound to the authenticated user, Supabase session ID and adopted match, with an absolute maximum lifetime of 24 hours. Store only its hash server-side; store the browser copy under the account's namespace. It cannot create rooms, join a new room, change account details or grant admin privileges.

For an already-authorized participant, outage gameplay and reload/resume use this independent credential without calling Supabase Auth. The Auth boundary must not send a valid continuity player back to login because primary token refresh failed. Explicit logout, user change, expired/revoked credentials or departure from the match clears access; a network error must never be mistaken for an explicit logout. Do not extend the absolute lifetime using an unverified browser profile. After stable recovery, require normal fresh Supabase validation before issuing a new credential.

Core gameplay, bots, landing/card/quiz flows, turn progression, surrender/host handoff and the victory popup continue. Outage mode does not accept privileged admin-abuse commands or new role changes. Existing cosmetic badges and match effects already present in the private state remain data, not new authority. Global account revocations made outside this gateway cannot be observed while Supabase is unreachable; that bounded limitation must be documented.

### Health and automatic recovery

Persist the server-wide health state and timers, not per-browser counters:

`primary → suspect → firebase → recovering → primary`.

- Use a bounded primary operation/probe timeout (initial default 3 seconds). A genuine storage/transport failure on a journaled operation can trigger immediate guarded promotion once Firestore accepts the exact result; do not make a player wait for three failed dice submissions. Separate proactive health checks may use three consecutive failures to declare the primary suspect.
- Validation errors, wrong-turn responses, rate limits, seat conflicts and permission denials do not count as database outages.
- While on Firestore, check an authenticated private Supabase database read/write probe every 15 seconds with jitter. Probe a dedicated health record; never roll dice, alter a player's room or use the public provider status page as the source of truth. Budget and serialize probes server-side.
- Require **at least 120 seconds of continuous successful probes and at least eight consecutive successes** before attempting recovery. Any failure resets the window and leaves Firestore serving.
- Keep serving Firestore while copying the durable journal's latest room states, memberships, receipts, tombstones and projections to Supabase. Use monotonic conditional writes, never an unconditional old snapshot restore.
- At the final recovery barrier, briefly hold new mutations, finish the remaining delta, and verify all protected records' sequence/hash. Advance the authority epoch and flip the active target transactionally in the coordinator; then release commands. If catch-up or verification fails, release the barrier back to Firestore and reset recovery.
- Late primary responses and stale realtime events cannot reduce the accepted sequence or overwrite newer state. Health state, recovery progress, replication failures and backup readiness are observable without exposing room data or secrets.

The intended transition is automatic with a short reconnection delay, not a promise of uninterrupted milliseconds. Acceptance tests must show recovery well inside the existing 90-second host-disconnect grace under the tested timeout budget. Foreground participant heartbeats during a database transition must not produce a false host forfeiture.

### Browser behavior

Preserve pending command IDs across mode changes and reload. Use authenticated polling of the independent API for this first version, with a fast path for bot turns and ten-second quizzes. Do not consume a stale Supabase projection as authoritative while in standby/recovery. Continue accepting increasing room revisions plus a monotonic storage sequence/epoch envelope; reset those only for a deliberately different match.

Show a small status such as “Server cadangan aktif” or “Memulihkan server utama”; preserve the board, controls, current decision and sound deduplication. Disable new-room and Supabase-only tools with a clear temporary-unavailability message during the outage. Do not silently convert a multiplayer game into local browser play.

### Adoption and rollout

Prepare, test and deploy the independent gateway inactive first. Verify Firebase project access, Firestore location/database, least-privilege credentials and a synthetic write/read/delete without using real matches. Do not create another Firebase project or enable a paid plan automatically.

Before activation, take a protected primary snapshot and use a short controlled write barrier. Fence legacy room writes, import all active rooms/memberships and live receipts, verify mirror hashes, and then enable coordinated traffic. A current room is protected only after successful adoption; never label a stale or failed import ready. Unadopted/legacy clients receive a reload/reconnect message. Rollout must preserve active room IDs, balances, deck order, pending decisions and host ownership. If adoption cannot complete safely, release the barrier and keep primary mode without enabling fallback.

Rollback is also a reconciled handoff: never redeploy an old primary-only writer over a newer Firestore match. Stop new adoption, synchronize protected state to healthy Supabase, verify it, and only then remove the gateway fence. Retain the journal for the normal retention window.

## Verification required before claiming this works

- Adapter/contract tests for CAS, duplicate fingerprints, mismatched request IDs, seat uniqueness, rate limits, host handoff, expiry and private projections in both databases.
- Kill the primary before a move, after its write but before its reply, and after journal commit. The same request must produce one dice result and one financial effect after retry.
- Simultaneous moves, two rooms racing for the same user, old primary writers, delayed responses, coordinator restart and lost acknowledgments cannot fork state.
- Primary instability resets the 120-second window. Successful probes alone cannot flip back before data catch-up and hash verification. Recovery handles writes arriving during catch-up and terminal room deletion/tombstones.
- A full match with human players and a bot continues through a simulated outage to a winner, including cards, quiz timeout, rent confirmation, host departure and mobile reload.
- Existing verified participants continue after Supabase Auth/token-refresh failure; forged, expired, revoked and cross-room credentials fail. New logins/rooms and admin abuse are not accidentally allowed in outage mode.
- Firestore oversized payloads, interrupted chunk/manifest writes, quota errors, unavailable standby, denied public access and secret-free browser builds are exercised.
- Run existing unit/SQL, affected browser and production build checks. Run synthetic hosted probes and injected-failure tests against isolated fixtures; do not take down production Supabase to test.

## Remaining access and decisions

Owner decisions confirmed: Firebase project ID and existing-match outage scope. Proposed builder defaults: dedicated Cloudflare API/coordinator, Firestore Standard Native database, 3-second primary timeout, 15-second probes, 120-second/eight-success stability gate, 24-hour bounded continuity credential, polling rather than a second realtime stack. Tune only with test evidence.

The local workspace currently has no Firebase CLI login, Google application credentials or Firebase MCP connection. Authorized project access is required for live verification and deployment. A public Firebase web API key alone cannot grant the server's database access. Determine the existing Firestore location before creating anything; if there is no database, select its location with the owner because that choice is permanent.

## Builder-check resolutions

These are proposed implementation contracts, not additional choices required from the owner.

### Decided versus published commands

Keep the engine's `CommitInput` unchanged. Wrap it at the replication boundary in `{ epoch, sequence, stateHash, input }`, where sequence is a global, strictly increasing safe integer allocated transactionally by the one coordinator. Hash a canonical encoding of the room, membership changes, projections, response and command fingerprint. Authority changes increment epoch; sequences never reset.

The journal has `decided`, `replicating`, `durable` and `published` stages, with idempotent transitions. Only a published record is exposed as a completed move or saved success receipt. A decided record contains the exact next state, response, dice outcome and reservations; subsequent mutations of that room wait until it is published. A retry of that request resumes its recorded result. A same-ID/different-fingerprint request fails. Reads may return the previous published view with a retryable/pending status; they never expose an unconfirmed move as accepted.

On initialization after eviction/restart, load unfinished journal entries and finish their selected-provider write before admitting dependent mutations. If an external reply was lost, query the provider's stored receipt/sequence/hash: exact match confirms it; absence permits the same write; a newer version requires reconciliation rather than overwriting it. No crash path runs the engine again for a decided request. `durable → published` is a local atomic transaction updating room head, membership index, receipt and replication work.

### Storage fences and ordered replication

Each provider has a private authority/progress record and receipts. An external journal commit is accepted only when its epoch equals the installed epoch and its sequence is the next sequence after that provider's acknowledged prefix. An exact prior receipt is an idempotent success; an older epoch, a gap, or a conflicting hash is rejected. The provider's record/membership/projection/receipt/progress changes occur in one transaction. Provider replication follows global journal order; progress cannot skip an unreplicated room merely because a different room is newer.

Implement the primary enforcement in new service-only fenced Postgres RPCs, and in Firestore transactional manifest/progress updates with update-time preconditions. Every operation checks the server's active coordinator route; do not rely on caller-supplied epoch values. Legacy `wni_commit_room` receives a protected-mode guard that rejects unfenced changes after activation. Route admin room-close mutations through the coordinator; freeze those tools during fallback. Account/profile reads and unrelated data do not become room writers.

Installing a new epoch uses an explicit, authenticated checkpoint installation operation with a compare-and-set of the provider's old authority/progress. It installs the complete protected-room set, full authoritative membership map, retained receipts and tombstones, verifies their digest, then publishes the new provider epoch/progress. A large checkpoint may be staged in immutable batches, but is not visible/usable until its final manifest is atomically published. A timed-out old write is either serialized before that installation and superseded by the checkpoint, or rejected afterward because its epoch/sequence is old. Do not expose partially staged state through SQL projections or legacy reads. Use an isolated HA namespace/versioned projections until the checkpoint is published; existing direct clients must reload into the coordinated API before adoption.

### Membership and adoption authority

The coordinator's published user-to-room map is authoritative after adoption. Reserve affected user IDs when deciding create/join/leave/expiry operations, and update/release them atomically when the decision is published. Tombstones remove all human memberships and continuity credentials for that room incarnation. A pending removal cannot allow the same actor to join a second room until that removal is durable. Bot IDs never receive human memberships.

Bootstrap takes place behind the legacy write fence from one consistent primary export. Duplicate active memberships, conflicting room incarnations, missing receipts or inconsistent projections abort adoption; do not choose one copy arbitrarily. Before activation, a failed adoption returns control to the unchanged primary writer only after proving no coordinated move was acknowledged. After activation the journal is authoritative, and recovery rebuilds both providers' derived membership/projection maps from it; a disagreement is an integrity event and blocks failback.

### Outage credential lifecycle

Use opaque 256-bit random credentials, not browser-created JWTs or a new password system. A stored record contains credential hash, user ID, managed-session ID, room incarnation, permitted match identity, issue/absolute-expiry timestamps and revocation status. Only normal server-side verification against the current Supabase managed session may issue a record. Requests must match both that record and the current published human membership. A client-supplied profile or admin flag is never proof of identity. The opaque form needs no signing-key rotation; replace credentials by issuing a new random value and revoking the old record.

Different devices may hold separate records for the same verified account/session, bounded to five per session. Keep normal user/turn/version validation; this does not create an extra seat. Explicit logout revokes all continuity records for that managed session through the coordinator even if Supabase is unavailable, and clears local copies. User change clears the old browser credential. Surrender, forced removal, room expiry, terminal cleanup and rematch invalidate the old room/match binding. While an existing token is within its fixed lifetime, inability to refresh the original Supabase token alone does not revoke it. A fresh explicit logout, known suspension or observed revocation does. Recovery revalidates active sessions before renewal and revokes rejected records.

### Recovery admission barrier

Catch-up consumes the ordered journal to a recorded high-water mark while new Firebase commands continue normally. At the final barrier, transactionally stop admission of new mutations and record the last decided sequence plus the protected-room set. Finish all already-decided commands, including leave/tombstone entries; then install/verify the complete checkpoint for that sequence. Read-only views continue. New mutations during this short barrier receive `RETRYABLE` without allocating a decided record or clearing the browser's request ID; the browser retries the same command after the barrier. Do not hold an unbounded in-memory HTTP queue.

Limit the final barrier to 10 seconds. If installation/verification cannot finish within that budget, continue Firebase, reset the stability window and retry later. On success, atomically publish the new active target/epoch in the coordinator, then reopen admission. Delayed old results cannot advance coordinator progress and are ignored unless they exactly match a current unfinished journal entry. Never let a recovery timeout advance the host-absence clock as though connected players had left; preserve confirmed heartbeat liveness during the short admission barrier. Test the complete switch path against the 90-second host grace.

## Primary-source references checked

- [Cloudflare Durable Objects rules](https://developers.cloudflare.com/durable-objects/best-practices/rules-of-durable-objects/)
- [Durable transactional storage](https://developers.cloudflare.com/durable-objects/best-practices/access-durable-objects-storage/)
- [Durable Objects availability and pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/) — SQLite-backed objects are available on Free and Paid plans; limits still apply.
- [Firestore atomic REST commits](https://docs.cloud.google.com/firestore/docs/reference/rest/v1/projects.databases.documents/commit)
- [Firestore conditional preconditions](https://docs.cloud.google.com/firestore/docs/reference/rest/v1/Precondition)
- [Firestore document/request limits](https://firebase.google.com/docs/firestore/quotas)
- [Firestore REST authentication and IAM](https://firebase.google.com/docs/firestore/use-rest-api)
- [Supabase JWT/auth documentation](https://supabase.com/docs/guides/auth/jwts)

Inference: the gateway/coordinator design is specific to this application's correctness requirements; the providers do not offer an automatic cross-provider game failover product. This proposal does not migrate all of Supabase Auth or promise availability if Cloudflare and both databases fail.
