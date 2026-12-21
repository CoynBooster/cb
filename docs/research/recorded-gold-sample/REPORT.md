# Recorded gold tick sample — actual completed offline test

## Bottom line

**The existing candidate was NOT profitable under this sample's cost assumptions. No improved strategy, parameter search or fabricated growth was substituted.** $10 could not take a risk-compliant minimum-size trade; the $500 reference lost money. This does not establish all strategies fail or that these are actual Exness account results.

This is a backtest using **recorded market prices and simulated executions**. No live/demo broker account was opened, managed or traded. Historical backtesting cannot produce genuine broker tickets; a broker demo forward test is different. No AI API/provider used. No website/VPS/token changes, no risk bypass to create a trade.

## Fixed input / source

- Dataset: https://github.com/Touhid-HZ/xauusd-tick-data-2023
- Pinned source commit: `cb5bc39ec690ea3eea6f78fc89fb345245b0a2e5`.
- Source describes a decoded Dukascopy bid/ask feed. This was acquired as a third-party recorded-price compilation, not independently re-downloaded/attested from the bank. Schema/time/order/quotes validated on every replay; hashes retained. Original provider data rights are not equated with the repository's MIT packaging license; raw prices are NOT republished here.
- First FOUR chronological files selected BEFORE results: w01,w02,w03,w04; no best-week picking. **3,304,222 ticks per scenario**, first `2023-01-02T23:00:04.270Z`, last `2023-01-27T21:59:50.341Z`. No crossed/zero/nonfinite/backward rows observed, no consecutive exact-repeat/source-duplicate or same-millisecond updates in this selected sample. Largest gap176405301ms spans a nontrading weekend; gaps were not interpolated. This isn't proof of perfect data coverage outside this sample.
- 2024 repository downloaded but NO strategy replay performed on it. Final2024–26 holdout was not used. This is a partial validation-period exploratory sample, NOT development2020–21, complete2022–23 validation or the locked final result. Findings cannot be used to tune on validation and then call that same sample independent final evidence.

## Rules/costs fixed before replay

Existing unchanged `workers/mt5-monitor/demo_scalper.py` M1 closed10-bar breakout, EMA9/21 alignment, RSI14 BUY50–80/SELL20–50, 60+ gap-free candles; ATR14 stop1.5ATR, target1.5x stop. Require spread+commission<=20% of target cost. The adapter evaluates once per newly closed M1 bar, 07:00–19:59 UTC entry window, maximum5min hold, one position. No M5 trend filter added; these are baseline existing rules, NOT the requested full confluence/library. No historical news calendar available; UTC hours are not claimed as news protection. Close by observed stop/TP/time/gap/end rules; no overnight holdings occurred, swap total0 is not an invented overnight fee.

Explicit **scenario** specifications: USD linear gold CFD100oz/lot, minimum/step0.01lot, grid0.01USD/oz, $1000 margin per lot assumed, $7 round-trip commission/lot based on user's current RawSpread statement; neither historical contract/margin nor exact Exness quotes verified. Actual recorded Dukascopy bid/ask spreads retained; not replaced with zero or advertised RawSpread spread. Max spread0.30USD/oz, delay250ms, adverse slippage0.05USD/oz EACH side (stress0.10), max0.5% risk/entry, daily2% loss gate, pause after3 losses within UTC day, cooldown60s, >60s data gap blocks/closes. Original loss/protection checks retained. At$10 the risk ceiling is$0.05 while commission on minimum0.01lot alone is$0.07 under this scenario. High leverage cannot erase that cost.

## Results (USD)

Winning/loss totals below sum individual NET trade results (fees included), not gross-before-fee profit. Final cash is reconciled to initial cash plus ledger net P&L; double-slippage can change eligible trades/size/trajectory.

| Scenario | Deposit | Trades | Winning trade net total | Losing trade net total | Net P&L | Final balance | Win rate % | Profit factor | Max equity DD |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| USD10_slippage_x1 | $10.00 | 0 (0W/0L) | $0.00 | $0.00 | $0.00 | $10.00 | N/A | N/A | 0.000% |
| USD10_slippage_x2 | $10.00 | 0 (0W/0L) | $0.00 | $0.00 | $0.00 | $10.00 | N/A | N/A | 0.000% |
| USD500_slippage_x1 | $500.00 | 26 (8W/18L) | $5.97 | $19.71 | $-13.74 | $486.26 | 30.76923076923077 | 0.30289193302889666 | 3.501% |
| USD500_slippage_x2 | $500.00 | 26 (7W/19L) | $5.24 | $21.68 | $-16.44 | $483.56 | 26.923076923076923 | 0.24169741697416036 | 3.980% |

$500 baseline: average winner ~$0.75, average loser ~$1.10, longest cross-day losing streak7, median hold300034ms (~5min), total commission$1.89. Stress longest losing streak7, total commission$1.89. $10 baseline saw283 BUY/SELL candidates after strategy/cost filtering:223 blocked on spread at decision,32 on spread at fill,28 on risk/margin. 0 trades is not a 100% win rate or proof of safety/profitability.

**Requested acceptance not met:** PF<1.2, fewer than300 trades, negative net, stress also negative. Drawdown alone below15% does not rescue failure. The sample is too short/venue-assumption-dependent for a universal strategy verdict. This baseline must NOT be labelled profitable or activated on real funds based on this report.

## Reproduce / evidence

From repository root, clone/acquire the pinned third-party data privately; run:

```sh
python -m research.scalping.run_recorded_sample /PATH/TO/DATA/data/tick --out research-results/recorded-gold-2023-sample.json
```

Runner hard-checks all four source-file hashes; source and engine hashes, exact inputs, audit and all modeled trades in `results.json`; ledger also in `modeled-trades.csv`. No source data or keys embedded. Existing strategy source hash recorded. Three date/coverage and pricing assumptions must be reviewed before interpreting any money figures as broker-representative. No optimizer; four scenarios fixed($10/$500 x baseline/double slippage), all reported without discarding losses. First exploratory run was stopped before a completed result to repair reviewed execution-accounting defects; all reported scenarios rerun on corrected engine. No profitable parameter search performed.

## Corrections and tests

Review caught two simulator defects: an SL could be inside the spread at fill; TP overshoot could create an unrealizable equity peak before capped exit. Fixed both before the reported completed replay and added regressions. Existing engine/source now validate SL/TP against executable exit-side quote and cap TP mark consistently. 32 research tests,106 website TypeScript tests,67 worker tests PASS; no website/worker/MQ5/runtime files changed in this follow-up. New recorded-reader tests use explicitly synthetic engineering fixtures, separately from actual recorded replay. Windows/Exness/demo fills NOT tested by this offline run.

## What remains

**Not done:** Bitcoin historical test/specification, 2020–present$10 growth test, full multi-year acceptance, strategy comparisons/selection, requested up-to200 library, M5 confluence, FAST/STRICT, prop evaluation or continuous autonomous robot. This closes the immediate request to actually run a recorded-price backtest, not the entire original platform plan. Next work requires reviewed dataset/cost inputs and approval for Stage2; don't promise 90–95% accuracy or force trades. Keep current working Render/VPS connection intact.
