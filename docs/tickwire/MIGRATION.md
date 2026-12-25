# Approved Tickwire migration — 2026-12-22

## Later source-state addendum — 2026-12-25

The source has since added a Replit/Render Tickwire demo worker in `artifacts/coyn-booster/src/lib/tickwire-worker.server.ts`, plus an optional RouterLab advisory review in `routerlab-trading.server.ts`. The review runs only after a local candidate passes existing checks. It cannot submit or change an order; unavailable AI falls back to local rules. This supersedes the dated baseline below where it says Tickwire execution did not exist, but does **not** mean the hosted version, broker acceptance, or RouterLab connectivity has been verified. No RouterLab key was available for an actual call. Keep the one manually activated Exness DEMO scope and all live-trading restrictions.

**Owner approved the migration plan, not its completion or any purchase.** Source audit baseline: `08161cf2290856ca274b09f67decd938928621a9` (PR25 merged). This increment is an isolated, READ-ONLY observer and architecture/acceptance handoff. No website redesign, active DB migration, Windows update, credential rotation, provisioning, subscription or live activation. No authenticated Tickwire trial call performed here.

## Scope and task ledger

|Task|Source/offline status|External acceptance|
|---|---|---|
|1 Audit|Complete at baseline; paths below|Installed Windows/Render versions not rechecked|
|2 Capabilities/Exness|Official docs checked; demo-identity/symbol read checks built|Exact account, server, trial/permissions, XAUUSD/BTCUSD not verified|
|3 Architecture|Design below ready; isolation/cutover/hosting gates defined|Always-on host and costs require owner decision|
|4 Authentication/account|Read-only observer demands `tw_ro_` key + exact demo login/server|Hosted credentials and real account sync pending; member mapping not implemented|
|5 Streaming|Native header auth, one account socket, exact two symbols, replay/dedup/gap handling, capped closed candles and diagnostic tick bars offline-tested|Actual frame envelopes, provider/demo feed, gap recovery and candle parity pending|
|6 Strategy adaptation|NOT implemented; existing rules untouched|Tickwire adapter + correct M5 context required|
|7 Execution/positions|Read-only position/order mirror only; NO trade methods|Demo order/precheck/stops/trailing/close/re-entry pending|
|8 Durability|In-process stream resume only in this increment|Postgres ledger/lease/unknown review and durable cursor pending|
|9 Diagnostics|Sanitized stdout JSON with actual request/header/event counts|Protected website/admin integration and authenticated metrics pending|
|10 Lifecycle|Offline/mock checks only, no broker fill|Full demo evidence table below pending|
|11 Retirement|Rollback design only|DO NOT cancel/delete Windows VPS or MQ5|

Approval checkpoint A: granted by owner in chat. B: BLOCKED on actual read-only trial verification and host selection, not on another approval of the plan. Stop before trading/provisioning. C: separate demo lifecycle/cutover approval. D: separate VPS retirement approval after observation. Tick tasks only after their relevant source AND external tests; mock data cannot satisfy broker criteria.

## Source audit — authoritative current code, not old doc claims

- Website and active `/api/cb/*` backend: `artifacts/coyn-booster/src/server.ts`, `src/lib/site-api.server.ts`, React/TanStack Start/Nitro, Node24. Supabase `auth.getUser` and Postgres (`POSTGRES_URL`, `DATABASE_URL` fallback). Preserve users, roles, RLS and existing flows.
- Scheduling/execution protocol: `src/lib/vps-api.server.ts`, `vps-protocol.server.ts`, `scalping-session.server.ts`. User-bound queue/session/report; dedicated `cbvps_` credential. Backend references old Windows freshness/boot/generation/journal/trail capabilities; cannot just insert Tickwire reports as though a Windows worker sent them.
- Active Windows process: `workers/mt5-monitor/outbound_worker.py`; official Python MetaTrader5 dependency. Current `collect()` reads one configured symbol +120closedM1 bars; `_evaluate()` uses deterministic `demo_scalper.analyze_m1`, cost/risk checks and `demo_order_adapter.submit`. `_burst()` is a capped local tick confirmation/basket path, NOT proven institutional HFT.
- New current strategy source contains multiple closed-bar rule families, not just the early EMA prototype. M5/M15 context currently samples rolling array offsets; future adapter must use UTC-aligned closed periods and tests. Preserve rules initially; any rule semantics change needs explicit fixtures/research, not silent optimization.
- `protect()` includes direct MT5 SLTP submissions and post-change readback, tracked ticket/magic checks and cost-aware trailing calculations. Port those semantics via provider methods; don't claim old Windows prototype is already Tickwire-compatible.
- `demo_order_adapter.py`: bound demo identity/exposure/margin/stops/fee/idempotency checks, SQLite intent journal; worker also has independent command/risk journals. `review_demo.py` is a narrowly evidenced offline review, NOT blanket clearance of old UNKNOWN states. Reconcile legacy unknown exposure before any new engine owns account.
- `mt5/CB_MT5_Monitor.mq5` + generator `src/lib/mt5-bridge-ea.ts`: telemetry only, no order send. Keep byte-for-byte unchanged. With Tickwire account/prices/history APIs verified it should no longer be required for that provider; don't remove before proving parity.
- Legacy MetaApi: `artifacts/api-server/src/lib/metaapi.ts`, token/provisioning/REST account snapshots/demo test. It lives in separate Express/Clerk-based backend and is not active Supabase outbound engine. Tickwire's compatible routes don't make `METAAPI_TOKEN` or MetaApi provisioning IDs interchangeable.
- Exness Open API: `artifacts/api-server/src/lib/exness.ts`, separate account-scoped signing/discovery/REST. Preserve; not required by Tickwire and not proof of broker login. No changes to that implementation in this checkpoint.
- No Tickwire integration existed at audited baseline. No model/API drives the current deterministic trading decisions. Preserve latest owner requirement: no external AI dependency for live decisions.

## Target architecture

Existing member/admin UI -> authenticated existing website backend -> durable Supabase/Postgres intent+session ledger -> always-on Linux Python engine -> Tickwire REST/WebSocket -> provider-hosted MT5 -> Exness.

Suggested execution adapter operations: verify_demo_identity, synchronize, subscribe(symbols), specification, precheck/calculate_margin, submit(stable_intent), modify_stops, partial_close, close, reconcile. These are DESIGN ONLY. Do NOT import Windows `OutboundWorker` constructors in a Tickwire runtime: they open/mutate local journals, use Windows MT5 methods, and have different transport ownership.

Reuse pure strategy/risk math after contract tests. Separate market state per exact symbol, shared account portfolio risk/exposure limits, M5 context/M1 timing. Warm history before evaluation, distinguish forming vs closed bars. No arbitrary60s sleep before a qualifying setup; any closed-M1 rule necessarily waits for its candle. Read-only observer does not execute strategies.

API ownership: server key in host secret settings only; no VITE_ variable or key in WS URL. User->provider account mapping must be server-authorized, unique at execution boundary and scoped. End-user UUID cannot select arbitrary Tickwire IDs. Start with owner's ONE already connected Exness DEMO; don't provision more accounts automatically. Prefer users connecting broker passwords directly to Tickwire; no password persistence in Coyn Booster. Review credential disclosure/consent with provider before wider onboarding.

Single executor per broker account, not just per symbol. Database lease+fencing, command generation and stop epochs; two running deployment instances must not both send. Persist intended request/body hash BEFORE send, stable account+strategy-version+signal+action idempotency keys, receipt+broker identifiers afterwards. Process partial fills distinctly. HTTP200 is not a broker fill. Parse `outcome`, broker codes and verify position protection. Review UNKNOWN across orders/deals/positions, never resend with a new key. Provider idempotency results can expire/evict; durable application ledger must outlive that window and credential changes.

Cold start: load cursor AND matching cached state atomically, or do full resync. No entries until identity/specifications, positions/orders/deals, timeframe history and stale-data gates are valid. Check per-symbol quote freshness, not only any active reference symbol. Reconnect with sessionId AND lastSeq; gaps/drop warnings force fullsync and candle rewarm before decisions. Stop new entries on unresolved data; keep management/close path independently available where possible. Existing SL/TP at broker remain required. No silent auto-rearm of previously stopped sessions.

## Usage/cost design (verified public docs 2026-12-22)

https://tickwire.io/docs/rate-limits/
- key burst100/refill50units/sec; account reads40/20; account trades20/10.
- standard reads1; history5; stream establishment5; existing socket frames0. Max50sockets/key,16reads+16tradesinflight/key; max5historyrequests/account at once.
- New observer uses conservative20keyunits/sec,8accountunits/sec and sequential REST (extra headroom). These buckets are perprocess; don't share one key across competing observers and claim aggregate guarantee. Execution stage requires coordinated limit state and independent trade budget/priority close/modify capacity.
- Exactly one subscription per connection covers both symbols/ticks/1m/5m. REST accountinfo+symbolnames+2specs once;4historyrequests after each initial/full/resumed connection; none per healthy tick. On a reconnect our conservative history rewarm is intentional to avoid stale candle windows, not a constant poll.
- Honor headers/Retry-After with jitter; authentication denial stops instead of hammering. Don't repeatedly queue stale entries behind throttle. SDK or transport may safely retry ONLY confirmed-not-sent mutations with same intent/key; UNKNOWN is reconciled.
- Metrics are actual local attempts and the provider's returned numeric RateLimit headers. weightedUnitsAttempted is NOT billed usage or exact remaining allowance. Failed/refused calls may charge differently. No fake credit counter. No confirmed general usage/billing endpoint integrated; expiry and exact subscription entitlement remain dashboard-verification tasks.

https://tickwire.io/pricing/ : 7daytrial,oneaccount/sharedaddress; Starter12USD/account/month shared or14USD ownaddress; features same acrossplans; trialwithoutsubscription parks account. No listed per-request credit fee; streaming/webhooks included. Subscription minimumoneaccount even if allparked; exact tax/card/expiry/paidperiod owner verifies. No purchases,private servers or subscription changes authorized. Trial expiry is not order flattening: plan a stop before expiry and verify remaining exposure while account still reachable.

## Hosting gate — no purchases in this implementation

Tickwire hosts MT5, NOT Coyn Booster's strategy process. Keep website Render and Supabase unchanged. Recommended: separate always-on Linux Python service, owned by user. Render background worker is a candidate but paid compute decision requires explicit approval. Free Render webservices can sleep/restart, and their local files aren't durable; don't use fake traffic as a substitute for proper hosting. Existing paid always-on capacity may be reused if the owner confirms it. No extra Redis is required merely for this proposal; evaluate Postgres coordination first.

https://render.com/docs/free
https://render.com/docs/background-workers

## Safety/cutover and rollback

1. Snapshot source and privately back up database and Windows journals consistently before approved migration writes. Existing source changes here are additive separate worker/docs only.
2. Bind Tickwire account ID to the SAME independently verified demo identity, using least privilege. Read-only Tickwire can observe while old path remains intact. Before order-capable stage, old execution and trailing controller MUST be stopped/disarmed; websiteStop alone doesn't stop Windows `protect()`.
3. Resolve old UNKNOWNs against broker evidence; don't reset tokens, delete journals or falsely assume provider switch clears risk. Import/reference legacy audit with provider tag; don't merge old command IDs into new account namespace.
4. Shadow stream/deterministic decisions with no sends. Compare account, timestamps, M1/M5, positions/history and sizing. Test fault paths.
5. Approval C -> single provider owns sends, one minimum-suitable-risk DEMO trade with actualSLTP; modify/readback/close/reconcile; second qualifyingentry. No manufactured strategy signal as proof; explicit connectivitytest must be labelled separately.
6. Observe agreed duration with browserclosed,Windowsstopped, engine restart and WSdrops. Require nonduplicateorders and complete lifecycle evidence. Don't promise speed from provider marketing.
7. On rollback: Stop Tickwire dispatch, reconcile its in-flight orders/positions first. Disable Tickwire executor ownership, restore old provider through controlled reauthorization only. Preserve both ledgers. Never automatically failover sends on UNKNOWN or run both engines.
8. RetirementD only after all acceptance/observation. Archive MQ5/Windows config securely, cancel userVPS only with separate ownerapproval. No delete/cancel automatically.

## Required acceptance record (all actual rows pending)

Record accountdemoidentity/server, exact symbols/specs, provider/trialhealth and timestamps; continuous BOTHsymbol feeds with lasttickage and trading-session gaps distinguished; M1/M5 comparisons on boundaries incl reconnects; stable subscription/reconnectcount; requestweight/429/Retry-After; stale/gap/outoforder tests; tick→decision→submission→brokerconfirm timings; slippage and rejectionrates (samplecounts); entry ticket/partialfill/outcome; SLTPreadback; modification+closeactualbrokerhistory; continuedscan/secondentry; Stop/inflight semantics; browserclose; crashrecovery/lease splitbrain; duplicatedframe+command; UNKNOWNreview; trialexpiry/unavailableprovider handling. No fakes/sandboxfixture count as ExnessDEMO evidence. Actualbrokernews/commission/BTCcontracts must be verified independently; goldcommission7 does not transfer automatically to BTC.

## Official protocol and SDK implementation choice

https://tickwire.io/docs/streaming/
https://tickwire.io/docs/authentication/
https://tickwire.io/docs/reference/models.md
https://tickwire.io/docs/reference/trading/
https://tickwire.io/docs/idempotency/
https://tickwire.io/docs/health/
https://tickwire.io/docs/broker-onboarding/

Inspected PyPI tickwire0.1.1 (public source only). Its AccountStream builds a query-key URL and `_subscribe_msg` includes lastSeq without documented sessionId. Rather than depend on those behaviours we implement native documented JSON protocol with headerauth, bothcursorfields and boundedmessage/queue sizes. We do not modify/publish claims about the provider SDK beyond these inspected version-specific observations. Providerexamplefields aren't validated against user's account yet; unexpected schemas fail safely and need redacted contract verification. No secrets in logs or arbitrarily proxied origins.
