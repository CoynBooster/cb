# Chart EA account monitoring connection

## Implemented scope

This adds an actual read-only telemetry path to the current Supabase/Vercel website. It does not use MetaApi or the Windows Python controller and never emits a trading command.

Private console -> Connection setup -> Personal MT5 demo monitoring:
- Admin enters their demo account number, exact broker server and symbol. The initial server value reflects the user's provided Exness-MT5Trial10 screenshot, not a claim that all accounts use that server. Initial symbol XAUUSD must match the terminal.
- Setup is bound to the authenticated Supabase UUID. It does not set a global shared account for every admin/member. Account number is remembered server-side after saving; it is not hardcoded into public source. Password is never collected by token setup or stored in this table.
- POST issues a fresh 256-bit random monitoring credential, stores only SHA-256 hash, clears earlier snapshot/freshness, and returns the raw token once in the private response. It is not printed in chat/logs or supplied by an external paid provider.
- Replace immediately invalidates the old token. Revoke deletes the record. Tokens authorize only incoming monitoring data, not auth users, owner APIs, broker password login or trades.
- The EA submits to `/api/cb/bridge/heartbeat` with X-CB-Bridge-Token. This handler runs before website-session auth and verifies token hash, exact account/server, demo mode, finite complete snapshot and size/array bounds. Suspended/deleted website users cannot continue reporting. Invalid input returns clear generic errors without echoing credentials.
- Snapshot writes retain the matching token hash in the update condition so rotation cannot accept a late old-token write. A coarse per-token two-second throttle limits accidental repeats. This is not a comprehensive public-endpoint DoS control.
- Member state is scoped to the authenticated account owner and presents monitoring online only for a received snapshot less than 60 seconds old. No report means offline, not fabricated balance. Token freshness is website receipt time; broker timestamps are not guessed as UTC.
- Token holder can supply data matching their binding. This is NOT cryptographic broker attestation or independent proof of broker-account ownership. The UI says monitoring connected, not that a server authenticated the broker password.
- Both heartbeat response and website state force execution disabled/botRunning false. No pending trade command is returned. Website maintenance blocks normal member access but is not an MT5 kill switch.

## New table

`public.cb_site_chart_monitors`: one record per website UUID, bound account/server/symbol, token hash, JSON snapshot and received timestamp. RLS enabled; anon/authenticated direct access revoked. Only existing server-managed database connection accesses it. No old broker credentials or trading records are migrated/deleted. Readiness check initializes the fresh table with the other website tables.

## EA update

The legacy TypeScript generator overescaped JSON key quotes and HTTP CRLFs in its generated MQL source. Output normalization now targets only JSON-builder/header lines and leaves EscapeJson's own backslash/quote escaping intact. Regression asserts check those literals plus absence of order functions. The supplied `.mq5` uses the canonical www heartbeat URL and blank token. It cannot initialize until the admin privately copies a newly issued token into MT5 Inputs.

No MetaEditor compiler exists in this sandbox. The output has NOT been compiled in MT5 or exercised on the user's VPS. A source-generation test is not an MQL compilation test.

## One-time personal setup after deployment

1. Sign into the website with the authorized admin account. Open profile Administration -> Connection setup.
2. Enter the demo account number from your terminal. Server: exact Exness-MT5Trial10 only if still shown by your terminal. Symbol: XAUUSD only if that is the terminal's gold symbol.
3. Generate free monitoring token. It is shown once. Copy it directly into the EA Inputs; never send it in chat or include it in screenshots/.set files/source commits.
4. Replace old source with the supplied monitoring `.mq5`, compile in MetaEditor and attach to one demo chart. Keep DLL imports and Algo Trading off; WebRequest must allow https://www.coynbooster.site.
5. Set BridgeUrl=https://www.coynbooster.site/api/cb/bridge/heartbeat and BridgeToken to the private issued value. Token is not a Clerk, Exness API, MetaApi or MT5 password.
6. The EA uses the already logged-in MT5 account. Website token setup is not a broker login attempt. Do not run Python monitor and EA concurrently.
7. After the first successful matching heartbeat, use Check connection and compare website balances/positions/history with MT5. If no report arrives, share only the HTTP/error code from Experts/Journal, never Inputs/token/password.

## Verification limits

57 TypeScript tests and full typechecks cover source generation, token shape/hash/freshness, demo/identity validation and anonymous API rejection. No real user was impersonated or token issued on their behalf. No production token is included in delivery. Real database token issuance/revocation, heartbeat receipt and broker values require an authenticated owner's acceptance test and actual Windows EA runtime. No successful external connection/order has been claimed.

The generic member account/password/server connection endpoint is still unavailable. This private admin telemetry path is a concrete monitoring milestone, not completion of member broker-password login or automated trading. Existing screen banners must not be taken as evidence of execution.
