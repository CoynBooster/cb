# Stage 1 — offline tick data and backtester

**Status: engineering foundation implemented; a real recorded-gold January2023 sample now completed ([results](../../docs/research/recorded-gold-sample/REPORT.md)). One M1 IFVG/liquidity-sweep research candidate exists in `ifvg_candidate.py` and has synthetic logic tests only; it has no historical performance result and is not connected to the worker. Multi-year Gold, NASDAQ, and BTC performance remains incomplete. No strategy is qualified for demo or live use. No model/API key, terminal connection or broker order in engine/data/study modules.** The optional `export_mt5.py` is deliberately read-only and separate from engine execution.

Owner's latest requested stage order supersedes earlier AI decision requirements:
1. Data and backtester → show results, wait for OK.
2. Exact strategies (up to 200 is a ceiling, not a requirement to pad correlated rules).
3. Independent-group confluence, regime filter, M5 direction/M1 entry; ablation tests.
4. Demo bot, FAST/STRICT comparison; no fabricated sub-60-second entry guarantee.
5. PERSONAL/PROP settings and rule enforcement.

Full future-stage requirements are preserved in [docs/SCALPING-ACCEPTANCE-SPEC.md](../../docs/SCALPING-ACCEPTANCE-SPEC.md), including all requested strategy families, FAST/STRICT and prop rules. The owner explicitly authorized the focused Admin strategy-controls work and one research-only IFVG candidate. This does not complete the full Stage 2 evidence gate or authorize demo activation. No AI API key for trade decisions; no live trading until separately authorized. The website/worker source changes are not deployed, and the IFVG candidate is not wired to the worker. The previously merged bounded scan remains independent and is NOT backtest-qualified by these unit tests.

## Real data, never invented

Canonical per-symbol manifest in `examples/manifest.template.json`; one or more ordered local `.csv` / `.csv.gz` shards, each SHA256-pinned. Strict header:

```csv
time_ms,bid,ask
```

Optional fourth column `tick_volume` is provider activity only, NOT consolidated gold/NASDAQ/Bitcoin exchange volume, aggressor direction or a true volume profile. UTC integer milliseconds; positive finite bid/ask; ask >= bid; no sorting/deduplication/interpolation. Nondecreasing times support different quotes at the same millisecond. Exact duplicate rows/out-of-order shards cause errors. Empty data fails, not an empty profitable report. Provenance requires actual source/link/retrieval UTC date/usage rights and an explicit synthetic flag. Source labels/human reviews are attestations, not independently authenticated provenance.

Auditor streams input, checks hashes, reports ticks per year, average/max spread, gaps >60s and max gap. Gaps can be market closures OR missing history; output does not falsely call these corrupt or complete. Calendar/session quality review is still required. Data import does not guarantee all required years or suitable liquidity.

Provider routes investigated (not downloaded):
- Dukascopy official historical export exposes bid, ask, volume: https://www.dukascopy.com/api/data/get/historical-data-export . Verify instrument availability, coverage, rights and non-FX price scaling before conversion. Do not reuse guessed XAUUSD/NASDAQ/BTC scaling. Different broker feed is not Exness execution history.
- Official MT5 `copy_ticks_range`: https://www.mql5.com/en/docs/python_metatrader5/mt5copyticksrange_py . UTC datetimes required. Availability is limited by actual broker/terminal history, NOT guaranteed back to 2015/2017.
- Dukascopy's separate S3 route is Requester Pays; no AWS account/cost approval was supplied. No paid downloads or external registration performed: https://wiki.dukascopy.com/en/development/data-export . Never silently charge owner or treat unavailable archives as zero ticks for profitability.

No historical XAUUSD/NASDAQ/BTC tick files were found in the source repository. The reader/exporter accepts NASDAQ as a canonical research label and preserves the exact terminal symbol separately; this does not validate a `USTEC`, `NAS100`, or `US100` alias. Raw data/results are intentionally excluded from Git via `/research-data/` and `/research-results/`; do not commit private MT5 exports/credentials. No fake market data checked in. Inline tests are named SYNTHETIC.

## Historical Windows data exporter (outside current owner scope)

The owner has clarified that the Windows VPS is not part of the current plan. Keep this read-only exporter as a developer utility only; do not ask the owner to run it or use it as the current data route. The current chart-monitor connection reports account/position/trade telemetry, not historical bid/ask ticks. Any other market-data provider must be verified before use.

A developer/operator can run this utility from repository root using an MT5 Python environment, logged into the same bound demo account. It makes no order/modify/login API calls. Config read fields are `TERMINAL_PATH`, `LOGIN`, `SERVER`; no secret XML is opened. Account number/password/token are not written into the dataset.

```powershell
python -m research.scalping.export_mt5 --config "$env:LOCALAPPDATA\CoynBoosterOutbound\config.json" --symbol XAUUSD --canonical XAUUSD --from-utc 2015-01-01T00:00:00Z --until-utc 2022-01-01T00:00:00Z --out research-data\gold-development
```

For NASDAQ research, pass `--canonical NASDAQ` and the exact symbol already visible in the logged-in terminal; this label does not guess whether the broker calls it USTEC, NAS100, or US100. This is a developer command, not another required beginner installation step. Use worker virtualenv's Python where MetaTrader5 is installed. Exporting many years can be slow; first validate an explicit small DEVELOPMENT sample, never use final holdout to tune import/strategy thresholds. Output directory must be NEW to prevent data overwrite. Daily chunks, half-open ranges avoid inclusive end duplicates. Failed request or empty/invalid export yields no accepted manifest; preserve partial directory for diagnosis. Broker returning empty dates is recorded without inventing prices; there is no retry that fabricates ticks. A manifest with current contract reference does not establish historical margin/fees. Exact symbol and USD specs for Gold, NASDAQ, and BTC must be inspected separately; no Exness API/AI key used.

Audit exported ticks (no broker access):

```sh
python -m research.scalping research-data/gold-development/manifest.json --out research-results/gold-audit.json
```

Create the results folder first. No network/terminal operations in this command. `examples/cost-scenario.template.json` has intentional unknowns: null costs/specs reject evaluation. Owner-reported present gold commission $7 round trip / lot is recorded as a present-account input, not asserted for historic years, NASDAQ, or BTC. Account snapshots contain no measured historic slippage, swap or contract/margin schedule; those remain blockers.

## Execution model and deliberate limitations

`engine.simulate(ticks, decide, contract, policy, swaps)` accepts a deterministic callback. The single IFVG candidate is a research prototype, not a selectable library or an approved strategy. A callback receives current tick and only completed M1/M5 BID bars, bounded to last1000 each. No artificial candle gap fill or ending unfinished-bar emission. No static method can prove a malicious/local callback doesn't access outside files/future data: strategy code review plus streaming/no-lookahead tests required.

- One pending signal/position; risk >0 to <=0.5% of current equity, rounded DOWN to lot step, margin bounds, no forcing minimum lot. USD linear-CFD, constant contract/margin **scenario**, not universal broker reconstruction.
- Market entry at next observed eligible tick after modeled latency, BUY ask / SELL bid, adverse absolute-price slippage each side; no same-tick manufactured fill. Spread gate at decision AND fill. SL/TP are signal distances anchored to the execution reference quote; slippage makes realized fill differ. Minimum stops checked; explicit price tick size rounds stops/targets to broker grid and fills adversely. Sizing includes rounding allowance. Time exit uses first observed tick after deadline. Gap/stop closes at observed executable quote, not a guaranteed stop price. TP caps favorable gap benefit, with adverse slippage scenario.
- Commission split opening/closing; actual bid/ask spread already in P&L, not charged twice. Equity drawdown includes liquidation/closing-fee estimates, mark-to-market before exits and forced end-of-data flatten. Price/fee/slippage/margin must use explicit matching USD units; non-USD accounts rejected. Swap charged only with explicit signed dated USD/lot schedule for every rollover crossed. Broker timing/DST/triple days must be translated; missing schedule fails, not implicit free overnight positions.
- Daily equity-loss gate new entries, daily loss-streak pause and cooldown. Day anchors UTC with streak reset on next UTC date. These are research conventions, not a prop-firm implementation. Existing positions still take protective/time/gap exits. No martingale/grid/averaging. Historical news/session filters, partial fills/queue depth/liquidity impact, variable historical contracts, partial close/break-even/trailing variants require later stages; not claimed complete. Engine timers are scenarios, not observed broker speed.
- Streaming ticks and bounded bar/equity state; closed-trade list still held in memory. No benchmark for decades of ticks performed; large runs may require chunked ledger output/performance engineering.

## Reproducibility and splits

`study.run_study` is Stage2's library interface. Provide fresh strategy factory, explicit code SHA256, manifest/cost scenario, study ID and local ledger. Dataset/config/strategy fingerprints accompany results. Strategies are reviewed local code, not uploaded executable expressions. No parameter optimizer ships here.

- Development: 2015–2021 gold; 2017–2021 Bitcoin.
- NASDAQ: use split dates only after lawful source coverage is inspected; no history range is presumed.
- Validation: 2022–2023.
- Final: 2024–2026, end exclusive 2027-01-01 UTC. **2026 is not yet complete at the request date; no full-period pass can be claimed.** Any to-date run must be labelled partial and should not consume the once-only final test casually.
- Evaluation streams warmup from earlier data without trading before split. Starts flat, no carried training position into holdout. Audit metrics restricted to selected split, not future periods. Source-file hashes may be checked without strategy evaluation across all shards.
- Final requires explicit `allow_final=True` and exclusive write-once reservation per study/symbol. Baseline and DOUBLE SLIPPAGE execute together with fresh strategy instances. Failed/interrupted final runs retain reservation. This is a local accidental-retest guard; copying/deleting ledger or choosing another study ID can bypass it, so freeze/retain external study review records. Cannot promise tamper-proof prevention of researcher overfitting.
- Numerical gates: PF >=1.2, max equity DD <15%, >=300 trades, positive net after all modeled costs, positive net with double slippage. PF with no losses is null/undefined (never Infinity/automatic pass). Report win rate, profit, DD, streak, fee/swap totals and holdings. No forced 90–95% win-rate target.
- Synthetic/partial/unreviewed coverage or nonfinal split never qualifies. Even `MEETS_NUMERICAL_THRESHOLDS_ONLY` is not proof of profitability/causality or permission to activate live funds. Coverage review needs calendar/quality assessment and explicit `reviewed_from_utc` / `reviewed_until_utc` boundaries, not just first/last timestamps. Retrieval time must be after the requested end; a partial current year cannot qualify.

## Tests

```sh
python -m unittest discover -s research/scalping/tests -v
```

All fixtures are synthetic and identified as such. Existing worker tests and website tests/build are separate regressions, NOT historical profitability evidence. This change requires no deployment, database migration, VPS reinstall, token rotation or AI provider.

Stage 1 is **not empirically complete** until actual datasets and historical cost assumptions are supplied/validated. Report that blocker and wait for owner approval before Stage2. Do not silently launch the merged scanning bot as a substitute for research.

## Completed recorded-price sample

`run_recorded_sample.py` reuses the unchanged existing candidate on four pinned January2023 source weeks, all four fixed deposit/slippage cases reported. See linked report/JSON/ledger. Prices are historical recorded quotes; fills are simulated, not actual Exness demo orders. $10 no affordable entry; $500 reference loses. Engine SL-inside-spread and TP-overshoot drawdown fixes are regression-tested before all reported final replays. No tuning or final2024–26 replay. Earlier no-acquisition paragraphs document foundation status and are superseded for this sample only.
