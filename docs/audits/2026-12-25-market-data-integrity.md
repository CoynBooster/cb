# December 25 scoped audit: Tickwire stream/data integrity

Audited baseline `f4ac0775bb9143367883a3fdb6390f02feb8b762` (PR58 merged). User asked for latest-code issues and a repair PR, not a redesign, new provider or activation. Existing open PR55 (Performance view) is separate and untouched. Public Render homepage loaded; authenticated account/provider runtime not accessed. No keys, broker requests, state/journal writes, environment changes or production deployment performed.

## Reproduced problems and fixes

Seven new targeted tests failed against baseline before repair:
1. `subscribed` alone marked stream connected, even before initial `synchronized`/broker confirmation. Now transport/subscription/complete sync/broker flags must agree. Normal resume requires previously complete state.
2. Cached quote freshness used local receipt time. A stale or untimed broker quote could appear fresh; out-of-order ticks could rewind prices. Now provider UTC timestamp is retained; missing/offset-less/future-invalid timestamps are rejected, stale quotes cannot be returned as current, duplicates/out-of-order quote times cannot rewind prices. Stale heartbeats do not refresh quote time.
3. Stream sequence gaps were ignored. Now noninteger/missing sequences, gaps and dropped-frame warnings invalidate mirrors and request a clean full synchronization rather than evaluate a possibly incomplete state.
4. Reconnect kept seeded history across missing frames. Now price/candle caches are invalidated on disconnect/reconnect and must be seeded again; account mirror may resume but isn't usable as connected while disconnected. No second order engine added.
5. Candle getter claimed to reject gaps but checked only newest candle age. Now every interval in requested cache window is checked. Initial partial quote-derived candle is withheld until broker OHLC confirms it; no skipped partial latest candle pretends to be current.
6. Broker candle parser accepted impossible OHLC/unaligned periods and coerced data. Now finite positive numeric OHLC, valid ranges, symbol/timeframe and UTC boundaries are required. REST fallback uses same validation and rejects duplicate/gapped/mismatched history instead of silently filling gaps. Forming candles remain excluded.
7. Raw provider error body flowed to diagnostics. Now a fixed sanitized error is used and stream invalidated; no arbitrary provider text is echoed by this path.

Additional regressions cover REST quote timestamps (no receipt-time fallback), first partial quote bucket and stale/out-of-order ticks. REST rejects quotes older than10seconds or over1second future relative to observed+elapsed request clock; stream defaults5seconds (existing freshness budget) measured on provider time. Protective price calls use the cycle's clock, and a broker-test fixture now includes its actual synthetic provider time. Existing rejected/unknown stop-modification assertions preserved, no risk checks loosened.

## Maintenance fixes, not functionality changes

- Existing integrity suite failed on outdated authoritative subscribe.tsx checksum. Inspected that unchanged baseline source, refreshed ONLY its authoritative checksum, retained original removed-source hash and previous authoritative hash, recorded reviewed baseline commit. No subscription/payment page changed, no test removed.
- Optional built-layout smoke expected removed `COYN BOOSTER BOT:` text. Updated assertion to the existing visible OFFLINE indicator. Existing unauthorized-preview API503/auth/data boundaries remain tested. No UI markup/styles changed.

## Verification

- `pnpm install --frozen-lockfile` passed.
- 11 new market-data regressions; focused stream/account/position controls42/42 pass.
- Complete `pnpm run test:safety`:241/241 pass, including original protection/unknown stop management tests.
- Full workspace typechecks/build pass.
- Built server routing tests pass: authenticated client/Tickwire boundaries, unauthenticated worker refusal, legacy scanner/payment guards, socialmetadata/assets.
- Updated isolated preview SSR smoke passes including inaccessible trading/auth/data paths. This is local SSR, NOT a deployed/browser/user-account test.

## Limits / next checks

This is not an exhaustive website or security audit. No real Tickwire frame/account, trade, credentials, hosted Postgres or signed-in session was accessed. Tests use deterministic fixture sockets/REST; no gain/profit/HFT/execution-success claim. Existing strategy rules, risk limits, SL/TP calculations, demo-only activation, authentication/user isolation and RouterLab advisory configuration remain unchanged.

After reviewed merge, deploy matching source on existing Render service; no Windows update or new token needed for these server fixes. Check live stream actually reaches broker-connected+synchronized, quote time matches provider, a controlled disconnect invalidates candles then reseeds, gaps/invaliddata show WAIT/unavailable rather than invented data, protective order-management errors still pause. Strict validation may expose provider timestamps or missing history previously hidden; diagnose safe actual schema before changing validation. No trades authorized by this PR. Rollback via prior source release, preserving all existing journals/ledgers; never delete uncertainty just to rearm.

## Review follow-up and optional AI verification

Review found close4001 cleared sessionId but retained old sequence; a fresh subscribed(seq1) could be discarded as replay before new synchronization. Fixed by clearing both sequence lineage and cached account state on takeover; regression reproduced failure before correction and completes a new synchronized session afterwards. 12newmarketdata tests total.

RouterLab code/config/status inspected, not credentials: owner-only GET `/api/cb/owner/trading-ai` reports `routerlab.connectionVerified` only for a recent completed review. Existing admin component `TradingAiStatus` labels "Successful model review" and displays requested/returned model, lastresult/failure. Existing configurable enabled/provider/key/models and deterministic fallback left unchanged. Isolated mock RouterLab tests pass, including disabled/no-key/fallback/quota/credential and existing-position-management cases; this is NOT authentication to the owner's provider. Render private status/session/provider key unavailable to this tool session; no actual RouterLab inference or order sent. Never ask owner to share key; request only redacted successful-review/model/time/error fields to verify deployment. No extra AI test feature or paid call introduced.

Additional owner-requested AI status repair: ControlConsole already conditionally rendered TradingAiStatus but `ai` was absent from the navigation array and no button selected it. Added ONE `AI status` menu item to existing adminconsole (no redesign, no new inference route). The existing panel calls owner-authenticated GETstatus only; no mutation or providercall occurs on opening. Navigation/source-boundary regression added. Actual signed-in UI/browser/provider-response verification remains blocked by absent authorized appsession and Vercel accountblocked deployment status. Never expose providerkey or impersonate an owner for verification.
