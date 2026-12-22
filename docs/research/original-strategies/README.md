# Original strategies and Pulse — owner reference, not an activated trading engine

**Owner-supplied20-page reference received2026-12-22.** Exact PDF preserved as `EazyXPro-Original-Strategies-and-Pulse.pdf`, extracted text in `pages.txt`, actual byte SHA256 in `catalog.json`. Filename/upload handle is NOT assumed content hash. Contains16 source summaries plus original Pulse; this is not approval to replace sources with a seeded strategy list or treat all16 as independent signals. Summary explicitly says not a complete authoritative EA/voting algorithm and missing image/DB-only changes weren't checked (p1–2,20). No source or profitability claim independently validated merely by reading this guide.

## What the owner is explaining

Not a random breakout robot. Determine bigger-picture context and important area, then wait for the eligible setup/return/confirmation at that area. **Do not chase a push**. Pulse is ADDITIONAL confluence supporting or invalidating other enabled strategy evidence, NEVER standalone entry. Admin-drawn genuine horizontal levels have highest zone priority; current MT5 bid/ask lines are NOT drawn levels. Old SQL FullRuleset matches p19 wording; later seed categorization/weight differs and isn't authoritative just because newer file exists. No hosted Supabase strategy settings inspected.

### Page map (authoritative summary boundaries)

| PDF page | Source / role | Implementation gap or distinction |
|---|---|---|
|3|CRT sweep/range setup|Support/resistance/swing/timeframe/retest/expiry undefined; not exactly3candles requirement|
|4|CarlFx sweep→structure shift→order-block return/reaction|Break/zone/reaction/target thresholds missing; FVG contextual not any-gap trigger|
|5|Eagle sensitivity rectangles|Touches/boundaries/strong break/SLTP missing; chart-based close reference|
|6|FSTRADERS session/Fib partial setup|.618/.705/.79 source levels; anchors/orientation/DST/SL/full sell rule missing|
|7|GiantKiller M/W prior-day levels|Rejection/peak tolerance/neckline/SLTP/news undefined|
|8|TradingTactics2 supply sell case study|No automatic mirrored buy invented, base/freshness/departure not numeric|
|9|Engulfing at zone confirmation|FULL high-low range engulf, NOT body-only engulf; equality/move/zone/target unclear|
|10|TradingTactics3 trend-aligned supply case study|Resolve sell target 'next resistance' inconsistency using original chart; not assumed support|
|11|HTF bullish-context case study|Counter local trend possible; strong HTF change doesn't guarantee reversal|
|12|NJAT structure framework/context|Uptrend needs HH+HL, downtrend LH+LL; objective swing/entry/exit still missing|
|13|NJAT Week1 observation|No standalone BUY/SELL/SLTP; cannot add a signal vote|
|14|OPOM reversal/averages retest|Original volatility-index scope; EMA9/21+SMA50, missing SL/impulse/retest. No high-risk/multiposition examples adopted|
|15|PriceOrderDelivery observations|Impulse/pause/range context, NOT independent complete entry|
|16|Pabifx level/rejection/break-retest|Wick>=2body example, 'little' opposite wick unspecified. Nasdaq gapfill not universal gold/BTC edge|
|17|StructureFirst HTFzone→LTFshift→retest|Undefined force/base/retest/opposingzone; additions/trailing separate exposure rules|
|18|WCFX supply/demand bases|Pending-order wording/placement needs broker/chart verification; no invented limit-price rule|
|19|Pulse zone→push→return→in-zone confirm|Needs other aligned strategy evidence and setup-defined SL/liquidity target; zone width/push/expiry/etc missing|
|20|Combined logic caveats|No supplied combined threshold, weight, lookahead-free feature definitions or universal timeframes|

Machine-readable catalog lists every item with page, exact-source sequence, role and explicit unresolved fields. Proposed family tags are REVIEW bookkeeping, not proved statistical independence or historic strategy weights. All catalog entries are DRAFT/NOT EXECUTABLE. Observation notes aren't disabled working strategies; they don't define entries in first place. No complete source dropped or substituted because similar.

## Implemented code — a reusable Pulse evidence validator

`workers/mt5-monitor/pulse_entry.py` implements the supplied **sequence and alignment constraints**, not missing numeric feature detectors:

1. Owner/symbol-bound ZONE→PUSH→RETURN→CONFIRM, exact same zone/direction, unique chronological evidence.
2. Upstream reviewed feature labels must say zone DEFINE, push AWAY, return INSIDE and confirmation INSIDE. Reject missing return/fakepulse/chasing, outside confirmation, reordering, wrong account/symbol, unfinished/future/stale evidence or quote-line masquerading as zone.
3. No default push distance/zone tolerance/expiry time/SL/TP/confidence threshold invented. Explicit `max_age_ms` and `rules_reviewed=True` required in research caller; these are local input declarations, NOT auth credentials or proof of market geometry. Evidence sources need explicit provenance strings. The next approved detector must compute/validate those labels from closed causal market data; a browser cannot supply them as trusted facts.
4. Other aligned approved strategy evidence required. Pulse/observation/context-only cannot vote for itself. Same source or family counted once; any opposing provided approved direction blocks. This is conservative integration behavior/independent-group requirement, NOT a recovered original voting algorithm. `independent=True` is reviewed input mapping, not statistical proof. Validator cannot know caller omitted an enabled strategy—final pipeline MUST provide complete approved enabled set and enforce global conflict policy.
5. Successful result returns candidate direction + matched evidence and supporting groups with **orderAuthorized=False/riskValidated=False**. No numeric score/probability/profitability invented. This is NOT an order plan and cannot bypass cost/risk/SLTP/execution validator. No broker/network/file/model/secret access. No trade or automatic source activation.

No live worker imports it yet. Calling this helper isn't equivalent to original multi-PDF robot done. Existing working account monitor/worker and strategy remain unchanged. It is intentionally not shipped to the Windows updater until reviewed features/rules can consume it safely. No new VPS install/key/password/download requested for this source-only work. Keep source updates in Git rather than replacing working live engine with incomplete PDF interpretation.

## Exact remaining connection before it can trade these documents

1. Resolve openEA definitions per selected setup from original charts/final file: exact zone geometry/admin level origin, swing confirmation without lookahead, push magnitude/velocity, return tolerance, confirmation semantics/equality, zone/session expiry, timeframe pairs/DST. Different docs aren't all M1/M5; mapping to gold/BTC must be explicit, not a claim original author used those markets.
2. Extract/version every complete active rule with source pages and image review; observations stay context, case studies not automatically mirrored. No market entries from unreviewed summaries or source marketing win rates. Existing registry supports only comparison features; must extend with reviewed multi-step schemas rather than stuffing all text into model prompt.
3. Build closed-candle/tick feature detectors + HTF context/zone selection with admin-level priority, then cross-check validator input against actual fresh matching market feed. Current live worker only has closedM1 original candidate; M5/HTF history and source-based features aren't acquired/evaluated by simply uploading this file.
4. Feed complete enabled strategy evidence into independent family grouping/conflict resolution; propose missing final confluence threshold for OWNER REVIEW, don't claim p20 specified it. Pulse can't supply both zone/reaction/support and several artificial votes from same event. Do not require all16everytime or none ever trades; define eligible active/context families explicitly.
5. Source setup SL outside matching zone/sweep, TP opposing/liquidity target, risk/fees/size/margin and broker constraints. No document1–2%risk/high example risk overrides owner's latest<=0.5% cap. Treat costs/stale data and privacy accurately; no random/forced orders just to show action.
6. Reproducible data development/validation/final and demo acceptance before mapping candidate into plan_demo_order or a reviewed successor. Existing demo adapter accepts original signal-id schema; new source policy needs explicit versioned signal IDs/replay tests, not lying 'm1-breakout-v1'. Keep current keys/journals and reconciliation. No profitability proof from sequence unit tests.

## Tomorrow's fuller file

Keep this exact PDF/hash/page references immutable. Add final file as a new source version and compare additions/contradictions per setup, retaining original definitions/page evidence. Approved definitions edited later invalidate approval. No breaking existing workflow/account binding, no new provider account/key requirement. Original16 references plus Pulse stay discoverable even if source names differ from newer generated catalog. Record missing facts rather than repeatedly asking owner to upload documents already preserved.

## Evidence for this source increment

20 PDF pages extracted successfully. Original archived FullRuleset read and provenance-hashed; not live database queried.**10 new Pulse sequence/provenance tests;108 total worker tests,135 TypeScript regressions and37 research tests PASS.** Full workspace typechecks/build PASS. These validate sequence, no chase/missing return, same zone, direction conflict, source/family dedup, tenant/time/freshness/unreviewed guards and preserved17-item source catalog. No chart-image OCR/independent source accuracy, historic backtest, MetaEditor compile, demo order or profitable strategy claim. Pure helper no UI rendering/network; no deployed browser/host/Windows changes required.
