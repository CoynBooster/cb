# Owner-requested trading handoff for Copilot

**Purpose:** Carry the owner's current requests into a GitHub checkout so Copilot and other coding assistants can read them without this Replit chat. This is a requirements and status handoff, not a claim that the robot has been implemented.

**Read first:** `AGENTS.md`, `FINISH-COYN-BOOSTER.md`, `NEXT-STEPS.md`, `HFT-STRATEGY-REQUIREMENTS.md`, `research/scalping/README.md`, and `docs/SCALPING-ACCEPTANCE-SPEC.md`. The current Replit task plan files are under ignored `.local/tasks/`; they do not appear in GitHub. This tracked document mirrors their current scope.

## Current state snapshot

- The owner explicitly asked to build the HFT/exit work, but its Replit task is blocked by the risk-budget/Admin task.
- The risk-budget/Admin task is in progress but currently waiting for input.
- The certificate-symbol task is proposed and ordered after the HFT/exit task.
- Pull request [#51](https://github.com/CoynBooster/cb/pull/51) is still open; GitHub last reported its merge status as `UNSTABLE`. Check its live status before editing the worker or saying it is ready to merge.
- No trading-code changes or pull request for the HFT/exit, certificate-symbol, or Admin-control requests have been completed as of this handoff.
- Recheck Replit task states and GitHub status when starting; these status notes can become stale.

## Owner's HFT and exit requirements

The two supplied legacy files explain the desired operating style. They are not the active strategy specification and their entry logic must not be copied.

- Use market execution, not the old pending-stop straddle or continuously chased pending orders. Do not copy pyramid entries or add to losing positions.
- Build a deterministic, trend-aware and liquidity-aware candidate. Define confirmed swing/equal-high/equal-low levels, sweep and rejection evidence, the opposing liquidity target, invalidation, initial stop, and take-profit without repainting or using future bars. Use M5 context with M1 timing where validated.
- The requested profit exit is a market-close request on the first fresh observation of **positive net floating profit after known costs**, rather than waiting for a fixed take-profit. The broker fill can still be delayed or slip and can finish negative; never promise an instant or guaranteed profitable fill. Measure worker polling, network, and broker execution latency.
- Record a clear reason for every close and show it to the owner. Do not disable hard stops or risk controls to make positions wait longer.
- Do not claim high-frequency performance, profitability, or an entry guarantee without realistic replay and actual demo evidence.

## Known early-close paths to audit

In the current worker source, positions can close before their individual stop is reached for explicit reasons:

- **Margin Guard:** closes the worst losing position when free margin is below 20% of equity or margin level is below 150%.
- **Basket loss cap:** flattens positions when combined floating basket loss reaches the configured risk cap.
- **Profit Vault / daily drawdown:** can flatten positions and stop the session.
- **Session profit target / basket profit target:** can close open positions after their target condition is met.
- **Manual flatten / emergency stop:** owner-triggered close paths.
- **Broker stop, take-profit, or external/manual action:** must be distinguished using broker history, not guessed from the website event alone.

The exact cause of a particular historical close cannot be asserted without matching its worker event to broker trade history. Preserve the margin, drawdown, broker, unknown-outcome, and emergency protections while making each close reason explicit.

Primary source files:
- `artifacts/coyn-booster/src/lib/tickwire-worker.server.ts`
- `artifacts/coyn-booster/src/lib/tickwire-execution.server.ts`
- `artifacts/coyn-booster/src/lib/tickwire-ledger.server.ts`
- `artifacts/coyn-booster/src/lib/bot-switches.ts`
- `tests/tickwire-bot-controls.test.ts`
- `tests/tickwire-execution.test.ts`

## Risk budget and Admin safety controls

The owner wants risk budgets enforced before each demo order, and an Admin safety section that plainly explains which controls pause entries, which may close a position, and what resets each state.

- Put cooldown and protective controls together under an Admin “Safety & Recovery” section with simple explanations and accurate current states.
- The **routine post-loss timer cooldown** should be paused by default (OFF), but Admin must be able to turn it on. Turning it off must not bypass basket loss limits, daily drawdown protection, margin checks, broker limits, or unknown-outcome safeguards.
- Use **Emergency Stop** as the user-facing term where “Kill Switch” appears. It should be inactive by default and available for an authorized Admin to activate.
- Keep hard emergency, daily drawdown, mandatory stop-loss, broker-margin, and unresolved-order protections enforced. Do not add a control that permanently disables them or clears them without verified reconciliation.
- For fixed lots and auto lots, validate estimated loss at broker-confirmed stops, all existing and proposed order exposure, account currency, costs, and margin. Auto sizing may reduce size only when auto mode is selected; reject unaffordable fixed size. Slippage and gaps can exceed estimated loss.

Relevant code:
- `artifacts/coyn-booster/src/components/cb/ControlConsole.tsx`
- `artifacts/coyn-booster/src/components/cb/TickwireDemoExecutionPanel.tsx`
- `artifacts/coyn-booster/src/lib/bot-switches.ts`
- `artifacts/coyn-booster/src/lib/execution-mode.server.ts`

## Certificate instrument attribution

The owner reports BTC and NASDAQ trades receiving certificates labeled as gold.

- The target-worker path currently falls back to `XAUUSD`; the ledger insert and read paths also have gold fallbacks.
- The downloadable certificate can use the current chart selection instead of the symbol that produced the verified target.
- Derive certificate instruments from reconciled positions and verified closed-trade history. Show the exact broker ticker plus a readable instrument name; list every symbol for a multi-symbol session.
- Never replace known BTC/NASDAQ symbols with gold. If history cannot establish a symbol, show it as unknown rather than inventing one.
- Do not rewrite old certificate rows without verified original evidence.

Relevant code:
- `artifacts/coyn-booster/src/lib/tickwire-worker.server.ts`
- `artifacts/coyn-booster/src/lib/tickwire-ledger.server.ts`
- `artifacts/coyn-booster/src/components/cb/MemberWorkspace.tsx`
- `artifacts/coyn-booster/src/components/cb/TargetHitCertificate.tsx`

## Required stage order and evidence limits

Follow the owner's approved sequence: **data/backtester → exact strategy library → confluence → demo bot → prop section**, with an owner approval gate after each stage and no AI API key for trade decisions. Do not skip a stage because the user wants the work finished quickly.

- Stage 1's existing recorded-gold sample lost money: 26 trades, 8 wins / 18 losses, net `-$13.74` at baseline and `-$16.44` with doubled slippage in its $500 scenario. The $10 scenario took no trades under the modeled costs.
- The sample is partial, not a full multi-year/out-of-sample acceptance. Multi-year Gold/BTC coverage, verified historical costs, and later-stage backtests are incomplete.
- Synthetic tests verify engineering only; they are not market-performance evidence.
- Do not activate a strategy in the demo worker until the documented acceptance gates and owner approval are met. No live-money trading is authorized.

## Work order

1. Resolve the risk-budget/Admin prerequisite and verify PR #51's current status before touching conflicting worker code.
2. Audit all close paths, make reasons visible and test the first-net-positive close behavior with realistic costs and latency.
3. Define and evaluate liquidity-aware entries using exact, non-repainting rules and valid chronological holdouts.
4. Only after stage evidence and owner approval, integrate qualified logic into the demo route.
5. After the HFT/exit worker changes settle, fix certificate symbol attribution using verified instruments.

## Handoff limits

This document does not contain credentials, broker account numbers, private tokens, or personal data. It does not authorize a real-money order, remove risk controls, merge a pull request, or deploy the app. Replit task IDs are not required to understand the work; verify task-panel blockers before acting.
