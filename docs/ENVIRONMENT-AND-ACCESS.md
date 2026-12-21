# Environment names and who owns access

Names only: no secret values belong here. This is a source-based map, not a claim every legacy integration is active. The new website's Supabase resource belongs to the owner's Vercel team. There are no agent-owned private credentials to lend the next developer.

## Active website

These integration-managed values already exist in the connected deployment; inspect NAMES/ENVIRONMENTS first instead of asking the beginner to recreate them. When changing hosts, the owner enters them privately in the NEW host's environment controls. Preview and Production are separate targets; rebuilds are needed for VITE_ public build-time values.

| Exact variable name | Value source | Exposure/purpose |
|---|---|---|
| SUPABASE_URL | Existing Supabase project URL | Server auth/project origin |
| SUPABASE_PUBLISHABLE_KEY | Same project's publishable key | Public capability; user session still checked |
| VITE_SUPABASE_URL | Same project URL | Browser build-time public value |
| VITE_SUPABASE_PUBLISHABLE_KEY | Same publishable key | Browser public value, never a secret/service-role key |
| POSTGRES_URL | Existing Supabase Postgres connection string managed by integration | SECRET, server-only; active API prefers this |
| DATABASE_URL | Alternative connection string, only if needed by chosen backend | SECRET; fallback for website DB, also used by separate backend |
| SUPABASE_SECRET_KEY | Existing project's server secret | SECRET; active owner operations prefer it |
| SUPABASE_SERVICE_ROLE_KEY | Existing legacy server role key | SECRET; alternative for active admin handler, also needed by preserved server client paths using this exact name |
| APP_URL | https://www.coynbooster.site for current production | Canonical app origin; verify callbacks when moving |
| BACKEND_API_URL | URL of a separately deployed authenticated backend, only when ready | Not a dummy localhost or website URL; doesn't create a backend by being set |

CA trust is public certificate material in supabase-ca.server.ts. Never 'fix' DB TLS by disabling verification. Never put POSTGRES_URL or service/secret key under VITE_. Provider public URL/key are not enough to migrate database contents or export users.

## Google and email login

Google OAuth Client ID and Client Secret belong in Supabase's Google provider configuration, not in a public VITE_ variable or source file. Obtain through the owner's authorized Google Cloud project, not Replit/agent accounts. Exact current callback:

`https://znsbbzdcitbbuwblnpci.supabase.co/auth/v1/callback`

Current production website origin is `https://www.coynbooster.site`. Supabase Site URL and allowed `/home` and `/reset-password` destinations must match the real host. Do not keep localhost as production fallback. Successful configuration still requires actual login/recovery delivery tests. Verified Google ownership of top-owner emails is a server-side admin requirement; do not grant owner by typed unverified email.

## Installed chart EA — not environment variables

- BridgeUrl: https://www.coynbooster.site/api/cb/bridge/heartbeat
- BridgeToken: website-generated, private, account-bound, shown once in authenticated admin setup. Already issued for the owner: don't rotate unless needed. Enter locally in MT5 Inputs, never source/chat/Git.
- MT5 broker password: entered directly in terminal by account owner, not the website telemetry setup.
- DefaultPair: exact symbol, observed XAUUSD. Server observed Exness-MT5Trial10; validate actual account.

A token is free application authentication, not a model subscription/API credit. It currently permits read-only reporting, not orders. No public .set file with a live token.

## Preserved integrations — not prerequisites for monitoring

| Names/features | Where values originate / current caveat |
|---|---|
| EXNESS_API_KEY, EXNESS_PRIVATE_KEY, EXNESS_ACCOUNT_ID and provider host/discovery settings | Owner's eligible Exness API account. Inspect exact current backend route configuration before changing. Distinct from MT5 account/password/server; no any-account trading assumption. Previously pasted credentials are exposed and must be rotated at provider. |
| METAAPI_TOKEN | Owner's MetaApi account only if deliberately selecting that separate architecture. Not needed by the installed chart EA; do not purchase it to fix monitoring. |
| CLERK_SECRET_KEY, CLERK_PUBLISHABLE_KEY, VITE_CLERK_PUBLISHABLE_KEY | Old Replit/Clerk identity system. NOT required by current website auth. Separate legacy backend/Python worker still references Clerk: migrate explicitly rather than invent compatible secrets. |
| GEMINI_API_KEY (or Google key aliases), OPENROUTER_API_KEY, OPENAI_API_KEY | Owner's selected AI-provider account. Legacy scanner adapters are not the trading engine. No model currently places trades. Inspect supported code/schema and provider terms before connecting one. |
| AI_KEYS_ENCRYPTION_SECRET | Stable server-side encryption material for optional saved provider keys; generate privately in host provisioning, never ask for it in chat, preserve when migrating encrypted records. Not a Google/Exness key. |
| AI_INTEGRATIONS_OPENAI_BASE_URL / API_KEY | Earlier Replit-local integration; localhost URL and dummy token are not a public production AI endpoint. Do not carry these forward as working credentials. |
| DERIV_DEMO_API_TOKEN, DERIV_REAL_API_TOKEN | Separate preserved Deriv integration; not needed for the current Exness demo/chart route. Labels do not prove actual account type. |
| SESSION_SECRET and other old integration settings | Legacy service-specific; inspect actual consumers before requiring them. Never reuse the exposed chat value. |

This is not an exhaustive inventory of dormant third-party modules. The source contains optional scanner, payments, Telegram and other legacy features; inspect their environment reads before enabling, keep payments Coming soon and do not demand all optional keys just to run the website/telemetry.

## Backup and transfer

Git backs up names/templates/code, not actual hosted environment values. The owner must maintain secret-manager backups and private database/storage backups separately. A new frontend host can keep this same Supabase project and users. To exit Vercel-managed Supabase organization/billing, transfer the project first; do not uninstall/delete the marketplace resource first. Never put auth exports/password hashes or a registrar transfer code in a public repository or AI handoff.
