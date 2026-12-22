# Stage 1 foundation report — historical snapshot

**Update:** a recorded gold January2023 sample has now run. See [actual results](research/recorded-gold-sample/REPORT.md), including zero trades for$10 and losses for$500. Earlier no-data statements below describe the initial foundation status, not the newest run. Multi-year/BTC acceptance remains incomplete.

**Stage 1 data-source check (2026-12-22):** the owner approved continuing Stage 1. This workspace currently contains no multi-year market tick CSV/CSV.GZ/Parquet files; the January 2023 gold sample remains the only recorded-price run. Dukascopy's public browser widget exports one side (BID or ASK) as OHLCV rather than paired millisecond bid/ask ticks, its separate S3 history requires AWS Requester Pays credentials (not configured or charged), and MT5 `copy_ticks_range` requires the local Windows terminal. Stage 1 remains blocked on a licensed multi-year tick dataset and verified historical cost scenarios.

## Latest owner mandate

XAUUSD from 2015 and BTCUSD from 2017, M1/M5, deterministic rules (NO AI API key for trade decisions). Stages must run in order: data/backtester, strategies, independent confluence, demo bot, prop section; show results and wait for OK at every stage. Current work is **Stage1 only**, not 200 strategies or complete robot. Full requested future scope: [SCALPING-ACCEPTANCE-SPEC.md](SCALPING-ACCEPTANCE-SPEC.md). Full instructions: [research/scalping/README.md](../research/scalping/README.md).

## Implemented and exercised

- Streaming strict local bid/ask ticks, hash-pinned provenance, no synthetic market-data downloads, no interpolated gaps. UTC/year/spread/gap audit, bounded closed M1/M5 bars.
- Offline execution simulator: next eligible tick after delay, executable bid/ask, explicit grid/adverse slippage each side, separate round-trip commission, margin/risk <=0.5%, SL/TP/time/gap/end exits, dated swap costs. Daily loss gate/streak pause/cooldown. No martingale/grid/adding to losses. Single-symbol/position USD-CFD scenarios only.
- Metrics with equity drawdown, net/gross/fees/swaps, trade count, win rate, profit factor, streak and holding period; doubles slippage in paired studies.
- Chronological 2015/2017–2021 development, 2022–2023 validation, 2024–2026 locked final. A once-only local reservation prevents accidental repeated final-study runs even after failure. Not a tamper-proof ledger. Final gates exactly require PF>=1.2, DD<15%, 300+ trades, net positive including at double slippage. No synthetic/partial/unreviewed run qualifies; undefined PF is never auto-PASS.
- Optional read-only daily MT5 exporter, matching logged-in demo required, no password/token/secret read or order API. Historical data/specification availability not assumed. Export program has not run on owner's Windows VPS; fakes exercise API/UTC/dedup/error/provenance path.
- Unknown BTC costs and historical margin/slippage/swap deliberately blank; unknown cost/spec rejects. Current user-reported gold commission7 preserved only as explicitly dated input, not historical evidence or copied to BTC.

## Engineering verification — NOT trading results

Research tests use only inline SYNTHETIC fixtures, including a gross-profit/net-loss case, 90%-win negative-expectancy example, exact fill arithmetic, adverse gaps, fee/SL/TP/latency, swap failure/success, risk/margin/spread/daily/streak gates, M1/M5 completion, data tamper/duplicates/order, final lock and split boundaries. Existing website/worker regression suite and workspace builds are run independently. **26 research tests, 106 TypeScript tests and 67 existing worker Python tests PASS.** Full workspace typechecks/build, built-server routing/auth/social asset checks and isolated-preview SSR/API-boundary smoke PASS. CLI exercised with two explicitly synthetic ticks and outputs profitability NOT_TESTED. No actual provider or broker order is made by the tests.

There is intentionally NO historic profit factor, win rate, drawdown or trades table here: no real multi-year dataset has been acquired, no Stage2 strategy is defined for this new library, no performance result is available. Synthetic engineering fixtures are not backtests supporting profitability.

## Blockers — Stage1 is NOT empirically complete

1. Genuine tick history: repo contains none. Need lawful export/download with source rights, Gold2015+ / BTC2017+, bid+ask millisecond timestamps and actual coverage. Official Dukascopy export and MT5 documentation investigated; no downloads, purchases or paid cloud account created. Research examples are templates, NOT real prices. Do not consume final holdout in exploratory strategy tuning.
2. Historical costs/contracts: recent USD RawSpread gold commission is owner-reported7/lot round-trip. Broker-specific BTC commission/margin/grid/contract must be read separately. Current balance/leverage/tick specs cannot reconstruct 2015–2026 conditions. No current broker config is imported as fact across those years. Need spread from data plus explicit conservative historical slippage/delay/rollover schedules and account-currency conversion (USD only in first version).
3. Calendar quality: distinguish holidays/session/weekends from missing feeds, verify provider-to-Exness symbol/volume meaning, confirm UTC/DST and swap charging. Tick volume is a proxy, not true exchange-wide profile.
4. Full final year: at 2026-12-21 request, 2026 is incomplete. Never claim a full2024–2026 run or numerical PASS. Explicit coverage boundaries/review and retrieval date enforce incomplete classification.
5. Broker/strategy acceptance: no queue/market-impact/partial-fill model, no historical dynamic-margin engine, no partial-close/BE/trailing/news variants yet. These belong to later reviewed stages. Synthetic fill assumption is not an observed execution report.

## What was preserved

Based on actual main merge373b60e (PR4). Website/member/admin/Supabase, working Render deployment, MQ5 monitor, outbound worker, Windows state/commission/key/token untouched. No host mutations, deployment, RLS/schema changes, VPS installation or trade commands. New local research data/output folders ignored in Git. Existing approved source remains available; new code is isolated under research/scalping.

## Next gate

Show owner this evidence/blocker report. Do not continue to Stage2/3/4/5 without OK; do not claim the earlier merged scan session is a proven strategy. No additional UI revisions or repeated beginner installation to substitute for missing historical data. The next work is acquiring/validating real development data and cost scenarios, then Stage2 with explicit approval—not inventing 200 rules or switching on live funds.
