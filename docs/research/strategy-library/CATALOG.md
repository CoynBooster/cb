# Coyn Booster Strategy Library & Independent-Family Confluence Design

**Status:** Research & strategy catalog complete. All 31 uploaded strategy originals (30 PDFs + 1 DOCX, ~155 MB) are archived privately in Google Drive (`Coyn Booster Strategy Library`) with verified SHA256 hashes in [catalog.json](catalog.json). Raw PDFs are intentionally kept out of Git history.

**Important boundaries:**
- **Zero AI API credits:** Every executable rule in `research/scalping/confluence.py` is 100% deterministic Python price-action logic.
- **No EMA fallback:** The temporary EMA9/21 + RSI14 rule is not used in this confluence engine.
- **Not yet wired to live or demo execution:** Per staged validation gates (`AGENTS.md` and `research/scalping/README.md`), this module must pass multi-year out-of-sample, cost-aware backtesting (including double slippage) before demo execution wiring. No profitability, win-rate, or HFT speed claim is made.
- **Single-order bounded execution only:** No martingale, grid, loser-averaging, or unchecked pending-order stacking.

## Private Original Archive (Google Drive)

- Folder: **Coyn Booster Strategy Library**
- Link: https://drive.google.com/drive/folders/1psIb7BwL_6_E4Q6o7uXR5M9zZuRnf0kx
- Machine-readable provenance index (file IDs, direct links, sizes, page counts, SHA256): [catalog.json](catalog.json)

## Why 6 Independent Evidence Families (Instead of 31 Raw Votes)

Many of the 31 uploaded PDFs teach overlapping Smart Money Concepts / ICT / Liquidity vocabulary (for example, *Vertex Free Playbook* and *Vertex Trade Story*, or multiple SMC/Market Structure introductions). Giving each PDF an equal vote would double-count correlated ideas and create false confidence.

Instead, all 31 sources are grouped into **6 independent executable evidence families** plus **2 reference/deferred groups**:

| # | Family ID | Family Name | Core Deterministic Rule (Closed M5/M1 Bars) | Primary Sources |
|---|-----------|-------------|----------------------------------------------|-----------------|
| 1 | `market_structure` | Market Structure & BOS/CHoCH | 3-bar fractal swings; candle-body close beyond prior swing high/low (wicks alone do not count as BOS); protected swing invalidation; 50% dealing-range premium/discount filter. | Market Structure (Basic), Market Structure (RefinedFX), ICT Advance Structure, Vertex Playbook, Vertex Trade Story, WWA, Smart Money Concept PDF |
| 2 | `liquidity_sweep` | Liquidity Sweep & Stop-Run Reversal | Wick sweeps beyond a prior fractal high/low and candle body closes back inside the swept level (stop-hunt rejection). | Candace NQ Liquidity Sweep, Marco Trades Liquidity Playbook, Liquidity by Trader Zed, Understanding Liquidity, Abraham Perez, AMD, Eagle Way |
| 3 | `order_block_sd` | Order Block, FVG & Supply/Demand Zone | Last opposing candle before an impulsive displacement (OB / S&D zone) or 3-bar Fair Value Gap (FVG) tapped and confirmed by a directional close; invalidated if body closes through zone. | Tradable Order Blocks, Mangoe Supply & Demand (LSD), FREE S/D, ICT Snipers, SMART MONEY CONCEPT (MAPS), Smart Money Entry Types, Alchemist MSNR |
| 4 | `break_retest_crt` | Break & Retest / Candle Range (CRT) | M5 candle-range sweep-and-close-inside (CRT) or clean breakout of a prior swing level followed by a retest and directional confirmation close. | Break and Retest Trading Strategy, Carles Cluti Candle Range Trading Strategy |
| 5 | `failure_wave_momentum` | Failure Wave & Momentum Impulse | Corrective pullback of at least 2 M1 candles (single-candle pullbacks rejected per Rajan Dhall p.9) taking longer than the preceding impulse (Momentum p.2), followed by resumption close. | Rajan Dhall Nasdaq Open Failure Wave, Momentum (RefinedFX), Ali Crooks Trendline Break Pocket Playbook |
| 6 | `measured_move_ote` | Measured Move & OTE (50%–79% Retracement) | Pullback into the 50%–79% Optimal Trade Entry (OTE) discount/premium zone of the active M5 impulse leg, projecting measured-move / external-liquidity target. | Trader Mayne Structure & OTE, Marci Silfrain Measured Move, Fibo + AMD, ICT Snipers (OTE 62%–79%) |

### Non-Voting Reference / Deferred Sources

- **`methodology_validation`** — *Andrea Unger — Mechanical & Automated Trading Strategy Development*: Used as our testing discipline (out-of-sample splits, spread/commission/slippage modeling, avoiding over-optimization), not as a directional vote.
- **`cross_asset_smt`** — *Trader Kane — SMT Divergence*: Requires synchronized ticks from two correlated instruments (e.g., NQ and ES). Deferred until the research engine supports dual-symbol feeds.
- **Scanned / low-text sources reviewed visually:**
  - *Abraham Perez — Nasdaq ICT & Order Flow Scalping Strategy* (24 pages): Visually inspected; Bookmap futures order-flow confirmation is unavailable on standard MT5 CFD feeds, while the IFVG / Break-and-Retest / two-loss-day rules are captured in Families 2–4.
  - *Fibo + AMD* (6 pages, Thai image scan): Visually inspected; Fib manipulation levels (`-0.23`, `-0.27`, `-0.30`) and extension ratios (`1.55`, `1.65`, `3.09`, `3.19`) are documented in `catalog.json`.

## Majority Confluence Decision Rule (`research/scalping/confluence.py`)

On each newly closed M1 bar (with no lookahead and no unfinished-candle peeking):
1. **M5 Higher-Timeframe Bias:** Evaluate closed M5 fractal market structure (`BUY`, `SELL`, or `NEUTRAL`).
2. **Independent Family Voting:** Run all 6 families independently; each returns `BUY`, `SELL`, or `NEUTRAL` plus a concise structural reason.
3. **Majority Confluence Gate:**
   - Default `min_agreeing_families = 3` (out of 6), with `max_opposing_families = 0` (or configurable strict majority).
   - Must align with M5 bias when `require_m5_bias = True` (default).
4. **Structural Stop & Target:**
   - Stop distance anchored to the recent structural invalidation swing + buffer (bounded by min/max ATR multiples so stops are never zero or absurdly wide).
   - Target distance enforces minimum Risk:Reward (`min_rr = 1.5`, configurable to `2.0`), capped by realistic spread+commission-to-target cost guard.
5. **Single Market-Entry Signal:** Emits `Signal(side, stop_distance, target_distance, strategy_id)` for `research.scalping.engine.simulate` and `research.scalping.study.run_study`.
