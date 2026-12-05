# Username Accounts Implementation Plan

> **For agentic workers:** Use scoped subagent implementation for SQL and UI; the main agent owns backend integration and verification.

**Goal:** Replace email authentication with the owner's username/password and three-answer recovery workflow.

**Architecture:** Preserve Supabase Auth JWTs and game UUIDs. A public, throttled `accounts` Edge Function creates confirmed internal identities and validates privately hashed answers. A private database profile links usernames to Auth users.

**Tech Stack:** Existing React/TypeScript, Supabase Auth/Edge/Postgres, Web Crypto, Vitest/PGlite, Playwright, Cloudflare Pages.

**Spec:** `docs/USERNAME-AUTH-DESIGN.md` (owner's requested behavior supersedes the earlier SMTP setup).

## Global constraints

- No email or SMTP requirement in the account flow; preserve online multiplayer identities.
- All three recovery answers are required at signup and reset; never persist plaintext answers or passwords.
- Usernames: normalized `[a-z0-9_]{3,24}`; passwords: 8–128; answers: 1–120 characters after normalization.
- Keep private records service-only, forced RLS, explicit RPC grants, and protected game JWT verification.
- Root owns shared accounts code/Edge integration/docs; SQL worker owns its new migration/tests; UI worker owns Auth UI and cloud browser fixtures/tests. No Git repository exists; no commits/worktree changes are required.

## Review focus

- One wrong answer or swapped answers must never reset a password.
- Unknown usernames and wrong answers return the same failure without exposing stored data.
- Concurrent reset claims, profile-store failures, and rate-limit RPC errors fail closed.
- Registration, refresh, logout, and password reset preserve or invalidate the appropriate managed sessions.
- Long signup forms remain usable by keyboard and on phones without horizontal overflow.

## 1. Account backend and secure answer handling — main agent

- [x] Write failing service/crypto/HTTP tests in `tests/accounts/service.test.ts`, `security.test.ts`, and `edge.test.ts`.
- [x] Create `packages/accounts/src/{identity,types,security,index}.ts` and `supabase/functions/accounts/{index,http,rpc-store,admin}.ts`.
- [x] Contract: POST `{action:'register'|'reset-password',username,password,answers:{realName,favoriteAnimal,city}}`; return `{ok:true}` or a controlled failure with code and optional retry delay. Public endpoint uses server admin only; browser receives no credentials from it.
- [x] Add verified-session gate to the protected `game` handler; update frozen Deno checks for both functions.
- [x] Verify malformed requests, all three answers, normalization, salts, rate limits, compensation, generic errors, and stale sessions.

## 2. Private recovery database — SQL worker

- [x] Create a CLI-named migration with private recovery profiles and persistent rate buckets.
- [x] Implement service-only `wni_accounts_get_recovery`, `save_recovery`, `claim_recovery`, `rate_limit`, and `session_active` RPCs.
- [x] Run PGlite tests for constraints, grants/RLS, insert-only registration, CAS, limits, session checks, and user-delete cascade.
- [x] Main agent applies the reviewed migration to the connected project and aligns its local filename with hosted migration history.

## 3. Username UI and browser flow — UI worker

- [x] Replace email UI and recovery links with username/password, required registration questions, and answer-based reset.
- [x] Sign in using `usernameEmail()` after registration; retain Supabase session storage and game AuthProvider contract.
- [x] Remove product exposure of internal email identifiers. Clear sensitive form state on mode changes and completion.
- [x] Update cloud browser fixtures and prove registration, bad/good reset, new/old password behavior, logout, phone layout, and multiplayer.

## 4. Publish and verify — main agent

- [x] Run integrated unit/SQL/browser tests, TypeScript, production build, and frozen Deno checks.
- [x] Run hosted advisors, apply migration, and deploy accounts (public) and game (verified-user) functions.
- [x] Verify real hosted registration, login, recovery, revocation, and multiplayer with generated identities; inspect private permissions and clean only test data.
- [x] Publish the replacement Pages build and smoke-test the stable public URL.
- [x] Update README/deployment guide/log to remove the SMTP prerequisite and record actual verification limits.
