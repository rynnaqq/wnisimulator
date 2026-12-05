# Legacy local multiplayer server

The default cloud deployment now uses [Supabase and static hosting](SUPABASE-DEPLOYMENT.md). This document covers the optional `socket` guest mode only.

The Node server owns rooms, random outcomes, game commands, and private player views. Browsers receive a resume credential when they create or join a room. Store that credential in the browser only; a room code and nickname cannot reclaim a seat. The server stores only its SHA-256 hash.

## Local development

Copy `.env.example` to `.env` if you need overrides, then run `npm run dev:local`. The Node 22 server loads that file at startup. Build this mode with `npm run build:local`. Without `DATABASE_URL`, rooms are saved by atomically replacing `.data/rooms.json`. This mode is convenient for one server process and a persistent local or container volume. It is not safe for multiple replicas sharing a file.

Set `DATABASE_URL` to use PostgreSQL. `compose.yaml` starts the app and a healthy PostgreSQL 17 service:

```sh
docker compose up --build
```

The health endpoint is `GET /api/health`. In production the same server serves `dist/client`, including SPA fallback, and Socket.IO. Leave `CLIENT_ORIGIN` empty for the normal same-origin production build and the Vite development proxy. Set it only when deliberately hosting the browser at a separate origin. Keep one application replica unless room command coordination is added; PostgreSQL durability does not by itself serialize commands across multiple Node processes.

Rooms expire when loaded after 24 hours without committed activity. A disconnected guest keeps the seat and the match waits when their decision is required. The host has a 90-second reconnect grace period; ownership never transfers. Host exit, explicit closure, or grace expiry deletes the durable room, revokes all seat bindings, and broadcasts `room:closed`, invalidating the match without a winner. Deletion must succeed before any seat or notification changes. The latest tab that successfully resumes a seat takes control and the older socket is disconnected. Guest departure resigns that player and removes the room seat, so its old credential cannot return. After a valid finished match, the host's rematch action reopens the same code as a lobby, keeps connected seats, clears readiness, and allows new friends to join before the next start.

Lobby changes and game commands are saved before acknowledgement or broadcast. Request IDs are recorded with the resulting version, so retrying the same request does not apply it twice; reusing an ID with another body is rejected. If persistence fails, clients keep the previous committed view.

## Deployment

Build with `npm run build` and start with `npm start`. Mount `/data` when using the file adapter, or supply a durable PostgreSQL URL. `render.yaml` is an optional Render blueprint and does not deploy anything by itself. Configure TLS at the hosting proxy and keep WebSocket support enabled.

Operational limits: there are no accounts, cross-device credential recovery, public matchmaking, or multi-replica room coordination. Resume credentials grant control of a seat and should be handled like passwords. Room records contain the full private game state and must never be returned directly to clients.
