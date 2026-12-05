# Admin panel

The Supabase build has a server-authorized admin panel under **Admin** in the main navigation. The existing **Aurvy** account has this role in the hosted project. Sign in with the account's existing credentials; reload the page if an already-open session has not refreshed its role yet.

The panel provides:

- User and active-room totals, search, pagination, and refresh.
- Suspension and reactivation of ordinary accounts. A suspended account cannot play or read room projections. The panel cannot suspend its own administrator or another administrator.
- Room closure with a revision check. All seats are released; the match becomes invalid without a winner.
- Editorial updates to the 220 built-in cards: title, story, label, icon, and source note. Restore returns the card to its built-in copy. Effects, deck membership, and the 70/30 balance remain in the rules.

Published card copy is saved into a match when it starts. Existing matches retain their own copy, including in card notifications, decisions, saved cards, and the library. A rematch uses the newest published copy.

## Authorization

`wni_private.account_access` holds the authoritative role by Auth user ID. Browsers cannot read or write this table. The `admin` Edge Function requires a verified JWT, a live managed session, and a current database admin role for dashboard and mutation requests. Database RPCs repeat the session and role checks; user-editable metadata does not grant access. Account and room badges use server-provided role data.

The panel never returns passwords, email addresses, hidden hands, or private room state. Successful management actions have an audit entry containing actor, action, target, and time. It cannot change passwords, delete accounts, or grant admin privileges.

## Deployment

Apply `20261019162450_admin_panel.sql` after the existing account and multiplayer migrations, then deploy `admin` and `game` with JWT verification enabled. Both functions use the pinned import map at `supabase/functions/game/deno.json`. The public `accounts` function accepts username/password registration; account recovery has been removed.

To provision an administrator in a separate project, select the intended managed account by canonical username and verify its Auth user ID before inserting an `admin` role into `wni_private.account_access` through a trusted database administrator. No password belongs in this migration, the frontend bundle, or a deployment environment variable.

The production frontend remains a standalone Cloudflare Pages build. See the current deployment note in [CLOUDFLARE-INTEGRATION.md](CLOUDFLARE-INTEGRATION.md) before publishing; the local gateway configuration is separate.

## Checks

`tests/admin` covers RPC privileges, live sessions and role revocation, projection isolation after suspension or session revocation, safe dashboard fields, protected accounts, atomic room closure, and card revision conflicts. `tests/engine/card-copies.test.ts` verifies match snapshots and preservation of effects. `tests/cloud-ui/admin.spec.ts` exercises admin navigation, editorial publication and restore, confirmations, mobile layout, revoked access, board dimensions, and pawn alignment.
