# Team-owned website authentication migration

## Resource

Supabase Free resource `coyn-booster` provisioned under the session Vercel team and connected to `cb-yfyn` for Preview and Production. Public variables use the VITE_ prefix. No Clerk, Exness, MetaApi or Deriv keys were deleted, overwritten, copied from chat, or repurposed. Existing Replit data/accounts were NOT migrated; a new account is required unless a separate verified migration is later performed.

## Active website flow

- Removed Clerk middleware/provider from active website routes. The old Clerk provider source/package is retained but not used for member authentication.
- Supabase password registration/sign-in, verified server-side bearer identity, browser session refresh, logout, display-name update, and existing email recovery flows.
- Browser public keys are built using integration-managed environment variables without printing them. Server keys and database connection strings remain server-only.
- New website APIs run as Vercel Functions, independently of the Windows MT5 backend. `/api/cb/client/state` returns a truthful disconnected workspace for a verified website account. Broker/trading endpoints return 503; old tokens cannot activate them.
- Support tickets use a new `public.cb_site_support` table only. Table creation occurs lazily when an authenticated ticket request first uses storage. RLS is enabled and anonymous/authenticated direct table grants are revoked; the server connects with its managed database role, verifies Supabase user identity, scopes every query to that UUID and serializes a five-ticket/hour limit. No legacy tables are modified.
- `GET /api/cb/site/status` checks database reachability and configuration without returning credentials or account records.
- The public landing page no longer claims the unfinished engine already automates trades.

## Still not implied

This does not migrate legacy Clerk IDs, scanner billing tables, administrator roles, trading sessions, certificate ledgers or subscriptions into the new resource. Legacy integrations/source are preserved. Some legacy pages will require schema/identity migration before use. New website authentication must not be presented as a functioning MT5 bridge.

Email confirmation/recovery delivery, provider redirect allowlists and actual signup acceptance require provider/browser verification. No arbitrary OAuth providers are enabled. The app uses the page origin for confirmation/recovery destinations; the actual production origin must be allowed by Supabase. A failed or unavailable email must not be reported as confirmed delivery.

Real-money trading remains disabled. Windows setup is outside this website-only iteration.

## Rollout

Build actual-app Preview with the new public variables, without CB_PREVIEW_SHOWCASE. Verify homepage, sign-in/sign-up pages, protected-route redirect, provider request errors and `/api/cb/site/status`. Do not promote the old showcase or prebuilt bundle lacking the new public variables. New production deployments inherit integration-managed server variables automatically. Existing deployments do not acquire new values retroactively.

Local tests cover anonymous API rejection and the previous safety suite. Passing build/typechecks is not proof of email delivery, completed registration or data persistence; record actual deployed checks separately.
