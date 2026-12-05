# WNI Simulator — handoff for Gemini 4 Argon

**Prepared:** 5 November 2026  
**Purpose:** Give a coding assistant enough context to understand this project before taking on a specific task. This is a project overview, not a request to change code.

## Start here

You are joining an existing project called WNI Simulator. Read this handoff, then check the current code and the linked project docs before acting. The user will provide the next task. Do not invent a task or deploy a change without being asked.

Treat active code, configuration, SQL migrations and tests as evidence for current behavior. Some design documents and implementation notes describe earlier snapshots. If documentation and current code disagree, trace the live code path and call out the discrepancy before relying on either version.

## What the project does

WNI Simulator is a browser game inspired by the supplied Hecticholic board-game analysis PDF. It adapts Indonesian economic life into a satirical survival board game: players roll dice, move around the board, buy and rent property, pay charges, draw event cards and try to outlast the other players.

Friends can play online in private rooms, or one person can play locally against computer opponents. The web app also has username-and-password accounts, friend requests and room invitations, private room chat, match spectating, an admin panel, a card library, game rules, sound effects and light/dark appearance settings. A small **NEW GAME** promo links to the separate TowerRace game.

The main game is a responsive web app; it is not a native mobile application. Its interface and gameplay are in Indonesian.

## Main gameplay

- A match has 2–5 human or computer seats. Solo play adds a computer opponent. Players start with Rp20 million.
- The board has 40 equal square spaces. Each new match selects 25 distinct Indonesian cities from the city catalog and snapshots their saved 2026 UMK/UMP-based land prices for the whole match.
- Players buy land, build, pay rent, tolls, taxes, court costs and other effects, and can face bankruptcy. A landing on another player's land asks for rent confirmation before money moves.
- The 280-card collection has two 140-card decks. Takdir has 84 beneficial and 56 adverse cards; Musibah has 140 adverse cards. Cards are drawn only when landing on those spaces. News-based card text distinguishes real-world context from fictional game consequences; card text does not change server-defined effects.
- Court dice display the verdict and route. Jail uses a private, randomized Indonesian history quiz: 50-question bank, three chances and 10 seconds per question; three failures require Rp1.5 million bail and end the turn.
- Skipped turns advance automatically. Dice destinations, acquired cards, court results and victory are surfaced in popups.
- Friends can invite one another, chat inside a room, and spectate a friend's active game. Spectators do not get a seat or access private hands, quiz answers, chat or admin controls.
- Server-authorized admin tools manage users, rooms and card copy. Secret Admin Abuse actions are separately guarded by server-side role checks; a hidden UI control is not a security boundary.

## How the application is organized

| Area | Responsibility |
| --- | --- |
| `apps/web/` | React + TypeScript frontend, board, room/lobby UI, account pages, responsive controls, social features and admin UI |
| `packages/game/` | Shared game rules, state transitions, bots, dice, court, quiz flow, admin effects and player views |
| `packages/content/` | Cards, source notes, city catalog, wage references and news/program content |
| `packages/cloud/`, `packages/protocol/` | Cloud commands, response contracts and local multiplayer protocol types |
| `packages/accounts/`, `packages/social/`, `packages/admin/` | Account, social, and admin contracts and shared behavior |
| `packages/ha/` | High-availability coordinator and Supabase/Firestore replication logic |
| `supabase/functions/` | Server-side account, game, admin, social and HA bridge APIs |
| `supabase/migrations/` | Database schema, functions, policies, replication fences and feature migrations |
| `cloudflare/ha/` | Independent game gateway, session continuity, durable coordinator and request journal |
| `firebase/` | Firestore backup security configuration |
| `apps/server/` | Optional local Node.js/Socket.IO multiplayer server and persistence adapter |
| `tests/` | Unit, integration, database and browser regression suites |
| `docs/` | Gameplay rules, release/operations guides, architecture decisions and implementation notes |

Useful entry points:

- `apps/web/src/main.tsx` mounts providers and the app.
- `apps/web/src/App.tsx` assembles the play, cards, rules, friends and admin pages.
- `apps/web/src/connection.ts` selects the configured game connection once at build time.
- `packages/game/src/index.ts` contains the shared game engine and legal transitions.
- `packages/cloud/src/index.ts` implements cloud room behavior around that engine.
- `supabase/functions/game/index.ts` is the Supabase game API entry point.
- `cloudflare/ha/worker.ts` is the independent continuity gateway entry point.

## Runtime and data paths

The frontend backend choice is made at build time by `packages/config/src/browser.ts`:

1. **Hosted account mode:** Cloudflare Pages serves the static React app. Supabase Auth provides username/password sessions; the `accounts`, `game`, `admin` and `social` Edge Functions enforce account and game operations. Supabase Postgres stores primary records and private projections.
2. **HA game gateway (optional config):** When `VITE_GAME_GATEWAY_URL` is set, game commands go through the independent Cloudflare Worker and its Durable Object coordinator. Supabase remains the preferred persistence provider. Firestore is a private server-side standby for continuity of already-verified active matches if Supabase storage is unavailable. This is not full failover for new logins, new rooms, friends/chat, spectator discovery or admin tools. See `docs/FIREBASE-FAILOVER.md` before changing this path.
3. **Local guest mode:** `npm run dev:local` starts Vite and the Node/Socket.IO server. It uses the local durable room store and does not need Supabase account credentials. It is a distinct runtime path from production Supabase mode.

The browser must not connect to Firebase backup collections directly. Game actions are validated on the server, and the HA journal protects command order, idempotency, dice/payment results and recovery. Never test failover by disabling the live primary database.

## Accounts, authorization and sensitive data

- Accounts use username/password without SMTP or email confirmation. Username login is case-insensitive; the registered capitalization is preserved for display.
- Password recovery and recovery questions were removed. `docs/USERNAME-AUTH-DESIGN.md` is an older design snapshot and conflicts with current behavior; follow current code/migrations and README instead.
- Admin access must come from the server-checked role. Never grant it through browser metadata or trust a hidden/visible UI control.
- Keep Supabase service-role credentials, Firebase service-account keys, Worker secrets, passwords, access/continuity tokens and private deployment values out of source files, generated assets, logs and handoff notes. Use ignored local environment files or the authorized secret store. Do not open and repeat secret values.
- Do not use real user accounts or live match data for tests. Use existing synthetic fixtures and inspect their cleanup procedures.

## Local work

Requires Node.js 22.12 or newer. Install dependencies with `npm ci`.

- For local guest multiplayer with no Supabase account setup: `npm run dev:local`, then open the Vite URL printed in the terminal (normally `http://localhost:5173`).
- For hosted Supabase mode: configure `.env.local` from `.env.example` with the Supabase Project URL and **publishable** key. Never put a secret/service-role key in `VITE_*` variables.
- Build the standalone web frontend with `npm run build:web`; it type-checks and produces `dist/client` for static hosting.
- Read `docs/SUPABASE-DEPLOYMENT.md` before configuring hosted services or changing production releases. Deployments affect the user's live site and cloud resources.

Useful commands are listed in `package.json`. Choose only the checks relevant to a requested code change and wait for them to finish; do not infer success from an earlier run or from documentation alone.

## Project references

- [README](../README.md): product overview, features, deployment and local run paths.
- [PRODUCT](../PRODUCT.md) and [DESIGN](../DESIGN.md): product constraints and visual direction.
- [Social and gameplay](SOCIAL-AND-GAMEPLAY.md): room, card, turn, rent, friend and chat behavior.
- [Admin panel](ADMIN-PANEL.md) and [Admin Abuse](ADMIN-ABUSE.md): authorization and admin tools.
- [Firebase game failover](FIREBASE-FAILOVER.md): HA architecture, outage boundary and safe recovery.
- [Supabase deployment](SUPABASE-DEPLOYMENT.md): hosted setup and release procedures.
- [Local integration](LOCAL-INTEGRATION.md): optional website + local game setup; this is separate from standalone production hosting.
- [Card audit](CARD-AUDIT-2026-10-23.md), [card sources](CARD-NEWS-SOURCES.md) and [deck assignment](DECK-ASSIGNMENT.md): factual grounding and card rules.
- [Appearance and sound](APPEARANCE-AND-SOUND.md): themes, audio and user preferences.
- [Implementation log](IMPLEMENTATION-LOG.md): dated change notes; verify historic claims against current code.

## Ready-to-use instruction for the next task

> First inspect the current implementation and the project docs linked in `docs/GEMINI-4-ARGON-HANDOFF.md`. Explain which files and runtime path your proposed change touches, preserve existing user edits, then implement only the requested scope. Keep game authority and authorization on the server, preserve command idempotency and privacy, and do not expose secrets. State what you changed and what you verified. Do not deploy or modify cloud resources unless I explicitly ask.
