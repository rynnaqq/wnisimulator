# Website and Game Integration Implementation Plan

> **For agentic workers:** Use the installed orchestrate routing. Parent owns runtime integration, deployment, and final verification; scoped coders own disjoint changes. Execute continuously under the user's instruction to implement the previously presented design.

**Goal:** Preserve all existing website functionality and host it with WNI Simulator behind a server-validated beta dialog on the existing Cloudflare Pages origin.

**Architecture:** Pages Functions routes website requests to a private Next.js Worker via a service binding and serves game assets below `/game/` only after validating a signed beta cookie. Website data moves to D1 and uploads use a D1-backed storage facade (optional R2), while SQLite/local uploads remain supported for local operation. The game keeps its existing production Supabase backend.

**Tech Stack:** Next.js 16.4.1, OpenNext Cloudflare 1.20.12, Wrangler 4.151.1, Vite, Pages Functions, Web Crypto, D1, R2, existing Supabase.

**Spec:** `docs/WEBSITE-GAME-INTEGRATION-ANALYSIS.md`, approved for execution by the user's “Kerjakan!” instruction.

## Global constraints

- Preserve story/portfolio, locales, admin roles/sessions, CMS, drafts, leads/brief, upload validation, notifications, retention, and backup.
- Do not print, publish, or embed real beta code, admin passwords, provider credentials, session values, or private migration data.
- Publish only explicit build output. Keep migration backups and operational files outside asset directories.
- Keep the website and game source folders in place. Both lack Git; maintain private file snapshots before editing existing files.
- Validate locally and against a preview before replacing the production deployment. Do not delete historical deployments or user data without separately required authorization.

## Review focus

- Story replay and returning visits must not leave an open dialog or render the launcher during the story.
- Direct game HTML/assets, encoded paths, expired cookies, foreign POST origins, and room invite links must obey access control.
- D1 concurrency must preserve brief idempotency, session revocation, notification claims, and rate limits.
- Migration must include SQLite WAL changes and existing uploads without exposing account or lead data.
- Website deployment must not expose a second unprotected Worker URL or discard headers, locales, CMS updates, or image handling.

## Execution rulings

- Cloudflare returned HTTP 403/code 10042 for R2 after successful OAuth. R2 is not enabled. Use a D1-backed upload facade with bounded chunks and the same 5 MB image contract; retain optional R2 bindings for accounts that already enable it. This preserves upload functionality without modifying billing. The facade must pass byte-exact round-trip and atomic-write tests before deployment.

## Task 1: Cloudflare runtime and safe operational tooling (parent)

**Files:** Website `next.config.ts`, `package*.json`, new `open-next.config.ts`, `cloudflare/worker.ts`, `cloudflare/wrangler.jsonc`; game integration scripts/configs.

- [x] Snapshot existing source/config files outside deployment output; save a consistent SQLite backup.
- [x] Install pinned compatible Next/OpenNext/Wrangler versions and read current official adapter documentation.
- [x] Build a wrapper that injects `globalThis.__RUANG_PLATFORM = {DB, UPLOADS}` before handling Next requests; disable public Worker routes.
- [x] Verify Worker bundling with no executable local SQLite/filesystem dependency on the production path, adding a production alias only where needed.
- [x] Discover existing Cloudflare auth without printing it and inventory Pages/D1/R2/Worker configuration.

## Task 2: Website persistence and feature preservation (website_persistence)

**Files:** Website `lib/db*`, `lib/platform.ts`, `lib/auth.ts`, `lib/notifications.ts`, server `app/**`, maintenance scripts/tests, `cloudflare/migrations`.

**Consumes:** Runtime global `{DB, UPLOADS}`; absence selects the local adapter.
**Produces:** Async equivalents of existing database APIs; D1 schema; R2 upload/GET behavior; updated server call sites.

- [x] Exercise existing persistence contracts with async APIs; introduce failing cases for D1 concurrency/upload behavior.
- [x] Implement async D1 and SQLite adapters with parameterized statements and atomic operations.
- [x] Update admin/API/server pages/scripts and existing tests to await persistence and session operations.
- [x] Preserve local SQLite backups and image content validation; serve R2 uploads through the existing `/uploads/` path.
- [x] Run backend/upload tests and TypeScript checks; report adapter integration requirements.

## Task 3: Story-aware beta launcher (beta_launcher)

**Files:** Website `components/HomeJourney.tsx`, new `GameLauncher.tsx`/CSS module, `tests/e2e/game-launcher.spec.ts`.

**Consumes:** POST `/api/beta/access` JSON `{code, returnTo?}`; success `{ok:true,redirectTo}`, error `{ok:false,message}`.
**Produces:** Accessible localized dialog and launcher visible only in the ready portfolio phase.

- [x] Test story phase, keyboard/focus/error behavior, and mobile layout using a dummy code.
- [x] Add native dialog/portal, responsive launcher, loading/error copy, safe navigation, code clearing, and replay cleanup.
- [x] Honor `?play=1&returnTo=...` only after the story completes; preserve room invitations through the API.
- [x] Run the scoped browser tests and TypeScript checks.

## Task 4: Pages gateway and beta access (beta_gateway)

**Files:** Game `cloudflare/gateway/**`, `cloudflare/migrations/0001_beta.sql`, `tests/cloudflare/**`.

**Consumes:** `{request,env:{DB,WEBSITE,BETA_ACCESS_CODE,BETA_SESSION_SECRET},next}`.
**Produces:** `handleRequest(context):Promise<Response>`.

- [x] Write failing tests for valid/wrong code, malformed/large bodies, origin checks, tampered/expired sessions, rate limits, direct assets, and safe return paths.
- [x] Implement Web Crypto code/session validation and 8-hour HttpOnly/Secure/SameSite cookie; retain secrets only server-side.
- [x] Enforce an atomic persistent 10-attempt/10-minute budget and fail closed when required bindings/secrets are absent.
- [x] Gate `/game/*` before static asset delivery; proxy other routes through the fixed Worker service binding.
- [x] Run scoped Vitest checks and report schema/interface details.

## Task 5: Combined build, migration, and preview (parent)

**Files:** Game `vite.config.ts`, `apps/web/index.html`, new `functions/_middleware.ts`, `wrangler.toml`, integration build/migration/deploy scripts, package scripts, operational docs.

- [x] Build the game with base `/game/` into a distinct combined Pages output, including routing/security metadata and no private files.
- [x] Configure Pages WEBSITE service binding and shared D1 beta limiter; configure Worker DB/UPLOADS bindings.
- [x] Migrate website data from a consistent snapshot and upload existing images through a private operational path.
- [x] Set beta secrets through provider secret storage without placing values in public files or logs.
- [x] Deploy the private Worker and a Pages preview; verify website/admin/brief/upload and beta/game access on real Cloudflare runtime.
- [x] Check old deployment/preview access and apply reversible access restrictions available to the existing account; document any remaining limitation.

## Task 6: Integrated verification and production (parent)

- [x] Run website TypeScript/backend/upload and launcher checks, game TypeScript/unit checks, and production builds.
- [x] Run local and preview access-control tests plus desktop/mobile browser flows with dummy/local credentials or privately loaded real secrets.
- [x] Inspect published asset output for private env values and credential patterns without printing matched values.
- [x] Obtain one independent code review of security/runtime integration, correct material findings, and rerun affected checks.
- [x] Deploy the verified combined production build as already requested by the user; verify root website, gate, game, admin auth boundary, uploads, and important headers.
- [x] Record actual results/URLs and any provider limitation; do not claim unverified features are working.

## Actual completion record

Production was deployed to https://wni-simulator-1ne.pages.dev on 19 October 2026. See docs/CLOUDFLARE-INTEGRATION.md for verification evidence and operation commands. The user explicitly retained all seven historical deployments. Their URLs still serve older public game builds; Cloudflare Access activation was requested through the user dashboard because the available API authorization rejects Access operations. This limitation is documented and is not treated as verified protection. No historical deployment was deleted.
