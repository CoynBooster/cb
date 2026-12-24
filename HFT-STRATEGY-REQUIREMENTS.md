# Fast scalping / HFT requirements

## Latest scope — staged deterministic scalping research

The owner's latest instruction is **data/backtester → exact strategy library → confluence → demo bot → prop section**, with an approval gate after each stage and **NO AI API key for trade decisions**. See [research/scalping/README.md](research/scalping/README.md) and [Stage 1 evidence](docs/SCALPING-STAGE1-REPORT.md). Older model-driven/universal execution plans below are historical targets, not permission to skip these stages. Keep website, MQ5 and working VPS credentials unchanged. A completed recorded-gold January2023 sample and negative/zero-trade results are in [the actual backtest report](docs/research/recorded-gold-sample/REPORT.md); the multi-year/BTC study remains incomplete. Synthetic unit tests are not profitability evidence. No live trading.

**Requirements, not completed capabilities.** Technical inspiration named by the owner: HFT AI Fast M1 Gold Scalper MT5 EA V10.2 and ARIA AI Connector MT5 EA V5. Their proprietary code and verified execution behaviour were not provided. Do not copy unsupported marketing claims, invent their rules, or promise profitability. M1/M5 scalping and fast-looking trades do not establish institutional HFT.

## Scope and structure

Initial acceptance is one personal Exness DEMO account and gold, exact symbol/contract read from its MT5 terminal. Website/phone controls Start/Stop; Windows VPS runs terminal/bridge continuously. Current `mt5/CB_MT5_Monitor.mq5` reports only. Separate Python planner/adapter are original research and not wired to it. Real trading and multi-user execution are not enabled by this document.

Required modules:
- Fresh tick/M1/M5 data adapter with session timezone, sequence, clock-offset uncertainty, missing-bar/reconnect handling; no future or partial bars used as completed bars.
- Versioned strategy/PDF-rule registry and feature computation, independent of UI.
- Optional multi-model evidence/voting as described in AI-TRADING-ENGINE.md; deterministic validation remains mandatory.
- Durable activation, signal/command ledger and local VPS precheck/execution owner.
- Position reconciliation and exit manager, performance/cost telemetry, alerting and acknowledged Stop.

## Strategy families and current baseline

| Family | Desired behaviour | Current implementation |
|---|---|---|
| Trend | Reviewed M5 context with M1 timing; define alignment/invalidation explicitly | EMA9/21 condition only inside original M1 research |
| Breakout | Defined range/liquidity break, valid close/tick rule, false-break protection | Prior 10-bar closed-M1 breakout research |
| Pullback | Defined trend, retracement zone, confirmation and failure condition | Not implemented as a validated executable strategy |
| M1 IFVG | Confirmed three-candle FVG, full close-through inversion, later retest and rejection; M5 context evaluated separately | Owner-requested research candidate; not validated or active |
| Scalping | Short-hold entries/exits with explicit transaction-cost edge requirements | Research candidate only; no accepted live execution |
| Fast AI analysis | Fresh features with optional independent interpreters; WAIT on disagreement/staleness | Legacy scanner adapters, no trade model connected |
| M1/M5 execution | Parameterized, separately tested aggregation/timing; one signal identity per setup | M1 research only; M5 execution/coordination unfinished |

Current original candidate (`workers/mt5-monitor/demo_scalper.py`): at least 60 closed M1 bars with exact spacing; last bar breaks preceding ten-bar range, agrees with EMA9/21; RSI14 between 50–80 for BUY or 20–50 for SELL; stop at greater of 1.5 ATR14 or broker minimum plus spread/tick; target 1.5 times modeled stop, tick-rounded. Research sizing default 0.25% equity including commission, rejects policy above 0.5%; one position. These constants are inspectable research defaults, not proven optimal settings. At most one distinct candidate per closed bar is NOT tick-level HFT.

## Entry requirements

Require manually activated account-bound demo session; correct terminal identity/mode, healthy current feed, permitted broker symbol/session and fresh feature/model snapshot. Every condition must cite a versioned rule and observation. Spread/volatility filters must use actual bid/ask, ATR/defined volatility units and a reviewed threshold appropriate to the symbol—not a guessed universal number. Unknown commission/news/calendar freshness fails according to explicit policy, never fabricated 'safe'. Repeated same setup must not create another command. No random, forced or marketing-driven entries.

The owner requested a one-minute inverted fair-value gap (IFVG) candidate. Its research definition and no-lookahead tests are recorded in [the acceptance specification](docs/SCALPING-ACCEPTANCE-SPEC.md). Do not treat an ordinary un-inverted FVG as an IFVG, guess missing thresholds, or activate the candidate before its strategy-stage review and owner approval.

## Sizing and risk

- Requested lot size is a request, not unconditional authority. Validate broker min/max/step, aggregate open/pending exposure, equity/balance, account currency, tick value, SL distance, margin/free margin and broker order_check/order_calc_margin equivalents.
- Compute monetary loss at protective stop plus modeled commission/costs with broker functions where available; reject unsupported conversion/specification. Do not round UP to minimum lot when unaffordable.
- Detect actual broker leverage; leverage lowers required margin, not price-loss exposure. A zero-spread label does not establish zero commission or prevent widening/slippage.
- Versioned admin policy needs per-trade risk, position/symbol limits, daily/weekly realized+unrealized loss, equity drawdown high-water mark, loss-streak response, cooldown and reset/timezone rules. State must survive restarts and be concurrency-safe.
- A risk acceptance checkbox records informed acknowledgement; it cannot make broker-invalid, unaffordable or otherwise prohibited commands executable, or guarantee legal immunity. No martingale/grid/recovery escalation by default.

## Stops, exits and position management

Initial broker-valid SL/TP required before a test order; validate tick precision, side, minimum stop/freeze levels and filling/execution mode. Confirm actual accepted stop state after fill; missing protection triggers the documented safe response, not silent continuation. Gaps/slippage can exceed modeled stop loss.

Define (do not guess) monetary/ATR/price units for break-even trigger and cost offset; move stop only favourably. Define trailing activation, distance, step and check cadence. Specify reversal/timeout/partial/basket exits independently; none is inferred from a green profit number or vanished trade. Validate each modification at broker; reconcile rejected/partial/unknown outcomes. No multiple controllers modifying one account concurrently.

Start only arms approved fresh entries after connection/risk checks. Pause prevents new entries while management continues. Stop semantics must explicitly state management of existing trades; a browser-local toggle is not an acknowledged kill switch. Emergency flatten is a separate authenticated, bounded, auditable action; do not automatically close unrelated/manual positions.

## Sessions and news

Use broker session availability and timezone/DST-aware policy. Define permitted windows/cooldowns around identified news events, source freshness/failure treatment and asset mapping. A hardcoded 'sessionSafe=true' fixture is not news integration. Test weekend/holiday closures, spread spikes, reconnect gaps and calendar outages. No unsupported universal broker/HFT-allowed claim.

## Execution and measurements

Persist intent before broker call. Commands need unique ID, account/server/symbol binding, nonce/expiry, authenticated activation/policy version and durable state transitions. Reconcile queued/submitting/accepted/partially-filled/rejected/unknown/closed by actual broker IDs, never blind resend on timeout. Record synchronized signal/queue/send/ack/fill/modify/close timestamps plus timing uncertainty.

Measure quote age, signal computation, AI response, queue wait, network transit and broker ack/fill separately; report p50/p95/p99 and sample size under realistic load, not just best-case CPU time. Track missed ticks, rejections, disconnect recovery, partials, duplicate rate (must be zero in acceptance), stop compliance, slippage/spread/commission and broker frequency restrictions. Choose performance targets only after actual broker/VPS measurements; no invented millisecond SLA.

## Evaluation and release gates

1. Deterministic unit tests, historical replay without lookahead, bar aggregation and cost-aware broker mocks.
2. Realistic tick/candle backtest with spread/commission/slippage, out-of-sample periods and sensitivity checks. Report sample size, net expectancy, drawdown, distribution of losses/holding times and uncertainty. Replay producing signals is not a fill/P&L backtest.
3. MetaEditor compilation and demo integration for one bounded order with actual ticket and SL/TP, then stop/restart/timeout/margin/unknown-fill tests and account reconciliation.
4. Extended demo forward test, measured latency/cost/performance and manual review. Failure halts activation. No switch to real funds without explicit new authorization.

See NEXT-STEPS.md for what is actually complete. None of these requirements asserts the robot currently trades or will be profitable.

## Uploaded-paper research addendum (separate from active implementation)

The five new uploaded PDFs, page-cited review and structured candidate rules are in [docs/research/hft/README.md](docs/research/hft/README.md). The supplied two-page EMA5/20 M1/M5 code has a distinct, hard-gated **Strategy Tester-only** adaptation at `mt5/research/CB_PDF_EMA_Tester.mq5`; no active website/monitor/execution setting was changed. Original forming-bar rules and deliberate closed-bar/risk deviations are separately recorded. The academic PDFs do not establish profitable retail Exness execution; do not read their profit/closed-rate statistics as this robot's expected win rate. Review the addendum before choosing any future implementation.
