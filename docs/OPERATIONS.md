# Coyn Booster deployment and operations

## Release status

This branch is **not a production-ready automated MT5 trading platform**. It now has safer connection/monitoring, demo trading safeguards, and certificate functionality. MT5 strategy order execution remains deliberately unavailable, not simulated as a successful broker order. No live-money authorization has been given.

Work only on `replit-backup/2026-12-21-coyn-booster-latest`. Do not deploy `main` by mistake.

## Architecture

1. **Vercel**: `artifacts/coyn-booster`, TanStack Start, React and Nitro's Vercel preset. Node 24, pnpm 12.29.0. Root Directory must be this app directory with workspace packages available. `vercel.json` is in that directory. Nitro generates `.vercel/output`; do not override its generated routing with an SPA fallback.
2. **Persistent Node backend**: `artifacts/api-server`, Express, Clerk, PostgreSQL. Build from the repository root: `pnpm install --frozen-lockfile`, `pnpm --filter @workspace/api-server run build`. Start with `pnpm --filter @workspace/api-server run start` and `PORT` set. It is a separate service, not a Windows terminal and not a background loop in a Vercel function.
**Secret placement:** Exness/MT5/database backend variables belong on the persistent backend host. Adding them only to Vercel does not configure a separate backend service. Vercel holds the frontend/SSR variables listed below.

3. **Windows VPS monitor**: `workers/mt5-monitor/worker.py`, Python and MetaTrader5. Each member must have a separately installed portable terminal directory and process. The worker only reports account/position/history information; it has no order endpoint. The existing downloadable MQL5 EA is a separate legacy path. Do not run both integrations for one account.
4. **Databases**: Drizzle/PostgreSQL owns current CB bridge/session records; existing migrated scanner, billing and admin routes use Supabase. The application still has both Clerk and legacy Supabase authentication. Their user IDs are NOT interchangeable. End-to-end billing/admin identity unification remains required before release.

Frontend `/api/cb/*` and `/api/__clerk/*` requests are relayed only to `BACKEND_API_URL`, preserving same-origin cookies. There is no browser-configurable worker secret or direct browser-to-VPS connection. Configure the backend's Clerk application to match the frontend's Clerk application. Configure the application's real HTTPS origin on both services.

## Required setup (not performed automatically)

- Confirm ownership/access for `eazyxpro/cb` in the Vercel GitHub App. Public clone access alone does not grant write/publication access in Vercel Agent.
- Supply the actual production domain. No domain was provided or registered during this upgrade.
- Provision the persistent backend and PostgreSQL. Use a direct/session-capable database connection, not a transaction-mode PgBouncer endpoint: state/connection serialization currently uses PostgreSQL **session advisory locks**.
- Back up the database. On an existing CB database, review/apply `lib/db/migrations/20261221_certificates.sql`. It adds certificate consent records and changes defaults only; it does not delete existing trade records. This incremental migration assumes `cb_mt5_bridges` already exists. On a new database, create the full Drizzle schema with the project's migration process first. `pnpm --filter @workspace/db run push` is for development, not an unreviewed production migration.
- The publication table has RLS enabled with no client policies. Use a dedicated authorized backend database role; never give frontend/anonymous database roles access. Validate grants in staging.
- Add secrets yourself in the hosting providers' secret/environment settings. Do not put values in chat, repository files, client code, or worker logs.
- Configure a Vercel Preview using this branch and non-production credentials before release. A successful build is not broker connectivity or a successful sign-in.

## Environment inventory

Names only are listed below. No credential values are included. Variables beginning `VITE_` are public build-time values: NEVER place a server secret in one.

| Variable | Host | Purpose / requirement |
| --- | --- | --- |
| `APP_URL` | Vercel, backend, worker | Exact canonical public HTTPS origin, without a path. Required for production callbacks and cookie mutation origin checks. Must agree across hosts. |
| `BACKEND_API_URL` | Vercel; local dev optional | Fixed HTTPS backend origin, no credentials/path/query. Locally defaults to `http://localhost:5000` in Vite. |
| `CLERK_SECRET_KEY` | Vercel SSR, backend | Clerk server authentication; backend also uses it to derive member credential encryption keys. Preserve it or reconnect stored accounts after rotation; dedicated versioned vault-key migration is still recommended. |
| `CLERK_PUBLISHABLE_KEY` | backend | Clerk application public key for Express. |
| `VITE_CLERK_PUBLISHABLE_KEY` | Vercel build | Matching Clerk public key for the browser. |
| `VITE_CLERK_PROXY_URL` | Vercel build, if using Clerk proxy | Public app's `/api/__clerk` proxy URL, only after configuring the Clerk proxy/custom domain correctly. |
| `DATABASE_URL` | backend | PostgreSQL server connection for Drizzle; use TLS as required by the database provider and sufficient pool capacity. Do not disable certificate verification. |
| `PORT` | backend | Service listener port. Vercel manages its own port. |
| `NODE_ENV` | backend / local SSR | `production` in production. |
| `LOG_LEVEL` | backend optional | Log verbosity; never enable credential/body logging. |
| `METAAPI_TOKEN` | backend, if choosing MetaApi | Server-only cloud execution service token. A fresh provision validates each connection. Old encrypted connections lacking a full bound login must reconnect. Do not configure both execution providers expecting automatic failover. |
| `MT5_VPS_BRIDGE_URL` | backend, if choosing VPS | Trusted HTTPS worker origin behind your reverse proxy. No redirects. |
| `MT5_VPS_BRIDGE_SECRET` | backend, worker | Same strong shared service secret, at least 32 characters on worker. This is NOT a member credential. Rotate on both hosts. |
| `MT5_TERMINALS_JSON` | worker only | JSON mapping Clerk member IDs to unique absolute terminal executable paths. No passwords. See worker README. |
| `MT5_WORKER_PORT` | worker optional | Loopback HTTP listener, default 8090. Restrict the Windows firewall. |
| `MT5_SERVER_CATALOG_JSON` | backend optional | Array of operator-verified `{broker, env, name, source, verifiedAt}`. Broker: exness/deriv/weltrade; env: demo/real; source must be an HTTPS broker-owned URL, verifiedAt an ISO UTC timestamp within 90 days. Empty by default. Never invent server lists. Exact custom server entry remains available and must authenticate with the broker. |
| `EXNESS_API_KEY`, `EXNESS_PRIVATE_KEY`, `EXNESS_ACCOUNT_ID` | backend optional | Existing Exness Public Trader API identifier, Ed25519 signing private key, allowed account ID. Accessible only to verified admins; not a shared member account. |
| `EXNESS_GATEWAY_URL` | backend for env-based Exness | Account-specific HTTPS Gateway shown in Exness Key Management. Do not substitute a guessed universal MT5 host. |
| `DERIV_OWNER_USER_ID` | backend optional | The single Clerk member assigned to the workspace-level Deriv tokens. Other members cannot use that account. Per-member Deriv token storage remains unimplemented. |
| `DERIV_APP_ID`, `DERIV_DEMO_API_TOKEN` | persistent backend optional | Existing Deriv demo engine. Do not use real funds. |
| `DERIV_REAL_API_TOKEN` | backend, legacy read-only configuration | Not needed for demo validation. Real order entry remains locked even if configured. Prefer leaving unset. |
| `CB_BOT_WORKER_ENABLED` | persistent backend only | Optional `true` enables the existing demo Deriv loop in production. Leave unset/false until demo staging tests pass. Never enable in Vercel SSR/functions. |
| `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | Vercel server | Existing migrated Supabase routes. Service-role key is server-only. Not the Drizzle bridge DB connection. |
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` | Vercel build | Public Supabase endpoint/client key for legacy functionality. Enforce Supabase RLS; do not expose the service-role key. |
| `PAYSTACK_SECRET_KEY` or `PAYSTACK_SECRET_KEY_TEST` | Vercel server optional | Existing billing integration. Use test credentials in previews; do not mix test and live transaction activation. |
| `PAYSTACK_WEBHOOK_SECRET` | Vercel server, legacy optional | Existing override; Paystack ordinarily signs with its secret key. Leave unset unless a verified provider setup specifically needs it. |
| `PAYSTACK_CURRENCY`, `USD_TO_ZAR_RATE` | Vercel server optional | Existing payment currency/conversion configuration. Billing totals must be validated in sandbox before activation. |
| `VITE_PUBLIC_APP_URL` | Vercel public build/server optional | Legacy canonical public-origin fallback; set consistently with APP_URL, never to an old development deployment. APP_URL takes precedence for payment callbacks. |
| `CRON_SECRET` | Vercel server optional | Existing protected scheduled retention endpoint. |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_ADMIN_GROUP_CHAT_ID`, `TELEGRAM_CHANNEL_CHAT_ID` | Vercel server optional | Existing Telegram notifications and admin/channel destinations. Token is secret. |
| `AI_INTEGRATIONS_OPENAI_BASE_URL`, `AI_INTEGRATIONS_OPENAI_API_KEY` | backend optional | Existing account-summary service. Separate from execution: AI text cannot place orders. |
| `AI_KEYS_ENCRYPTION_SECRET` | Vercel server optional | Stable secret for stored AI-provider keys. Preserve across deployments. |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | Vercel server optional | Existing image/chart scanner provider and model. No return or accuracy guarantees. |
| `OPENROUTER_API_KEY`, `OPENROUTER_MODEL` | Vercel server optional | Existing OpenRouter provider. |
| `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_REGION` / `AWS_DEFAULT_REGION`, `AWS_BEDROCK_MODEL` / `BEDROCK_MODEL` | Vercel server optional | Existing Bedrock provider credentials, region and model. |
| `VITE_FIREBASE_API_KEY` / `VITE_FIREBASE_WEB_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`, `VITE_FIREBASE_VAPID_KEY` / `VITE_FIREBASE_WEB_PUSH_VAPID_KEY` / `VITE_VAPID_KEY` | Vercel build optional | Existing browser push configuration; public values only. Restrict Firebase rules and allowed domains. |
| `BASE_PATH`, `BASE_URL` | local build/runtime context | Existing framework mount/base path; normal production mount is `/`. BASE_URL is supplied by Vite. |

Optional existing AI-provider aliases (server only, only configure providers you actually use): `GOOGLE_AI_API_KEY`, `GOOGLE_GENERATIVE_AI_API_KEY`, `VERTEX_API_KEY`, `GOOGLE_VERTEX_API_KEY`, `ANTHROPIC_API_KEY`, `CLAUDE_API_KEY`, `OPENAI_API_KEY`, `DEEPSEEK_API_KEY`, `XAI_API_KEY`, `GROK_API_KEY`, `REPLICATE_API_TOKEN`, `REPLICATE_API_KEY`, `TOGETHER_API_KEY`, `EDENAI_API_KEY`, `EDEN_AI_API_KEY`, `POE_API_KEY`, `PERPLEXITY_API_KEY`, `MISTRAL_API_KEY`, `GROQ_API_KEY`, `AZURE_OPENAI_API_KEY`, `QWEN_API_KEY`, `DASHSCOPE_API_KEY`, `LLAMA_API_KEY`, `OPENAI_COMPATIBLE_API_KEY`. Existing provider-specific base URL/model choices are in `src/lib/ai-providers.server.ts`; verify each provider rather than entering arbitrary URLs.

## Actual callback paths (substitute the confirmed origin only after ownership is verified)

`APP_ORIGIN` below is documentation notation, NOT a domain or environment value to register literally. No provider registration was changed.

| Integration | Actual application path / setup |
| --- | --- |
| Clerk registration/sign-in | `/sign-in`, `/sign-up`; authenticated landing `/home`. Clerk owns its OAuth handshake/redirect configuration. Copy the provider redirect URL generated by the actual Clerk application; these UI routes are NOT invented OAuth callbacks. Confirm application domain, authorized origins and proxy settings in that same Clerk instance. |
| Legacy Supabase password recovery | `APP_ORIGIN/reset-password`; include that exact confirmed URL in the Supabase redirect allowlist if retaining this legacy feature. Do not confuse Supabase users with Clerk users. |
| Paystack browser callback | `APP_ORIGIN/api/paystack-callback`; existing server verifies the reference. |
| Paystack server webhook | `APP_ORIGIN/api/paystack-webhook`; keep provider signature verification active and validate activation idempotency in sandbox. |
| MT5 monitor heartbeat | `APP_ORIGIN/api/cb/bridge/heartbeat`, POST with per-member `X-CB-Bridge-Token`. This is not OAuth and is not registered with a broker. No browser/session cookie required. |
| App -> Windows worker | `MT5_VPS_BRIDGE_URL/connect` and `/disconnect`, authenticated with `X-CB-Worker-Secret`. Reverse proxy must preserve the request and reject public unauthenticated access. |
| Exness Public Trader API | No OAuth callback is implemented or needed by the existing signed API-key flow. Discover the account Access Point via signed `GET /v1/trading/access-point?account_id=...` on the Gateway, then use that account's Access Point. Do not register a fictional Exness callback. |
| Deriv engine | Uses API tokens and server-side OTP/WebSocket connection, not a new OAuth callback in this branch. |
| Telegram | Existing server sends outbound bot notifications. Do not register a webhook unless a verified inbound handler is implemented. |

Official contracts consulted: [Exness authentication/discovery](https://www.exness-api.com/reference/trading/exness-trader-api), [MetaTrader initialize](https://www.mql5.com/en/docs/python_metatrader5/mt5initialize_py), [MetaTrader account info](https://www.mql5.com/en/docs/python_metatrader5/mt5accountinfo_py), [TanStack Start/Nitro on Vercel](https://vercel.com/docs/frameworks/full-stack/tanstack-start).

## Trading safety and release gates

- Real Deriv starts and the low-level order function are blocked. Exness connection tests are read-only. MT5 monitor and heartbeat return no executable commands; bridge bot starts/test-order queueing are rejected until a validated execution service exists.
- Deriv reads do not enter orders. Only an explicitly enabled persistent worker may enter demo orders. Per-member state refreshes use advisory locks across backend instances. A durable `DERIV_IN_FLIGHT:` marker is written before submitting an order. An uncertain outcome stops the bot and blocks restart. A human must reconcile the exact broker transaction before any marker is cleared; do not blindly retry or clear it.
- These are safeguards, NOT an exactly-once execution proof. PostgreSQL/broker failure injection, process-kill/restart and overlapping request testing remain necessary.
- MT5's existing strategy executor is a placeholder. A production execution service still needs a persistent command ledger with unique order IDs, actual broker symbol/lot/stops constraints, pre-trade risk budgets, broker-side SL/TP, per-member ownership checks, explicit demo/live permissions, acknowledgment reconciliation and kill switch.
- Test the agreed deterministic MT5 strategy on recorded candles and a demo terminal before exposing Start. No strategy was substituted or enabled on real accounts. HFT capability/latency is untested; no HFT claim is made.
- Certificate export fetches a member-owned completed session from the backend and recomputes totals from settled ledger entries. Client-cached or legacy incomplete sessions, including those without the original session currency, cannot be certified. This is an application record check, not independent proof/audit of broker performance. The PDF is a genuine downloadable PDF with the same certificate image as PNG.
- Sharing requires an explicit member confirmation and server consent record. Withdrawal deletes the publication. No member's login number/email/user ID is published. No public records were invented or seeded. The public list is capped at the most recent 200 consent records.
- Worker history shows up to 200 closing deals from 30 days. Closing-deal fees are included; entry-side costs or partial-close lifetime performance require separate reconciliation. Do not label that window as today's P&L or full strategy performance.

## Local checks

```
pnpm install --frozen-lockfile
pnpm run test:safety
python -m unittest discover -s workers/mt5-monitor -v
pnpm run typecheck
pnpm run build
pnpm run test:built-routing
# Verify Vercel adapter output locally (not an actual deployment):
VERCEL=1 pnpm run build:production
```

Real sign-in, database permissions/migration, VPS process isolation, broker logins, broker executions, callback registration and mobile/visual preview acceptance require the configured staging environment. Do not mark them passed based on unit tests or build output alone.

## Interactive website preview (Exness-only follow-up)

The `/preview` route is available only when both `VERCEL_ENV=preview` and `CB_PREVIEW_SHOWCASE=true` are set on the deployment. It uses the real React Exness onboarding and MT5 dashboard components without Clerk credentials. The server redirects `/` to `/preview` and rejects all other application/API paths with 503 in this mode, before normal request processing. Public compiled assets remain served by Nitro. Normal deployments keep Clerk middleware; `/preview` returns 404 outside the isolated mode. This is not a login bypass for member routes and does not enable trading.

The preview allows tab navigation, account-type selection, server search/custom input and a disconnected dashboard. Form submission does not send credentials, and all backend actions are blocked server-side. Exness is now the only broker choice accepted by the current member onboarding API. No sample balances or trade records are created.

Run `node tests/interactive-preview.mjs` after a Node-preset build to verify credential-free SSR and server-side endpoint isolation. The original authentication/DB/broker release gates above still apply. Configure the non-secret preview flag per preview deployment, not on production.
