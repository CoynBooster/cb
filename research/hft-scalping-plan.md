# Advanced Multi-Asset Scalping — Evidence Review and Build Plan

**Reviewed:** 2026-12-24
**Status:** Preliminary plan; offline research-data support updated, but no trading code or live settings changed
**Evidence boundary:** 12 submitted clips were reviewed at roughly 10-second intervals. The attached Gemini summary and local PDFs were cross-checked against visible examples and current project evidence. External web searches/fetches returned HTTP 402, so this version does not claim current web-source verification.

## 1. Video & Mechanics Audit Summary

The 12 clips show several different MT5-style phone interfaces and social-media edits, not one consistent product or a complete execution record. The recurring visible mechanics are stacked XAUUSDm positions, mixed and rapidly increasing lot sizes, changing floating P&L, and closing groups of positions. One clip shows a setup page with starting/ending balance fields and a speed selector; another shows a bulk-close menu. Some footage shows margin stress, including negative free margin or low margin-level readings.

These clips are useful as **UX and behavior references**, not as performance evidence. The images do not establish account ownership, deposits or withdrawals, omitted losses, complete trade history, continuous timing, broker-confirmed fills, or repeatable returns. The very large growth figures in the Gemini summary therefore remain unverified. A readable broker account identifier appears in one clip; blur it before sharing publicly.

What is worth testing in a demo design:

- A compact setup flow for target balance, speed, symbols, and lot mode.
- A live view of balance, equity, used/free margin, margin level, open basket P&L, and closed profit.
- Fast, explicit controls for closing a profitable position or basket.
- A logged reason for every entry, skipped entry, and exit.

What must not be copied from the clips:

- Increasing lots simply because the balance increased, or using near-full margin.
- Continuing to add exposure when free margin is negative or the broker is near stop-out.
- Treating edited profit screens or social-media claims as a backtest or broker statement.

## 2. Recommended Timeframe & Hybrid Execution Architecture

**Recommended research candidate:** M5 context → completed M1 setup/confirmation → tick-level order and position management, only if the selected broker feed actually supplies fresh ticks and its order path can be measured. Do not calculate the strategy in the browser or call an AI model for every tick. “Every tick” should describe how an already-approved position manager reacts to new quotes, not permission to create a new order on every quote.

This is a testable design, not a claim that it is the fastest or most profitable choice. A tick-only signal is especially sensitive to spread, quote timing, slippage, duplicated events, and feed gaps. M1/M5 bars reduce noise and are easier to replay consistently, but may enter later. Compare the three cadences on the same chronological data and cost assumptions before selecting one.

Asset handling must stay separate:

- **Gold:** exact broker symbol, contract, tick value, volume grid, commission, spread, and sessions must come from the connected demo terminal/feed.
- **NASDAQ:** do not assume `USTEC`, `NAS100`, or `US100` are interchangeable. Resolve the exact offered symbol and contract before any test or order.
- **Bitcoin:** verify whether the instrument is a CFD or another product, its trading calendar, financing/commission, contract, and weekend behavior. Do not reuse gold costs.

The current chart-monitor route reports account/position/history telemetry only. It does not provide the required historical bid/ask data, live strategy tick/M1/M5 feed, or order commands. The owner has explicitly excluded the Windows VPS from the current plan, so do not rely on or change its worker. No speed preset can promise a scan frequency, sub-minute entry, or “Turbo” execution until the current approved feed and broker round-trip are measured.

## 3. Exact Schema, State & File Plan

Keep the current monitor and identity/security boundaries intact. Extend the existing demo/research architecture only after the research gate:

1. **Per-symbol profile registry:** canonical asset plus exact broker symbol; contract size; price tick; tick value and currency; min/max/step volume; allowed sessions and timezone; spread/volatility units; commission, financing, and data provenance. A broker-discovered profile is valid only for that bound account and server; unknown fields reject evaluation.
2. **Account snapshot:** timestamped balance, equity, used margin, free margin, margin level, account mode/currency, open exposure, and freshness. Treat missing or stale values as unavailable, never as zero.
3. **Sizing and margin preflight:** calculate loss at the protective stop with the broker’s current symbol/tick values and modeled costs. Confirm estimated required margin using broker-supported calculation/check functions. Round down to volume step; reject if the minimum volume is unaffordable. A member’s Auto/Manual choice cannot bypass these checks.
4. **Policy/session state:** versioned speed preset, target, session windows, entry cap, soft-risk policy, and hard broker/account protections. Freeze the chosen target and policy version when a run starts. Reaching the target stops new entries and enters a visible completion/cooldown state; it must not fabricate a “profit vault” balance.
5. **Durable command/position ledger:** persist intent before dispatch and reconcile accepted, partial, rejected, unknown, modified, closed, and duplicate outcomes using broker IDs. An uncertain result must not be blindly resent.
6. **Webhook/authentication:** the source contains distinct Tickwire read-only and demo-trading paths. The Replit/Render-hosted demo executor is gated by separate read/trading credentials, account binding, a webhook secret, a recorded one-trade demo acceptance, and a legacy Windows-worker-stopped acknowledgement. The code and mock tests do not prove a real broker acceptance. The owner has excluded the Windows VPS, so the stale Windows acknowledgement must be reconciled with the single-executor safety design before Start. If a webhook is used, require HMAC-SHA256 over the raw body plus timestamp/nonce validation, replay protection, account binding, and idempotency.
7. **Profit/exit manager:** record gross and net realized P&L after commission and other costs. Support individual profitable closes and a reviewed basket close. Keep protective stop handling, reconciliation, and auditable manual Stop semantics separate from the entry loop.

Candidate code areas, subject to the required stage approvals: `research/scalping/` for data/backtesting and cost scenarios; the existing MT5 chart-monitor and authenticated website backend only if the owner-approved connection can support the required behavior; the member workspace and owner-only Control Console only after backend behavior is validated. Do not use the Windows worker, replace the chart monitor, or create a competing order controller.

## 4. Admin / Mentor / Member UI Spec

Keep the member setup small: selected symbols, Auto/Manual lot mode, target, and a named speed preset. Show the exact active policy and read-only session windows. Show current account telemetry with a “last updated” time and a clear stale/offline state.

The Admin/Mentor area should own symbol profiles, sessions, basket limits, speed definitions, and risk policy. “Fast” presets may change scan cadence, confirmation requirements, cooldown, and harvest threshold only after measurements and backtests set their values. They must not silently raise risk or exceed provider/order limits. Expose policy changes with who/when/version history.

Do not market a rules engine as “AI protection.” Make protection default on and explain its actual behavior. If a member opts out of a soft policy, warn and record consent, but keep hard broker-validity, margin, account-binding, and platform limits in force.

No hidden self-stop: show the reason when the system blocks new exposure, keep existing position management/reconciliation running, and alert the owner/member. A manual Stop must be authenticated and its effect on existing positions clearly stated. The system cannot promise to run forever through a failed feed, broker rejection, or unsafe account state.

## 5. Phased Implementation Checklist + Sandbox/Replay Simulator Test Plan

The project’s existing mandatory order is **Stage 1 data/backtester → Stage 2 exact strategies → Stage 3 independent confluence → Stage 4 demo bot → Stage 5 prop section**, with an owner approval gate after each stage. The current Stage 1 evidence is incomplete, so later stages must not be represented as complete or activated. The offline reader, simulator, and read-only MT5 exporter now accept `NASDAQ` as a canonical research label; this does not validate an exact broker alias or supply NASDAQ data.

1. **Stage 1 — data and simulator:** add only datasets with lawful provenance and verified bid/ask timestamps. Review asset-specific symbol specs, commission, spread, slippage, financing, and calendar coverage. Extend the scenario model to XAUUSD, NASDAQ, and BTC only when each dataset/spec is available. Replay $5, $10, and $500 balances, including insufficient-minimum-lot, adverse spread/slippage, gaps, margin pressure, partial/unknown fills, and target-reaching cases. Preserve zero-trade and losing cases.
2. **Stage 2 — exact rules:** turn a small candidate set into precise, versioned rules with source/page evidence and no discretionary terms. Compare break/retest, liquidity-sweep/structure-shift, and impulse/continuation candidates separately. Treat ICT/SMC labels as overlapping concepts, not independent votes. A spread/volatility/data-freshness gate is a safety filter, not a fourth proven edge. Reject or revise strategies that fail held-out, cost-aware tests.
3. **Stage 3 — confluence:** combine only independently justified candidates; run ablations so each family must add value beyond the others. Use completed M5 context and M1 timing; test tick execution separately. No LLM in the hot trade loop.
4. **Stage 4 — demo bot:** only after Stages 1–3 pass and receive approval, integrate one manually armed demo account, authenticated durable commands, broker preflight, protective stops, and reconciliation. Start with one position and prove entry, exit, restart, duplicate, disconnect, and unknown-outcome behavior before increasing any cap.
5. **Stage 5 — prop mode and member rollout:** implement prop-specific limits only after firm rules are explicitly configured. Multi-user execution requires isolated account/terminal credentials, state, positions, and permissions; the present personal demo binding does not provide that.

### Current gate and evidence

The checked-in Stage 1 report says the existing recorded-gold January 2023 sample produced no affordable trade at $10 and a loss at $500. It also says multi-year Gold/BTC work is incomplete; NASDAQ is not an established backtest. The simulator’s numeric threshold cannot substitute for real broker fills or independent strategy validation. I added only canonical NASDAQ support to the offline research-data path; the trading runtime, UI, credentials, and broker settings were not changed, and no order was placed.

External research was attempted across cadence, broker specifications, and risk sources, but every web search/fetch returned HTTP 402. This report therefore uses local repository evidence and the supplied PDFs only; current Tickwire/Exness/NASDAQ/BTC documentation must be verified before code or settings are selected.

**Project evidence consulted:** `FINISH-COYN-BOOSTER.md` (staging, recorded results, missing execution); `research/scalping/README.md` and `docs/SCALPING-STAGE1-REPORT.md` (data and simulator gates); `HFT-STRATEGY-REQUIREMENTS.md` and `docs/research/hft/README.md` (execution and PDF limits); website PDFs `Candle Range Theory PDF Download.pdf`, `FSTRADERS.pdf`, `Structure First.pdf`, `PRICE_ORDER_DELIVERY_-_by_Fuad.pdf`, and `OnePatternOneMillion.pdf`. A synthetic NASDAQ test now checks the research-label path; it is not a market backtest.
