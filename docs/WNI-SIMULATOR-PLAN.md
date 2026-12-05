# WNI Simulator — Website Recreation Plan

Status: approved for implementation and built on 17 October 2026. This document retains the original design proposal; see README.md, RULES-ADAPTATION.md, and IMPLEMENTATION-LOG.md for the delivered behavior and verification. Public hosting has not been deployed.

## Goal and confirmed direction

Recreate the economic survival, Indonesian social satire, and shared-table tension described in `Analisis_Lengkap_WNI_Simulator_Hecticholic.pdf` as a playable browser game.

**Confirmed by the user:** friends join private online rooms from separate devices. The first playable build must support 3–5 human players online.

**Proposed defaults:** Bahasa Indonesia for game text; desktop and tablet as the primary board views; touch-friendly phone controls; original illustrated artwork; guest players who join with a room code or invite link. Account registration, bots, public matchmaking, player trading, and 3D tabletop rendering are outside the initial scope.

Success means friends can create a room, finish a match, refresh or reconnect without losing their seats, and understand why money or ownership changed.

## What the source supports

The local PDF is a nine-page analysis of a physical game and a recorded play session. It is useful evidence, but it does not contain the full rulebook or complete component scans.

| Area | Documented in the PDF | Missing or uncertain |
| --- | --- | --- |
| Board and property | 25 certificates reported; 21 cities named across five island groups; special locations described. Pages 2–4. | Four city names, full square count and order, special-square positions, and complete price/rent/building tables. |
| Decks | 40 Takdir and 23 Musibah cards reported. Fourteen named Takdir and eight named Musibah entries described. Pages 2, 5–7. | Remaining card identities or duplicate quantities; many die-result branches; complete STOP membership. |
| Movement and turns | Two movement dice; doubles cause a Takdir draw after the destination; toll relocation does not pay salary. Pages 3–4. | Jail exit details, doubles with three dice, duration of some global effects, and several relocation interactions. |
| Economy | Starting cash, salary, tax, fines, liquidation, and State ownership explained. Pages 3–5. | Full building limits and upgrade rules, debt sequencing, and final asset disposition on elimination. |
| Visuals | Green land certificates, green/red house upgrades, character pawns, and an off-board Planet Bekasi described. Pages 2–4. | Board artwork, card faces, pawn illustrations, and exact layout references. |

Two examples need deliberate resolution: Pontianak's subsidy cost is reported as Rp350,000 with a possible Rp350,000–390,000 reading; Awas Ada Boomers describes an odd result but only quotes a result of 5. These must not become accidental rules in code.

### Recommended reconstruction approach

Use a **rules-faithful web reconstruction**: preserve documented mechanics and amounts, create original visuals, and record every reconstructed rule or content addition in a versioned adaptation register.

A strict component-for-component reproduction would require a complete board image, rulebook, certificates, and card faces. A loose game inspired by the theme would permit more design freedom, but would preserve less of the requested game. The recommended approach supports a playable recreation while keeping its provenance clear.

Missing information does not prevent building the room system or engine. Before a property or card enters a playable ruleset, however, it must have complete effects. No blank cards, undefined dice outcomes, or silently invented official values should appear in a released match. Early development can use a clearly identified subset; the content milestone completes a coherent reconstruction.

## Gameplay to preserve

| Mechanic | Required behavior |
| --- | --- |
| Starting position | Each player starts with Rp10,000,000. Lobby chooses the first player using the game's privilege joke. |
| Gajian | Normal clockwise movement across or onto Start pays Rp1,000,000 and opens the building opportunity. Toll relocation and reverse movement do not pay it. |
| Property | Players can buy available land, collect rent, and build Rumah Subsidi or upgrade to Rumah OKB during the salary opportunity. |
| Annual tax | Pay Rp500,000 per certificate owned. |
| Toll roads | Pay Rp500,000 and relocate to another toll square. The destination toll must not recursively charge and teleport forever. |
| Pungli | Pay Rp1,000,000 unless the player owns Bandung. |
| Court | One die: 5–6 gives freedom and Rp1,000,000; 3–4 gives jail and a Rp1,500,000 fine; 1–2 gives jail and confiscation of half the player's cash. |
| Jail | Exit by the documented payment/doubles mechanism; while imprisoned, rent on the player's land is paid to the State. |
| Planet Bekasi | Temporarily remove the pawn, skip one turn, and return to its recorded location. |
| Doubles | Resolve the landing and its consequences, then draw Takdir; no additional movement turn. |
| STOP phase | Add late-game cards only after every eligible player completes the required two circuits. Track this separately from ordinary turn rounds. |
| State seizures | Confiscated properties pay rent to the State and cannot be bought again; some permanently become toll roads. |
| Debt | Allow liquidation at 50% of purchase value, then eliminate players who cannot settle their obligation. |
| End of match | Proposed operational rule: the last solvent player survives; the results retain the joke that the State is first and the survivor is second. |

The rules milestone must also fix building limits, sale order, jail's third failed attempt, three-die doubles, deck recycling, global-effect duration, payment rounding, and relocation triggers. Proposed answers remain visibly identified as reconstruction decisions in the rule reference.

### Turn and consequence flow

The engine processes a turn as an ordered sequence: start-of-turn restrictions → stored-card opportunity → server dice roll → permitted die modification → movement → any salary/building opportunity → destination effect → chained effects → doubles Takdir if no card has been drawn this turn → end turn. The owner approved this single-card adaptation on 21 October 2026; a landing card fulfills the doubles draw instead of adding a second card. See `RULES-ADAPTATION.md` for the current rules; the source-evidence table above records the original PDF behavior.

Payments can interrupt this sequence with a liquidation decision. Drawing a card must allow Doa Orang Tua at the appropriate time before its consequence die is rolled. Choosing a target for Sengketa or PSN is a player decision. All unresolved decisions belong to a particular player and survive reconnection.

## Online experience

1. **Create or join:** enter a nickname, choose a pawn, and create a private room or use an invite link/code.
2. **Lobby:** show 3–5 seats, connection and ready states, the selected ruleset, and starting-player choice. Lock new seats when the match starts.
3. **Shared board:** everyone sees the same positions, public balances, ownership, current turn, and recent events. Each player sees their own usable stored cards.
4. **Turn controls:** only the player responsible for the current decision receives enabled actions. Everyone else can inspect the board and read the event log.
5. **Reconnect:** restore the player's authenticated seat, the latest board, and any pending choice. A nickname or room code alone cannot claim an occupied seat.
6. **Results:** show elimination order, the survivor, the State's receipts, and a rematch action.

Proposed disconnect policy: keep the seat reserved and pause whenever the disconnected player must make a decision. Transfer lobby/room management to another connected player if the host leaves. Players can reconnect or the host can end the session as abandoned; a dropped connection does not automatically eliminate someone or award a victory. Persist abandoned rooms for a proposed 24-hour inactivity window.

The server acts as Negara and banker, including when the room creator disconnects. A guest can resume in the same browser using its saved private credential; cross-device account recovery is outside the first release.

## Visual direction

Aim for a lively Indonesian tabletop: warm paper, strong red accents, green land certificates, island-group colors, rupiah receipts, illustrated pawns, and a detached UFO-themed Planet Bekasi. Keep the comic tone in card text, payment explanations, and the end screen.

Use a readable 2D board. On desktop, place the board beside player information and a persistent action area. On phones, provide a pan/zoom board, a compact player strip, and a bottom action sheet; tapping a square opens readable details. Required decisions must stay accessible without tiny board text.

Animate dice, pawn steps, card reveals, money transfers, and the arrival of STOP cards. The server determines outcomes before animations display them. Reduced-motion and mute settings are available, ownership has symbols as well as color, and controls support touch and keyboard focus.

## Proposed technical architecture

Use React and TypeScript for the interface, Vite for the web build, a Node.js/TypeScript server with Socket.IO for live rooms, and PostgreSQL for saved matches. Pin compatible package versions when implementation begins. The board can use CSS and SVG without a separate game-rendering engine.

```mermaid
flowchart LR
    A[Player browsers] -->|Validated commands| B[Room server]
    B --> C[Pure game rules engine]
    C --> D[State, events, pending choices]
    D --> E[(Saved matches)]
    E -->|Commit succeeds| B
    B -->|Public view and own hand| A
```

The server owns randomness, deck order, money, ownership, turn order, and legal actions. Clients submit intentions such as roll, buy, play card, choose target, or sell an asset. They do not submit new balances or dice results.

Serialize commands per room. Each command has a unique request ID and expected state version. Persist the resulting state, event record, and processed request together before acknowledging or broadcasting. A retried command returns its previous result instead of charging twice. Stale or out-of-turn actions receive an explanation and a fresh state view. Keep dice generation injectable for tests and server-controlled in live games.

Socket.IO rooms provide server-side audience grouping. Its documentation also states that default delivery is at most once and that connection recovery can fail. Therefore reconnect support needs explicit saved-state synchronization and duplicate-command handling; transport reconnection alone is insufficient. See [rooms](https://socket.io/docs/v4/rooms/), [delivery guarantees](https://socket.io/docs/v4/delivery-guarantees/), and [connection recovery](https://socket.io/docs/v4/connection-state-recovery/).

Persist the ruleset/content version, player seats, board ownership, deck/discard/held cards, turn phase, pending effects and choices, outstanding debt, State ledger, and request history. Send players only the public view plus their own private information. Validate command payloads and room membership on the server.

Start with one persistent game-server instance and a database. Serve the built web app from that server under the same origin to simplify guest sessions and deployment. Public hosting requires a service supporting persistent connections and a durable database; choose the provider during delivery preparation.

### Responsibility boundaries

| Location | Responsibility |
| --- | --- |
| `packages/game/` | UI-independent state, movement, economy, turns, card effects, legal actions, player views. |
| `packages/content/` | Ordered board, complete property tables, card definitions, provenance, adaptation register, ruleset versions. |
| `packages/protocol/` | Shared command/event shapes and runtime validation. |
| `apps/server/` | Rooms, guest seats, server randomness, command ordering, persistence, reconnect, broadcasts. |
| `apps/web/` | Lobby, responsive board, private hand, action controls, event log, animation, results. |
| `tests/` | Rule scenarios, room integration, persistence/recovery, and multi-browser gameplay. |

## Build milestones

| Stage | Deliverable | Acceptance evidence |
| --- | --- | --- |
| 1. Rules and content specification | Source inventory, board map, property tables, complete enabled card outcomes, and explicit decisions for missing rules. | Every enabled square/card has a defined effect; documented amounts remain traceable to PDF pages; reconstructed content is identified. |
| 2. First online playable loop | Private lobby, 3–5 guest seats, authoritative rolls, movement, buying, rent, turns, and a simple functional board. | Three independent browser sessions join by code and agree on each turn and balance; a sixth seat and an out-of-turn action are rejected. |
| 3. Complete survival mechanics | Gajian/building, court/jail, Bekasi, tolls, stored cards, STOP phase, seizure, liquidation, and elimination. | Scenario tests prove the listed mechanics and at least one complete online match reaches the survivor screen. |
| 4. Durable matches and recovery | Transactional saves, guest resume credentials, command deduplication, version checks, disconnect handling, server restart recovery. | Refresh during a target choice, reconnect after missing events, retry a payment, and restart the server without duplicating effects or losing the pending turn. |
| 5. Finished presentation and content | Original board art, pawns, certificates, complete reconstructed decks, animation, sound controls, tutorial, and mobile layout. | All cards are playable, labels are readable, the adaptation reference is available, and a phone can complete every action. |
| 6. Delivery and multiplayer verification | Production build, setup/deployment instructions, environment template, and a hosting configuration for the chosen provider. | Three- and five-player sessions, cross-room isolation, reconnect/restart cases, desktop and mobile checks, and production build checks pass. |

The first concrete development target is Stage 2 after the rules specification is reviewed: three friends in one private room completing several synchronized turns on a functional board. Later stages add the remaining game rules and presentation without replacing the room architecture.

## Verification priorities

- Doubles trigger one required Takdir after the landing resolves and never grant an extra movement turn.
- Toll travel and backward movement do not accidentally pay salary; relocation chains terminate.
- STOP cards remain excluded until the agreed eligibility condition is met for all relevant players.
- Jail rent goes to the State; liquidation settles the right creditor and cannot continue after elimination.
- Held-card windows and target choices resume correctly after refresh without revealing another player's hand.
- Duplicate requests, two tabs for one seat, and delayed actions cannot roll twice, buy twice, or charge twice.
- A disconnected player cannot be impersonated with a nickname, and one room cannot read or mutate another.
- A database write failure does not produce a broadcast for an uncommitted move.
- Three- and five-player matches finish without stuck decisions, including State-owned properties and permanent toll conversions.

## Planning outcome

This proposal establishes an online-first recreation with original presentation and explicit reconstruction of source gaps. Before implementation, review the intended visual direction, milestone scope, and treatment of missing rules. Full visual or component fidelity remains dependent on additional original references; the proposed adaptation can proceed with recorded design choices.
