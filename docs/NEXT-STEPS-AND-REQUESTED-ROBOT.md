# Requested robot and what to implement next

This is a requirements/handoff document, NOT a claim that the requirements are implemented. Read root README.md and START-HERE-NEXT-AGENT.md as well. Current source is intended for CoynBooster/cb main after PR #1 merges. No separate chat/files are needed to learn the next tasks.

## Desired experience

Owner wants a fast, original gold scalper controlled on a phone/website: connect account -> requested lot size -> manual Start -> automatic qualifying entries/position management -> Stop. Windows VPS keeps desktop MT5 running while user is away. No daily terminal scripts. Member screens must be simple; bridge setup, global risk policy and maintenance/admin controls belong behind server-verified administration. Do not revive the strategy-library UI. Payments remain Coming soon.

Initial target is one personal Exness demo account; reference terminal server Exness-MT5Trial10 and symbol XAUUSD are observations, not an invented universal broker catalog. Never hardcode the actual account number/password into public code. Other accounts/brokers require separately designed authorized connections and actual compatibility testing. Exness API access is account-scoped and cannot be assumed to control all MT5 logins.

## Reference products, AI and HFT

The owner referenced HFT AI Fast M1 Gold Scalper V10.2 and ARIA AI Connector. Their proprietary strategy was not supplied. Video-analysis text mostly described audio/sales material and established no traceable entry, hold duration, trailing or break-even rules. The attached original screenshots were layout/behaviour references, not source code or a verified strategy specification. Do not fabricate an exact clone.

Owner wants live chart/candle analysis, potentially AI-assisted, not random trades and not a UI-only robot. **No Gemini, OpenAI, or other model currently places trades.** Model/provider credentials in old code are not a connected pipeline. Future integration must name the actual selected model, validate structured outputs, budget/rate-limit requests, record actual usage/latency and reject malformed/stale responses. Models are neither inherently more accurate nor guaranteed profitable. Repeated external inference is not tick-level HFT.

Existing original research is described exactly in SCALPING-DEVELOPMENT-STATUS.md: closed M1 breakout of prior ten bars + EMA9/21 + RSI14 filter, ATR14-based SL and target, commission-aware sizing. It produces WAIT when conditions fail. This is a transparent research candidate, not the commercial products' algorithm or verified HFT. Earlier indicator voting code is also not proof of execution.

The owner wants very short holding periods, automatic profit exits, break-even/trailing behaviour, and sometimes multiple positions. These require written testable rules and aggregate-risk limits; no reliable target durations/frequency were established. Current research permits one position, not six unbounded simultaneous 0.10-lot entries. Do not silently increase this or force unsafe exposure to manufacture activity.

## What already exists — reuse it

- Supabase-backed website/session/private admin and support scaffolding.
- Account-bound free token issuance, hashing, revocation and exact account/server/demo heartbeat validation.
- Canonical standalone monitoring MQ5 in ../mt5/ and TypeScript generator, reports balances/equity/margin, open positions and recent closing deals.
- Accepted production heartbeats and the owner's report that dashboard visibility now works.
- Admin Overview auto-refresh; member workspace/Trading bot navigation, inactive controls.
- Fake-broker-tested Python planner and default-dry-run demo adapter. These are not consumable from the chart EA without a real controller design.

## Ordered implementation gates

### 1. Confirm current baseline without breaking it

Use the same authenticated website account/token already reporting. Verify fresh status, exact account/server/currency, live balance/equity/positions against terminal. Do not rotate token, ask for password in chat or reinstall Python as a reflex. Password-based website login into MT5 is NOT implemented. Token authenticates reports from an already-logged-in terminal; it does not remotely log the terminal into a new broker account.

### 2. Add authenticated manual activation and durable commands

Define personal-demo Start/Pause/Stop/kill-switch semantics. Browser must not supply authoritative order payloads directly to broker code. Store activation, policy version, command IDs/expiry, intended account/server/symbol and lifecycle in DB. Session and token auth must be appropriately scoped. Reject suspended users, replayed, expired, stale and mismatched commands. Establish restart-safe local state and concurrency ownership before sending orders.

Use the existing installed chart-EA transport as the natural continuation unless a replacement is explicitly agreed. Do not leave both EA and Python controllers able to trade the same account. A heartbeat-only token must not silently gain execution permissions without explicit demo activation/credential design.

### 3. Acquire market/account contract data

Stream/poll real ticks and closed candles with sequence/age validation; use broker symbol, price precision, tick size/value, volume min/max/step, stop/freeze distances, filling modes, trading-session status, margin/free margin and leverage from terminal. Broker time is not assumed UTC. Detect reconnects/data gaps. Costs include spread, commission, swap where relevant and measured slippage; unknowns are not fabricated zeroes.

### 4. Connect a specified decision engine

Translate actual fresh market input into original deterministic signals and any validated AI inputs. No arbitrary confidence thresholds masquerading as probability of profit. Enforce policy independently of model output and log the data/rule/model version explaining each decision. Do not turn on order_send merely because a chart moves or to demonstrate activity.

### 5. Implement order/position management

Local broker validation before entry: connected exact demo identity, permissions, quote age, drift/spread, requested volume and aggregate exposure, risk versus equity and actual stop loss, margin and broker order_check. Include broker-valid SL/TP before calling order API. High leverage reduces margin requirement, not loss per lot. User acknowledgement cannot override broker limits, exposure/margin gates or replace protective controls.

Persist intent before call. Reconcile accepted/partial/rejected/unknown broker outcomes against actual tickets/history. Never blindly retry a timeout (duplicate risk). Return durable ack/fill events and comment/magic tracking (not authentication). Add monotonic break-even/trailing modifications and explicit exit rules, checking freeze/stop levels, permissions and rejected/partial modifications. Report actual reason/timestamps, not inference from a vanished position.

### 6. Prove end-to-end on one demo account

Compile MQ5 in MetaEditor and report actual compilation results. Then manually activate one bounded test with explicit broker-valid SL/TP, capture order request/return ticket/actual position, reconcile dashboard, verify stop/target state, disable new entries and confirm acknowledgement. Exercise restart/disconnect, stale input, duplicate command, margin rejection, partial/unknown fill, invalid token and Stop. Do not request secrets in chat or expose them in logs/screenshots.

Measure signal generation, queue/network wait, broker submission/ack/fill and total quote age separately with clocks/uncertainty documented. Only these data can support speed claims. Record commission/slippage and loss samples. Unit/source tests do not establish real broker performance, HFT eligibility or profitability.

### 7. Finish website acceptance without unrelated redesign

Test owner login/landing/delegation, ordinary member isolation, signup/confirmation/recovery and logout, profile/support persistence, maintenance enforcement and honest robot state. Admin route secrecy is not authorization. Integrate actual AI usage ledger when real model calls exist. Preserve legacy data/auth migration as a separate task; do not delete users or claim migration without records.

## What is intentionally NOT done in this handoff

No live-money activation, no provider-key creation from chat, no broker-password storage, no VPS remote administration, no invented broker server catalog, no payment activation, no fabricated success/latency/win rate, and no deletion of old data. Current MT5 monitor is not replaced automatically. Branch merge to main is a GitHub owner action with the currently available tools; verify remote main afterward and review any automatic Vercel build rather than assume deployment succeeded.

## Credentials and portability

Keys/environment variables are already described in TEAM-OWNED-WEBSITE.md, OPERATIONS.md and START-HERE-NEXT-AGENT.md. Supabase managed website credentials are separate from Exness API signing credentials, broker login, chart token and model keys. Never repurpose one as another. New keys belong in provider/host secret controls, not source/AI prompts. Do not import old exposed chat values.

Moving frontend hosts need not require new member accounts or a new database. Back up data privately, preserve current project, update authorized origins/redirects and DNS after testing. Transfer Vercel-managed Supabase project before uninstalling integration; uninstalling first can delete the database. Domain registrar transfer has eligibility/60-day restrictions; changing DNS hosting is a separate operation.
