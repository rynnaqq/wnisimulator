# WNI Simulator — edisi web

> Handoff for AI coding assistants: [Gemini 4 Argon project overview](docs/GEMINI-4-ARGON-HANDOFF.md).

A playable Indonesian economic-survival board game for **2–5 human or computer players in private rooms**. Play solo against one computer or fill spare seats when playing with friends. Cloudflare Pages serves the website; Supabase provides account login, durable multiplayer rooms, and private Realtime updates. The authoritative Edge Function runs dice, cards, economy, turns, and computer decisions.

Online accounts can add friends by username, accept requests, invite friends to a lobby, and use private room chat. New games start each player with **Rp20 million**. Dice show the destination; owned-property landings ask for rent confirmation before payment. Cards are drawn only on Takdir/Musibah tiles, and computer opponents keep a more conservative Rp5 million reserve. See [social and gameplay changes](docs/SOCIAL-AND-GAMEPLAY.md).

The Friends page also shows **Tonton** beside friends in an active match. Watch their board, dice, balances, assets and turns without taking a seat or leaving your own lobby. Private hands, quizzes, room chat and admin controls remain restricted. See [friend spectating](docs/FRIEND-SPECTATING.md).

The interface includes warm light and deep forest dark themes, a persistent header switch, and system appearance in Settings. Subtle sound effects cover dice, cards, transactions, turns and wins; the speaker button and volume controls respect saved preferences. See [appearance and sound](docs/APPEARANCE-AND-SOUND.md).

All **280 cards** have been audited against their effects and references: **235 revised, 45 retained**. The 217 news cards separate a short sourced context from simulated board consequences, with 42 references. Each deck still has 140 cards: **Takdir contains 84 beneficial and 56 adverse cards; Musibah contains 140 adverse cards**. Cash rewards and other benefits appear only in Takdir, while charges can appear in either deck. The overall collection retains its 70% adverse / 30% beneficial split. Saved draw/discard/STOP piles are corrected automatically before drawing. See [deck rules](docs/DECK-ASSIGNMENT.md), the [complete card audit](docs/CARD-AUDIT-2026-10-23.md) and [source list](docs/CARD-NEWS-SOURCES.md).

## Website + game lokal

Jalankan `npm.cmd run dev:integrated` dari folder ini, lalu buka **http://127.0.0.1:8788**. Website tampil terlebih dahulu; tombol game muncul setelah story dan meminta kode beta melalui server. Mode bawaan memakai server game lokal tanpa akun cloud. Panduan data, port, dan perintah tersedia di [LOCAL-INTEGRATION.md](docs/LOCAL-INTEGRATION.md).

## Supabase + Cloudflare Pages

Production website: **https://aurvy.ai.id**, also available at **https://wni-simulator-1ne.pages.dev**. Accounts use a username and password; registration asks only for those two fields. Account recovery and security questions have been removed. No email, SMTP, or confirmation callback is required. The owner's connected Supabase project `psfpkxznjkdjnludhlzr` provides managed account sessions and multiplayer storage. Online rooms automatically use the account username, preserving its display capitalization while login remains case insensitive.

Every new match selects 25 different cities from the 98-city catalog. Land prices follow 75% of each city's saved 2026 UMK/UMP reference, rounded to Rp50,000; rents and buildings use that same saved economy. All players, computers, certificates, and transactions share the snapshot, including after refresh or reconnection. Existing matches retain their saved prices.

Drawn cards and actual card/court dice results appear in ordered popups, which remain readable after automatic turn changes. Lapas uses a history quiz with 50 short questions, shuffled choices, three chances and 10 seconds per question. One correct answer frees the player to roll in the same turn; three failures require Rp1.5 million bail and end the turn. The server preserves the deadline across reconnection and keeps the answer bank private. See [question sources](docs/HISTORY-QUIZ-SOURCES.md). Finished matches announce the surviving player in a victory popup; abandoned matches stay invalid without a winner. Phone play opens a readable enlarged board with contained panning, pawn follow, and quick dice controls. Card actions stay visible while reading longer effects.

Pengadilan explains its die ranges before rolling, then shows the actual die, free/jail verdict, financial consequence and route. The court verdict is acknowledged before opening a Lapas quiz. On phones, the result and acknowledgment fit the tested 360- and 390-pixel layouts. See [court and quiz rules](docs/JAIL-HISTORY-QUIZ.md).

On a laptop, the **− / +** controls above the board adjust its size from 80% to 120%. The default board is now about 20% larger, with all 40 tiles remaining equal 1:1 squares. Its width adapts to the screen so the player panel fits alongside it. Your preferred scale is saved in the browser for the next visit. The separate enlargement control opens the detailed panning view.

For a separate installation:

1. Create a Supabase project, apply the included migrations, and deploy the `accounts`, `game`, and `admin` Edge Functions.
2. Copy `.env.example` to `.env.local` and fill in the public Project URL and publishable key.
3. Run `npm ci` and `npm run dev` to open the login page at **http://localhost:5173**.
4. For Cloudflare Pages, set build command **`npm run build:web`**, output **`dist/client`**, and the three `VITE_*` environment variables from `.env.example`.
5. Set the allowed origins for `game`, `accounts`, and `admin` to every production frontend domain. Keep `game` and `admin` user-authenticated; `accounts` is public and performs server-side validation and persistent throttling. This project's defaults include both production domains above.

Follow the complete Indonesian [Supabase and hosting guide](docs/SUPABASE-DEPLOYMENT.md) for commands, Netlify alternative, and validation. Username signup/login, account-based seat restoration, private rooms, and multiplayer are included. Passwords and sessions stay managed by Supabase Auth; registration has no personal questions or password-reset flow.

## Local guest mode (optional)

Requires Node.js 22.12+ (Node.js 24 is also supported).

```sh
npm ci
npm run dev:local
```

Open **http://localhost:5173**. Choose **Main dengan 1 komputer** for solo play, or create a room and share its link or six-character code. The host can add or remove computers in the lobby, up to five total seats. Human players choose **Siap main**; computers are ready automatically. The host chooses the first player and starts the match.

Friends on the same network should open the **Network** URL printed by Vite, then join with the code. For testing several players on one computer, use separate browser profiles or isolated browser contexts. A second tab in the same browser resumes the existing seat and takes over its controls.

The default persistent store is `.data/rooms.json`. No cloud account or database setup is needed for local play. Refreshing restores the guest seat using its private saved credential. Guests who leave an active match resign. A host who leaves or logs out resigns, and room ownership transfers to a remaining human player so the match can continue to a winner. A disconnected host has 90 seconds to return before the same handoff applies. Rooms with no remaining humans are cleaned up. See [host continuation](docs/HOST-CONTINUATION.md).

## Legacy Node production (optional)

```sh
npm run build:local
npm start
```

Open http://localhost:3001. The Node server serves both the built website and Socket.IO connections. Environment variables can be placed in `.env` using `.env.example`. Leave `CLIENT_ORIGIN` empty for the normal same-origin deployment.

This section describes the optional legacy guest server. The Docker and Render examples run this local mode. The default Supabase deployment uses static hosting plus the Edge Function and does not require this Node server. See [server operations](docs/SERVER.md) for the legacy model.

With Docker and PostgreSQL:

```sh
docker compose up --build
```

Open http://localhost:3001. Compose keeps database data in a volume. On a hosted service, set `DATABASE_URL` to its PostgreSQL URL. Without it, mount persistent storage for `ROOM_STORE_FILE`. See [server operations](docs/SERVER.md) for the single-server deployment model, secrets, expiry, and recovery details.

## Included

- Private rooms, invite links, 2–5 human/computer seats, solo and mixed play, ready states, host-exit cancellation, and rematches after valid completed games.
- Forty board spaces and 25 unique cities selected from all 98 Indonesian municipalities each new match. Land prices follow the saved 2026 UMK/UMP reference, with sources in the city dialog; see [city wage data](docs/CITY-WAGES.md).
- **280 cards: 140 Takdir and 140 Musibah**, each with 98 adverse and 42 positive scenarios. All 240 previous cards remain. Forty additions cover KOPDES, MBG, Cek Kesehatan Gratis, Sekolah Rakyat, and Indonesian forest/land fires with dated official references.
- Skipped turns advance automatically on the server, including consecutive skips and Planet Bekasi returns. Old saved skip checkpoints resume once; unfinished choices and debts remain real decisions.
- Risk/reward choices, stored protections and dice powers, property seizure, STOP phase, tolls, Gajian/building, court, Lapas, Planet Bekasi, liquidation, bankruptcy, and survivor results.
- Private stored-card hands, server-controlled dice, action validation, state version checks, and duplicate-request protection.
- Persistent matches and pending decisions, authenticated guest-seat recovery, automatic turn completion after every effect/choice is resolved, responsive board controls, animated dice reveals and pawn routes, card search and sentiment filters, news-source links, rules, keyboard dialogs, mute, and reduced motion.

On phones, the fixed bottom controls provide movement, card and court dice without scrolling to the room panel; the Lapas quiz opens in a dedicated popup. Choices, Main Dukun, and a compact table/hand view are available from the same area. The board has readable current-location details, a fit/zoom control, and a focus button that pans inside the board viewport to follow the active pawn. Manual dice confirmation is retained for Main Dukun; ending a completed turn needs no extra button.

Computers follow legal actions using their own private view of the game. They buy and build while keeping a cash reserve, resolve choices and debts, and play automatically. In Supabase mode they advance while a human client is connected; they do not create Auth accounts, memberships, or private Realtime projections. A host's departure still cancels the match.

## Verify

Administration is available to server-assigned administrators. See [admin panel access, features, and deployment](docs/ADMIN-PANEL.md).

A verified administrator participating in a running match can open **Admin Abuse** from the table. The opt-in mode supports cash grants/debits, tax and card protection until the target next crosses Gajian, one-use movement/card/court dice overrides, jail release, skipped turns, and clearing unused protection/dice. Controls, effects, and history are private to eligible administrators; ordinary players receive the resulting gameplay state without Admin Abuse notifications or metadata. Administrators can show or hide their badge from the account dialog, with the preference saved to their account. The server rechecks the private role and current active seat independently of the badge. See [Admin Abuse rules and operation](docs/ADMIN-ABUSE.md).

```sh
npm test
npm run typecheck
npm run check:edge
npm run build
npm run test:e2e
npm run test:cloud-ui
```

The browser tests use installed Google Chrome. Legacy tests use real Socket.IO connections. Cloud tests simulate the external Auth API and exercise the actual cloud command service, RPC adapter, and migration on PGlite PostgreSQL. Unit/SQL tests verify username profiles, private RPC privileges, registration rate limits, rejection of removed reset actions, and revoked sessions. Hosted smoke tests exercise real registration/login, synchronized city snapshots and dice, and private multiplayer projections.

## Sources and adaptation

The recreation follows the nine-page `Analisis_Lengkap_WNI_Simulator_Hecticholic.pdf`, which omits the full board layout and many component values. This is an original web adaptation, **not an official Hecticholic Studio release**.

- [Recreation plan](docs/WNI-SIMULATOR-PLAN.md)
- [Rules, source gaps, and adaptation register](docs/RULES-ADAPTATION.md)
- [Card research and official source links](docs/CARD-RESEARCH.md)
- [280-card news edition, dated sources, and 70/30 classification](docs/CARD-NEWS-SOURCES.md)
- [Meaning and effect audit of the full card catalogue](docs/CARD-MEANING-REVIEW.md)
- [Original illustration and asset prompt](docs/ART-DIRECTION.md)
- [Implementation record](docs/IMPLEMENTATION-LOG.md)

Internet sources support the themes of new cards. Their stories, amounts, probabilities, and effects are fictional game design. Original physical-game names and reported mechanics are credited to Hecticholic Studio.
