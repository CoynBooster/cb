# Owner request for Copilot — trading robot and Admin controls

This is the owner’s direct handoff for the next coding agent. Read it with `replit.md`, `AGENTS.md`, `START-HERE.md`, `NEXT-STEPS.md`, `FINISH-COYN-BOOSTER.md`, `HFT-STRATEGY-REQUIREMENTS.md`, and `docs/SCALPING-ACCEPTANCE-SPEC.md`. Do not make the owner repeat details already recorded here or in the supplied project references.

## What the owner wants

The owner says the current robot is not doing what they need and wants Copilot to take over the unfinished work. They want a useful, explainable, trend-aware scalping system that can stay available, take valid market entries, manage each open position predictably, and make its controls understandable in the Admin portal. These are requested outcomes, not claims about current capabilities or guaranteed market results.

### Strategy and order execution

- Treat the two owner-supplied legacy text specifications as **examples of desired trading style and order management only**. Their entry/exit logic is not the current bot’s specification.
- In particular, the owner explicitly rejected the old pending buy-stop/sell-stop straddle and wants **market execution**. Do not copy its pending-order chasing, grid, or pyramiding. Do not add to a losing position.
- Prefer trades aligned with a defined M5 trend and M1 entry timing. The owner specifically requests M1 **inverted fair-value gap (IFVG)** entries alongside liquidity sweeps, confirmed highs/lows, rejection, and opposing liquidity targets. Define these as deterministic, testable rules; specify pivot confirmation and avoid repainting or future-bar data. The exact M1 IFVG candidate and test requirements are in `docs/SCALPING-ACCEPTANCE-SPEC.md`.
- Keep the service available to scan when it is authorized and healthy; do not force trades just to appear active. Respect broker sessions, rate limits, spread/cost checks, stale feeds, disconnections, and account authorization. Measure the real worker-to-broker latency; do not label a web/polling system institutional HFT or promise a fill speed.
- Use plain status and event messages so the owner can tell why the robot is waiting, entering, modifying a stop, closing, or pausing.

### Position management and close behavior

- Attach and verify a broker-valid initial stop at entry. Preserve the fixed TP option the owner chose; any additional dollar exits must be separately configurable and must not silently remove the TP.
- The owner wants profit-taking promptly: issue a close as soon as the configured condition is first observed on fresh data. They described both closing as soon as a trade is net-positive and setting a dollar target. Provide explicit, understandable settings for these behaviors rather than silently choosing one. Net means after known commission/swap and other modeled costs. Polling, network delay, broker execution, and slippage mean a close cannot be guaranteed to be instantaneous or profitable.
- The owner selected **same-symbol basket** scope for the dollar group target. When enabled, calculate the same symbol’s combined net floating result and close that symbol’s basket at its configured target; do not close unrelated symbols. Keep any per-position target distinct and visible.
- Add a configurable dollar-denominated break-even rule. Example requested: after a position reaches +$1 net, move its stop to lock about +$0.50 relative to entry. Convert dollars using the verified account currency, volume, tick value, and price grid. Move a stop only in the protective direction, verify broker acceptance, and explain that gaps/slippage can still produce a different result.
- The owner also requested a configurable dollar loss boundary (example: stop a same-symbol basket near -$10 rather than allow a much larger loss). Define whether each setting is per-position or same-symbol basket in the UI, and keep the mandatory broker stop and account-level drawdown/margin safeguards. Never promise an exact maximum loss through a gap or slippage.
- Audit every position-close path before changing exit logic. Store and show a specific close reason, timestamp, requested price, broker-confirmed price, and result. Match unexplained closures to broker history; do not guess that an individual historical trade closed at its stop.

### Lot sizing and account safety

- The owner does not want an arbitrary application-side lot ceiling. Do not present an invented universal cap as a broker rule.
- Fixed-lot mode should accept any size the **verified broker contract and account policy** allow; validate min/max/step, stop distance, costs, account currency, margin/free margin, equity/balance, and aggregate exposure before sending. Reject an invalid or unaffordable order with the exact reason.
- Auto-lot mode should calculate from current equity (and show balance, equity, free margin, estimated stop loss, and resulting lot). Include commission and verified contract/tick-value conversion. Round down to a valid lot step. If necessary account/specification data is missing or stale, fail closed rather than inventing a size.
- Removing a UI cap does not mean bypassing broker limits, mandatory stops, margin checks, account authorization, or verified risk controls.

### Admin controls, cooldown, and “Kill Switch”

- The owner dislikes the “Kill Switch” label and routine controls that unexpectedly stop the robot. Replace confusing wording with plain labels, grouped under an Admin **Safety & Recovery** area, and explain for every control what it changes, what can stop new entries, whether it can close positions, and how recovery works.
- The owner asked for routine cooldowns to be paused by default and for an Admin option to control them. Keep routine post-loss cooldown distinct from hard account protections.
- The owner wants the service to remain active rather than silently turn itself off. Make the armed/paused/stopped state durable, show the exact pause reason, and provide a safe, auditable recovery path.
- Do **not** permanently remove emergency-stop capability or disable daily-loss/drawdown, broker margin, mandatory stop-loss, stale-feed, authentication, or unknown-order protections. A user-facing wording change is not permission to remove these controls. When a hard protection trips, explain the measured trigger and required recovery; do not silently resume or claim uninterrupted trading.
- Any policy intended to apply to all members belongs in the Admin/global policy design, but current project authorization is only for manually activated testing on the owner’s personal Exness DEMO account. Do not enable multi-member or real-money execution without new explicit authorization and completed security/reconciliation gates.

### Certificates and symbol names

- Certificates must identify the instrument from verified position/closed-trade history, not from the current chart selection or a gold fallback.
- Show the broker’s exact ticker plus a readable name (for example BTCUSD / Bitcoin or the verified NASDAQ ticker / NASDAQ); list all symbols for a multi-symbol result. If source history cannot prove the instrument, label it unknown instead of inventing gold.
- Do not rewrite old certificates without evidence that establishes their original instrument.

### Tickwire webhook and payments

- The previously supplied webhook endpoint was `https://cb-3gcb.onrender.com/api/tickwire-webhook`; verify that it is still the current deployed endpoint before relying on it.
- In Tickwire, the **endpoint URL** field receives the webhook URL. The **signing secret** belongs only in server-side secret storage and must match the provider’s signature configuration. They are different values. Never put the secret in the URL, client code, logs, or Git.
- The owner observed HTTP 400 from Tickwire. Diagnose the exact request validation/signature/payload mismatch by comparing Tickwire’s current documented headers and payload with the server handler. Log only a safe error code and request ID, never the signing secret or sensitive account payload. A 400 alone does not prove which field is wrong.
- Stripe was requested as **Coming Soon** after the connection card was dismissed. Do not activate checkout or payments without a later request and completed payment/security work.

## Legacy reference warning

The old prompt described trend-aligned short trades, protective stops/trailing, explicit close reasons, honest cost-aware testing, clear statistics, and a simple panel. The old MT5 specification also described a pending-order straddle, repeated order modification, adding positions as price moved, aggressive trailing, and dramatic video claims. The owner supplied these files to explain the desired style and handling, **not to copy their strategy**. The owner later explicitly asked for market orders and no pending-stop straddle. The video’s profit/trade-frequency claims are unverified and must not be repeated.

The original uploaded files are under ignored `attached_assets/` and are not available in a GitHub checkout. This handoff captures their relevant intent and conflict warnings so Copilot does not need those ignored uploads.

## Current implementation truth and non-negotiable gates

- Current project instructions say the website and read-only MT5 monitoring exist, but automated trading is unfinished and real-money activation is not authorized. Some demo execution components and bounded-scan work exist in source; source or fake-broker tests are not proof of a live broker order.
- The installed chart EA is telemetry-only. Do not present it as an order executor. Do not assume a separate Windows worker, old Exness API, Render process, or stale endpoint is the active path; inspect current source, deployment, and authorized account status first.
- The project’s current approved sequence is **data/backtester → exact strategies → independent confluence → demo bot → prop section**, with an explicit owner approval after each stage. No AI API key may make trade decisions. The recorded-gold sample lost money; multi-year Gold/BTC/NASDAQ acceptance is incomplete. Preserve negative results.
- Existing project instructions authorize only manually activated tests on one personal Exness DEMO account. Do not send real-money orders, activate other members, change credentials, rotate tokens, install on a VPS, or alter production without separate authorization.
- Preserve broker stop validation, authenticated durable/idempotent commands, fill and restart reconciliation, margin/exposure controls, and unknown-outcome lockouts. A timeout is not proof an order failed; never blindly retry an uncertain order.
- Never promise profitability, uninterrupted operation, an exact dollar maximum loss, zero delay, or that price will not revisit a stop.

## Strategy controls and fast-entry work status — 2026-12-27

- This implementation adds a dedicated Admin **Strategies** section, individual switches for implemented rules, “Run only this strategy,” “Pause all strategies,” and save status. Legacy saved strategy combinations normalize to the existing Playbook strategy alone; the legacy fast M1 breakout defaults OFF. This is not a new always-on HFT mode.
- New entry candidates are evaluated independently. Same-direction candidates resolve to one highest-scoring entry; conflicting BUY/SELL candidates block a new entry. Pausing entries leaves existing position management and account protections active. These are global owner/demo-worker controls, not member account authorization.
- Profit Exit Mode only selects the configured exit behavior; it does not enable entry strategies. Both reading and changing this global exit mode require verified permanent-owner access. The Admin strategy and exit settings still need an owner-session browser review.
- An offline M1 IFVG/liquidity-sweep prototype and one-tick trailing helper are documented in `docs/ADVANCED-TICK-SCALPING-CANDIDATE.md`. They are synthetic-test research only and are not imported by or connected to the demo worker. The current polling worker does not provide verified tick-to-broker execution.
- No verified lawful target-symbol bid/ask tick dataset is present, so there is no cost-aware replay, out-of-sample result, latency measurement, or broker-demo acceptance for the new candidate. Do not activate it or call it proven HFT. The one-minute chart period is not a promise to enter or fill within one minute.
- Latest local verification passed: TypeScript typecheck, workspace production build, 266 safety tests, built-route checks, preview auth-gate checks, 46 Python strategy tests, 128 worker tests (1 optional-dependency test skipped), and repository audit. The archive-integrity check passes against the current main branch; no expected hash was weakened. Build output includes existing dependency/configuration warnings, but no build errors.
- PR #74 was updated from current `main`; GitHub reports it open and conflict-free. The Vercel Security Review and Vercel Agent Review both pass. GitHub still reports `mergeable_state=unstable` despite `mergeable=true`, and the API denied access to main's required-check configuration (403), so the exact merge blocker is not verified. Recheck current PR/check status before taking action; do not merge or deploy without owner authorization. A logged-out screenshot verifies only the protected access gate, not the signed-in Strategies UI or live database persistence.

## Copilot work order

1. Verify current branch, open PRs, deployment/version status, and authorized scope. Read the project guides above. Do not assume old PR or task-panel status is current.
2. Report the actual current execution path and enumerate every close/pause/stop path in code, with the reason recorded or missing. Distinguish source behavior from verified broker behavior.
3. Fix observability and mismatched/ambiguous Admin wording first, without weakening authorization or hard protections.
4. Implement requested position-management settings only in the approved demo path: first-observed net-positive/dollar close choices, same-symbol basket target, fixed TP, dollar break-even, dollar loss boundary, broker-valid sizing, and exact event reasons. Add unit tests for each setting, adverse paths, partial/unknown results, and restart recovery.
5. Keep strategy research deterministic and cost-aware. Define and test the M1 IFVG, trend, and liquidity entry rules on chronological out-of-sample data; do not activate unaccepted rules in the demo executor.
6. Fix certificate instrument attribution using verified history. Test BTC, NASDAQ, gold, multi-symbol, and unknown-history cases.
7. For Tickwire, verify endpoint and signature contract against the provider’s current documentation and add safe failure diagnostics; never expose secrets.
8. Run the relevant test suites and report what remains unverified externally. Make a focused pull request with the code and tests. Do not merge or deploy without the owner’s authorization.

## User-facing instructions after work

Use plain language and give the owner one clear next action. Do not ask them to repeat information already in this handoff, re-enter credentials, or run another setup loop unless a specific verified external blocker makes that necessary. State clearly if the task is blocked by an approval gate or unavailable broker evidence.
