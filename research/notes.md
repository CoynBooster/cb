# Research Notes: Evidence-Based HFT-Style Scalping Plan

**Status:** researching
**Depth:** Quick

## Plan

- **Question:** What demo-only multi-asset scalping design is supported by the submitted clips, Coyn Booster PDFs, and reliable technical sources?
- **Scope:** Review all 12 submitted clips, relevant site and attached strategy PDFs, current app/research limits, and technical sources for XAUUSD, NASDAQ CFDs, and BTC.
- **Audience:** Coyn Booster owner; explain decisions in plain language with actionable build order.
- **Deliverable:** Evidence-based mechanics audit and staged design plan; no profitability claims, paid data purchases, live activation, or code changes in this research phase.

## Focus Areas

| # | Area | Status | Sources |
|---|---|---|---|
| 1 | Video mechanics and limits | in progress | 12 submitted clips; Gemini summary |
| 2 | PDF strategy evidence | pending | 16 website PDFs; prior uploaded research PDFs |
| 3 | Execution cadence, broker data, and safeguards | pending | Coyn Booster requirements; official technical sources |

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

- Reviewed representative frames across all 12 submitted video files; several clips show stacked XAUUSDm positions, rapidly changing P&L, and aggressive lot increases. Full broker records and continuous unedited execution are not available. [Video evidence is user-supplied, not an external source.]
- The Gemini summary's three examples appear consistent with the visual themes, but exact claimed growth and some timestamped amounts still require direct frame-level confirmation.

### PDF strategy evidence

[To be filled after inspecting relevant PDFs and provenance.]

### Execution cadence, broker data, and safeguards

[To be filled after checking project constraints and external technical sources.]

## Conflicts & Open Questions

- The clips and Gemini summary present very large account-growth figures; the clips alone cannot establish account ownership, complete time span, deposits/withdrawals, omitted losses, broker statements, or reproducible performance.
- Some recorded screens show margin stress. Screenshots cannot prove the broker would permit further orders or that the clip's execution is a safe template.
- Project instructions require data/backtester → exact strategies → confluence → demo bot → prop, with owner approval after each stage; current multi-year Gold/BTC research is incomplete and NASDAQ research is not established.

## Gaps

- Need source-level confirmation of strategy rules; marketing/demo clips do not disclose executable parameters.
- Need lawful, timestamped bid/ask data and symbol-specific historical costs/specs before multi-asset performance can be evaluated.
- Need official current documentation for the chosen Tickwire/broker feed, rate limits, and account margin telemetry before setting any speed or order cadence.
