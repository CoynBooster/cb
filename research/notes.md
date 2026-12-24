# Research Notes: Evidence-Based HFT-Style Scalping Plan

**Status:** cross-checking
**Depth:** Quick

## Plan

- **Question:** What demo-only multi-asset scalping design is supported by the submitted clips, Coyn Booster PDFs, and reliable technical sources?
- **Scope:** Review all 12 submitted clips, relevant site and attached strategy PDFs, current app/research limits, and technical sources for XAUUSD, NASDAQ CFDs, and BTC.
- **Audience:** Coyn Booster owner; explain decisions in plain language with actionable build order.
- **Deliverable:** Evidence-based mechanics audit and staged design plan; no profitability claims, paid data purchases, live activation, or code changes in this research phase.

## Focus Areas

| # | Area | Status | Sources |
|---|---|---|---|
| 1 | Video mechanics and limits | reviewed | 12 submitted clips; Gemini summary |
| 2 | PDF strategy evidence | partial review | 16 website PDFs; prior uploaded research PDFs |
| 3 | Execution cadence, broker data, and safeguards | blocked | Coyn Booster requirements; external research tool returned 402 |

## Coverage Checklist

- [ ] Separate visible video behavior from unverifiable profit claims and account context.
- [ ] Identify video mechanics worth studying and behaviors the simulator must reject.
- [ ] Compare tick, M1, M5, and hybrid cadence against the actual data/execution architecture.
- [ ] Identify what exact broker contract, margin, costs, and data are needed for each asset.
- [ ] Select a small set of PDF-derived strategy candidates without inventing missing rules.
- [ ] State the current project gate, real-data blockers, and safe next build step.

## Findings Log

_[@key] markers reference sources in research/sources.json; they become numbered citations in the final report._

### Video mechanics and limits

- Reviewed representative frames at roughly 10-second intervals across all 12 submitted clips (about 42 seconds to 3 minutes 49 seconds each). The clips show staged/edited social-media footage of open XAUUSDm baskets, rapidly changing displayed P&L, rising lot sizes, and several distinct account/UI designs. The footage does not establish unedited timing, deposits/withdrawals, ownership, full trade history, or broker-verified returns.
- At least one clip visibly shows negative free margin / stressed margin level; another depicts a bot setup with a target and speed selector; another shows a bulk-close menu. These are observable UI examples, not evidence of safe execution or profitability.
- The Gemini summary's figures are plausible visual descriptions of some displayed frames, but the total balance-growth claims are not independently verifiable from these clips.
- One clip exposes a readable broker account identifier; blur account information before reposting it publicly.

### PDF strategy evidence

- The website contains 16 strategy PDFs. The reviewed examples describe Candle Range Theory as a liquidity sweep followed by confirmation or lower-timeframe structure shift and retest; it does not specify test-ready numeric thresholds.
- The site's Structure First and Price Order Delivery documents use discretionary structure, supply/demand zones, and multi-timeframe observation; their descriptions do not provide a complete deterministic entry/exit/position-sizing schema.
- FSTRADERS combines ICT concepts, sessions, Fibonacci retracements, and Power of Three; it recommends demo practice and discusses 2% risk, but its chart examples and assertions do not prove an executable strategy's expectancy.
- OnePatternOneMillion is described for Deriv volatility indices, not these requested CFDs; it explicitly discusses risking 30% of an account and adding positions. That sizing is not suitable as a default and should not be copied into the bot.
- Existing HFT PDF review (`docs/research/hft/README.md`) already finds that the academic/order-book PDFs do not provide a validated Exness CFD algorithm, and the sample MQL5 EMA PDF has no credible performance evidence.

### Execution cadence, broker data, and safeguards

- Current project scope requires data/backtester → exact strategies → independent confluence → demo bot → prop settings, with owner approval after each stage. Stage 1 has a small January 2023 recorded-gold sample only; it reports zero trades at $10 and a loss at $500. Multi-year Gold/BTC evidence is incomplete; there is no established NASDAQ historical study. The offline pipeline now accepts canonical NASDAQ as a research label, but no NASDAQ quotes or broker alias have been verified.
- External web research attempts returned HTTP 402 for all search and fetch calls. No external claims or source pages were saved; current web evidence remains unavailable rather than inferred.

## Conflicts & Open Questions

- The clips and Gemini summary present very large account-growth figures; the clips alone cannot establish account ownership, complete time span, deposits/withdrawals, omitted losses, broker statements, or reproducible performance.
- Some recorded screens show margin stress. Screenshots cannot prove the broker would permit further orders or that the clip's execution is a safe template.
- Project instructions require data/backtester → exact strategies → confluence → demo bot → prop, with owner approval after each stage; current multi-year Gold/BTC research is incomplete and NASDAQ research is not established.

## Gaps

- Need source-level confirmation of strategy rules; marketing/demo clips do not disclose executable parameters.
- Need lawful, timestamped bid/ask data and symbol-specific historical costs/specs before multi-asset performance can be evaluated.
- Need official current documentation for the chosen Tickwire/broker feed, rate limits, and account margin telemetry before setting any speed or order cadence.
- Need external research access to retrieve and verify source pages; no web research result was available in this run.
