# Latest owner acceptance specification — deterministic multi-asset scalper

This is a **requirements record**, not implemented strategy/prop features. The owner requested results and explicit OK after EACH stage, in this order:

1. **Data and backtester** — currently implementing engineering foundation; empirical data acceptance incomplete.
2. **Strategies** — exact versioned rules and individual backtests. Not started in this Stage1 increment.
3. **Confluence** — independent groups/regime, ablation and held-out tests. Not started.
4. **Demo bot** — use the existing owner-approved MT5-to-website connection only; no Windows VPS, redesign, reinstall, or key rotation. No live funds until separately approved. Existing bounded scanning is not backtest-qualified by this work.
5. **Prop section** — keep other design unchanged, add rule budgets only after previous approval.

**No AI API key for trade decisions.** Use deterministic, reviewable logic. No "best" or 90–95% win-rate guarantee, no manufactured data or forced trade for appearances. Performance target is a falsifiable test, not promised result.

## Instruments/timeframes and library

Gold XAUUSD, NASDAQ CFDs, and Bitcoin BTCUSD; exact broker symbols/contracts discovered separately. The research pipeline accepts canonical labels `XAUUSD`, `NASDAQ`, and `BTCUSD`; this does not validate broker aliases such as USTEC/NAS100/US100. M1 entry / M5 context. Up to200 exact strategies (not200 correlated indicator copies); documented entries/exits, indicator formulas/initialization, candle completion, sessions/timezone, symbol/cost constraints, invalidation, version/source and parameters. Candidate groups:

1. Trend — EMA9/21, EMA20/50 pullback, EMA200, VWAP slope, Supertrend, ADX, Parabolic SAR, Hull MA, Ichimoku.
2. Momentum — RSI, MACD, Stochastic, CCI, rate of change, impulse candles.
3. Breakout — Asian range, London/New York opening range, previous day high/low, Donchian, Bollinger squeeze, Keltner, inside bar.
4. Reversal — VWAP bands, Bollinger fade, RSI(2), Z-score, range fade.
5. Volume profile — POC, value-area high/low, high/low-volume nodes, untouched POC,80% rule. OTC tick-volume is an estimate; no implied exchange-wide liquidity or aggressor data.
6. Price action — engulfing, pin bar, break/retest, structure break, support/resistance, round numbers.
7. Liquidity/SMC — liquidity sweep, equal highs/lows, fair-value gaps, **owner-requested M1 inverted fair-value gap (IFVG) retest candidate**, order blocks, change of character. Define pivots/confirmation without future-bar leakage or repainting.
8. Volatility/timing — ATR expansion/compression, sessions/hour-of-day, Bitcoin weekends.
9. Fast ticks — tick speed/imbalance/micro-breakouts. Define available actual data (quote direction is not true trade aggressor imbalance).

### Requested M1 IFVG candidate — research only, not active execution

The owner specifically requested entries around inverted fair-value gaps on M1. Treat this as a versioned Stage 2 strategy candidate; it is not currently validated or approved for demo execution.

1. Detect a three-consecutive-**completed**-M1-candle FVG with explicit bullish/bearish boundaries. An ordinary FVG is not an IFVG.
2. Mark a bullish FVG inverted bearish only after a completed M1 candle closes through its full lower boundary; mark a bearish FVG inverted bullish only after a completed candle closes through its full upper boundary. The break candle cannot also qualify as the later retest.
3. A candidate entry may occur only on a later retest from the inverted side, using an explicit rejection/confirmation rule and a market order. Use the defined M5 context as confluence; test its incremental value rather than silently treating an unvalidated filter as proven.
4. Specify and freeze minimum gap size, maximum age, price source (bid/ask), retest tolerance, confirmation, invalidation, stop, and duplicate-signal rules before holdout evaluation. Do not invent universal thresholds or tune against the final holdout.
5. Test long and short cases, spread/commission/slippage, gaps, stale/missing bars, overlapping/expired gaps, same-bar ambiguity, and no-lookahead behavior. Compare IFVG alone and with M5 confluence, then report per-symbol results and ablations.
6. A failed or unproven candidate remains WAIT/NO TRADE. Do not route it to the demo executor until the strategy-stage evidence passes the existing acceptance gates and the owner approves that stage.

Do not implement vague labels as hidden guessed rules. Resolve missing thresholds in a reviewable version. Test alone, remove rules without out-of-sample incremental benefit. Keep failed trials/parameter search budget, not only winning reports.

## Confluence and performance

Classify trend/range causally first; use compatible families. M5 sets direction; M1 times entry. Similar strategies in one group get ONE vote, not false confidence from five EMA variants. Independent-group agreements increase score; define abstention/conflict/time alignment, fixed parameters and minimum groups. Ablate each group to establish incremental value after costs. No adding retrospective patterns from final period.

Startup history warmup before signals, scan from first usable tick. FAST aims for a first qualifying trade under60s; STRICT waits for higher score. Neither forces an entry nor trades excessive spread. Backtest both, record first-signal/fill latency distribution and no-trade rate, not guarantee60s. No every-tick external model dependency or institutional HFT claim.

## Management/risk

Every order has broker-valid swing/ATR SL. Risk <=0.5% equity per entry; aggregate exposure, free margin, symbol steps, minimums and broker limits. No martingale/grid/adding losers. Daily loss cap, losing-streak pause/cooldown and reliable historical/live news/session filters (unknown availability fails or explicitly excludes those experiments). Compare TP, partial close, break-even, monotone trailing and time exits under realistic costs; avoid retrospective optimum. Stop is not guaranteed cancellation/flatten of an in-flight order; never hide unknown execution state.

## Proof and holdouts

Actual lawful bid/ask ticks: gold2015+, Bitcoin2017+, and NASDAQ coverage established from a lawful source before testing. Broker settings + spread/slippage/delay/swap/commission; no fabricated ticks or borrowing gold contract/commission for Bitcoin or NASDAQ. Build/develop through2021, validate2022–23, then freeze and run2024–26 once. Current year2026 incomplete as of request; label partial data, never claim complete final test early.

Requested gates: profit factor>=1.2; mark-to-market max drawdown<15%; at least300 trades; positive net after costs and still positive with double slippage. Report win rate, net profit, DD, streak, average win/loss, fees and data coverage. If fail, say FAIL; no selection of only convenient years/assets. Per-symbol, per-mode and combined-portfolio results must be distinguished. Stage1 only has single-symbol simulation, not correlation-aware combined portfolio acceptance. Freeze final data/parameters; no repeated tuning on held-out2024–26. Synthetic unit tests do not establish any gate. Forward-demo broker calibration required before considering live funds.

## Personal/prop section (later)

User picks PERSONAL or PROP FIRM. Read actual balance/equity from existing verified MT5 reports, not editable fake balances. Prop UI clean, free/unlimited website access as requested, no payments activation.

Account programs:1-step,2-step (phase1/phase2),3-step,instant-funded,custom. User supplies starting size, daily loss, max drawdown static/trailing (define balance-vs-equity basis and trailing floor), reset time/timezone/DST, profit target, minimum trading days, news/weekend restrictions and minimum hold time. Calculate remaining room and block new exposure at80% of ANY supplied loss limit; existing position response must be explicitly defined with truthful execution acknowledgements. Profit target/min-days tracking doesn't override loss rules. Firm-specific supplied terms, not presumed "HFT allowed". HFT/tick-signal families OFF unless firm explicitly permits; missing or ambiguous rules block that mode. No universal prop-compliance guarantee.

## Preservation / operator burden

Keep the working website/login/admin/member design and current MT5-to-website connection. The owner has excluded Windows VPS use. No secrets in source/chat/results. Offline research cannot prove a demo trade; no autonomous/live activation in Stage1. No further beginner installation requests just to compensate for incomplete research/software. Record the next external dataset/cost requirement plainly, then stop for approval before the next stage.
