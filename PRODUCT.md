# WNI Simulator

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

React/TypeScript frontend on static hosting, with Supabase Auth, a server-authoritative Edge Function, Postgres persistence, and private Realtime projections. An explicit local Node/Socket.IO guest mode remains available for development.

## Users and purpose

Groups of 3–5 friends join private rooms on separate devices to play a satirical Indonesian economic survival board game. They need to create a room quickly, understand whose turn it is, make property and card decisions, and reconnect to an ongoing match.

## Capabilities and constraints

Username/password login and registration with no recovery questions, account-based private seats, invite codes, a shared board, private stored cards, server dice and economy, saved decisions, elimination, and rematches. The connected Supabase project serves the production site at aurvy.ai.id. Game text is Indonesian. The local PDF documents the core game but lacks complete component data; reconstructed content is recorded separately. The user requested additional cards informed by real internet sources.

## Brand commitments

The approved plan specifies a colorful Indonesian tabletop, warm paper, green land certificates, red accents, illustrated pawns, and detached Planet Bekasi. Preserve the social satire and the State-always-wins joke. New card events and amounts are fictional game design rather than factual allegations.

## Evidence

docs/WNI-SIMULATOR-PLAN.md, the local nine-page source PDF, and docs/CARD-RESEARCH.md with official Indonesian source links.

## Product principles

- A working turn is more important than decorative controls.
- Every charge and ownership change has an understandable explanation.
- Player decisions survive reconnects and animation never changes an outcome.
- The satire includes community help and everyday wins as well as bureaucracy and hardship.

## Accessibility

Touch and keyboard controls, readable inspection panels, focus-managed dialogs, reduced motion, mute, and ownership indicators beyond color.
