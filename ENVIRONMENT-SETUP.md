# Environment and deployment setup

Never commit real secret values, browser-session tokens, connection strings, broker passwords or token-containing presets. Old chat keys were exposed: replace them directly with their providers. Do not use credentials from old attachments. Supabase managed credentials belong to the owner's team, not an AI account.

## Required active website configuration

Use **the same Supabase project's** URL/public/server keys. Vercel integration normally manages them automatically; inspect names/environments before changing. On a new host enter values privately in its environment controls, include the correct Preview/Production targets and rebuild VITE_ values. These are examples, not operational credentials:

```dotenv
SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
SUPABASE_PUBLISHABLE_KEY=YOUR_PROJECT_PUBLISHABLE_KEY
VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=YOUR_PROJECT_PUBLISHABLE_KEY
POSTGRES_URL=postgresql://USER:PASSWORD@YOUR_DATABASE_HOST:5432/postgres
SUPABASE_SECRET_KEY=YOUR_SERVER_ONLY_SUPABASE_SECRET
# Alternative legacy server client; some preserved routes use this exact name:
SUPABASE_SERVICE_ROLE_KEY=YOUR_SERVER_ONLY_SERVICE_ROLE_KEY
APP_URL=https://www.coynbooster.site
```

- `POSTGRES_URL` is active website DB preference; `DATABASE_URL` is its fallback and separate legacy Drizzle backend requirement. Supabase dashboard connection strings identify pooler/port; use the provider's value, not the example host.
- `SUPABASE_SECRET_KEY` or `SUPABASE_SERVICE_ROLE_KEY` powers current admin Auth operations. Neither may have a VITE_ prefix or be sent to clients. Preserved server client explicitly reads SERVICE_ROLE_KEY, so inspect callers before omitting it.
- `VITE_PUBLIC_APP_URL` is an alternative canonical-origin fallback. `APP_URL` should be the final HTTPS origin without a path/credentials.
- RLS and auth configuration are explained in DATABASE-MIGRATION.md. Browser public keys are not privileges to admin APIs.
- `BACKEND_API_URL=https://YOUR_AUTHENTICATED_BACKEND_HOST` only when a separate compatible backend actually exists. A dummy value does not implement missing execution. Current chart reports reach the website directly.
- Do not set `CB_PREVIEW_SHOWCASE=true` in production; it is an isolated UI sandbox, not the actual authenticated app. `VERCEL_ENV`, `NODE_ENV`, `DEV`, `BASE_URL` are platform/build values, not API secrets.

## Google/email configuration outside environment files

Google OAuth Client ID/Secret come from an owner-controlled Google Cloud client and are entered DIRECTLY in Supabase Google provider settings. Current callback `https://znsbbzdcitbbuwblnpci.supabase.co/auth/v1/callback`; for a new Supabase project copy ITS callback, not the old one. Website origin `https://www.coynbooster.site`; Supabase Site URL must match, with allowed `/home` and `/reset-password` destinations. Configure delivery/confirmation policy and test it. Don't weaken owner verification for a cosmetic simpler signup.

## Broker, worker and AI: optional/separate, not website-login keys

| Variables / inputs | Source / owning service / example |
|---|---|
| `EXNESS_API_KEY`, `EXNESS_PRIVATE_KEY`, `EXNESS_ACCOUNT_ID`, `EXNESS_GATEWAY_URL` | Eligible owner's Exness API key management and documented host discovery. Backend-only; examples YOUR_EXNESS_KEY / YOUR_ED25519_KEY / YOUR_ACCOUNT_ID / https://YOUR_PROVISIONED_HOST. Not broker login/password and not permission over any account. Preserve integration but verify eligibility/scope. |
| `BridgeToken`, `BridgeUrl`, `DefaultPair`, `SyncSeconds` | EA Inputs, not website env variables. Free private token issued by current website account; canonical URL above. Already reporting: do not rotate unnecessarily. No real .set in Git. |
| `MT5_VPS_BRIDGE_URL`, `MT5_VPS_BRIDGE_SECRET`, `MT5_WORKER_PORT`, `MT5_TERMINALS_JSON`, `MT5_SERVER_CATALOG_JSON` | Legacy Python/backend architecture only. Exact JSON schema in worker.py and backend source; no fabricated server catalog. Keep loopback private. Not needed by direct chart monitor. |
| `CB_PERSONAL_DEMO_ONLY`, `CB_PERSONAL_USER_ID`, `CB_BOT_WORKER_ENABLED` | Legacy personal backend controls. Clerk ID is not interchangeable with Supabase UUID. Do not enable worker until reconciled/execution reviewed. |
| `GEMINI_API_KEY` / Google aliases, `GEMINI_MODEL` | Owner's chosen Google AI provider. Legacy code default model gemini-2.0-flash is not a verified current trading model. |
| `OPENROUTER_API_KEY`, `OPENROUTER_MODEL`, `OPENAI_API_KEY` and other provider keys in inventory | Owner's selected model account; choose supported model/config after verifying availability/terms. No trade model is connected. Do not require every optional provider key. |
| `AI_KEYS_ENCRYPTION_SECRET` | Stable privately generated server secret for legacy encrypted provider-key storage. Preserve it if retaining encrypted records; never generate a replacement casually. |
| `METAAPI_TOKEN` | Separate MetaApi architecture only; not required for existing chart EA. No purchase needed for monitoring. |
| `CLERK_*`, `VITE_CLERK_*` | Old auth/backend, not active website login. Do not chase inaccessible Replit-managed accounts to fix Supabase. |
| `AI_INTEGRATIONS_OPENAI_BASE_URL`, `AI_INTEGRATIONS_OPENAI_API_KEY` | Old Replit-local endpoint. Localhost/dummy key does not work as production provider; do not reuse. |
| `DERIV_*`, `PAYSTACK_*`, `TELEGRAM_*`, currency/rate settings | Preserved optional legacy modules; not needed for Exness chart monitoring. Payments remain Coming soon. Read consumers before enabling. |
| `PORT`, `HOST`, `LOG_LEVEL`, `CRON_SECRET` | Runtime/logging/authorized scheduler controls, according to specific service; do not expose internal worker ports or cron secrets. |

All other statically discoverable names and their exact consumer paths are in **docs/ENVIRONMENT-INVENTORY.json**, generated from source. It includes aliases and optional/legacy/runtime settings, NOT a list that must all be filled. `scripts/repository-audit.py` refreshes it; dynamic settings in an external provider or non-env runtime.json must still be reviewed. This file contains no stored environment values. Historical provider keys are never "the AI's keys" to reuse.

## Deployment

Canonical workspace uses Node 24.x / pnpm 12.29.0. From root:

```sh
pnpm install --frozen-lockfile
pnpm run test:safety
pnpm run typecheck
pnpm run build
```

Authoritative Vercel project `cb-yfyn`: root artifacts/coyn-booster, TanStack Start, install pnpm install --frozen-lockfile, build pnpm run build; Nitro selects Vercel preset when VERCEL=1, otherwise Node server. The unused older `cb` project has different configuration; a READY static output there is not proof the actual app works. No project settings were changed during this repository cleanup.

Git builds previously failed with ERR_PNPM_IGNORED_BUILDS for @firebase/util/protobufjs. pnpm-workspace.yaml now explicitly declines their optional postinstall scripts while retaining approved native build policy. Clean frozen install and build must pass; do not globally allow all dependency scripts to hide a CI error. Model/framework skill-approval notices are not missing app keys.

Git merge may trigger production builds. Verify the complete-head build, homepage/auth/status and private routes; do not promote a showcase/error deployment or use an unrelated READY project as proof. Existing deployments do not pick up saved environment changes automatically. No private env file/data dump is part of Git backup; migrate those privately with the owner.

## Security-review follow-up

Legacy member scanner and payments now fail closed until atomic durable accounting/fulfillment is implemented; do not add provider/payment keys to bypass this. Provider keys may only go to built-in exact endpoints; custom host overrides are unavailable without a separately reviewed origin-bound credential design. Unused cb project's settings were corrected to artifacts/coyn-booster/TanStack/Node24 to fix its build check, but no auth/DB environment values were copied to it. cb-yfyn remains canonical. See docs/SECURITY-REVIEW-REPAIR.md.

## New demo verification and contextual AI (not yet configured/tested externally)

Website server: `MT5_VPS_BRIDGE_URL=https://YOUR_PRIVATE_HTTPS_WORKER_ORIGIN`, `MT5_VPS_BRIDGE_SECRET=YOUR_PRIVATE_WORKER_SECRET` (32+ chars, matching Windows). Read-only `/verify`, bound personal demo only; no broker password or token saved by API. Windows additionally needs `MT5_VERIFICATION_TERMINALS_JSON` mapping the SAME Supabase UUID to a separate verification terminal directory, disjoint from active MT5_TERMINALS_JSON monitoring paths. Wrong password must never log out/switch the working chart EA's terminal. Exact input/OS setup and current unconfigured status in docs/INTEGRATION-IMPLEMENTATION-STATUS.md.

New optional contextual API: `CB_TRADING_AI_PROVIDER=openai` or `gemini`, `CB_TRADING_AI_MODEL=YOUR_EXACT_SUPPORTED_MODEL_ID`, matching `OPENAI_API_KEY` or `GEMINI_API_KEY`. Optional `CB_TRADING_AI_FALLBACK_PROVIDER` and `CB_TRADING_AI_FALLBACK_MODEL` with corresponding provider key. No defaults silently choose/fund a model. Fixed HTTPS endpoints, no redirect/custom host, owner-only/durable request quota, context decisions never authorize orders. Current variable-name inspection found none of these trading model/worker settings. Keys must be entered privately by owner, not in chat/source. This is distinct from disabled legacy paid scanner.
