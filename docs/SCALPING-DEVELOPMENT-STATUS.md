# Personal demo scalping — implementation candidate, not a finished robot

## Outcome and limits

The user requested a fast gold scalper informed by the public descriptions of HFT AI Fast M1 Gold Scalper V10.2 and ARIA AI Connector. This iteration adds original deterministic strategy/planning code and a demo order-submission adapter, with local fake-broker tests. It does **not** reproduce either vendor's proprietary strategy, establish HFT capability, finish the website-to-terminal control plane, or verify any broker order.

No remote Windows session exists in this environment. No broker credentials from chat were used. No website/server/API endpoint was added that can call the new adapter. Existing monitoring EA and website Start remain monitoring-only/disabled. It is not safe to promote a prototype to unattended execution simply because unit tests pass.

## New source files

All under `workers/mt5-monitor/`:

- `demo_scalper.py`: deterministic, pure M1 analysis and risk/cost planner.
- `demo_order_adapter.py`: demo-bound MT5 order adapter candidate with dry-run default, broker prechecks and persistent SQLite intent ledger. Not wired into worker.py, website or EA.
- `inspect_demo.py`: actual Windows read-only diagnostic for an already logged-in, explicitly bound demo terminal. Does not accept passwords and does not submit orders.
- `replay_scalper.py`: chronological closed-bar signal replay. It does not calculate or invent fills, profits or win rates.
- `test_demo_scalper.py`, `test_demo_order_adapter.py`: synthetic/fake-broker coverage, not external broker tests.

Existing Exness API integration, monitoring worker, EA and UI behavior are preserved. Local reports and SQLite journals are Git-ignored. No multi-user infrastructure or live trading activation was introduced.

## Original candidate rules (transparent, not a profitability claim)

- At least 60 closed M1 bars, exact chronological one-minute spacing; incomplete, future, stale and malformed data fail closed.
- Entry candidate: the last closed bar breaks the prior 10-bar high/low, agrees with EMA9/EMA21 direction and passes an RSI14 exhaustion filter. BUY uses RSI between 50 and 80; SELL between 20 and 50. No aligned signal means WAIT.
- Stop distance: greater of 1.5×ATR14 or the broker minimum stop distance plus spread and a tick. Protective prices round away to broker tick size.
- Initial target: 1.5 times modeled stop distance, rounded to tick size.
- Research sizing default: 0.25% equity risk, including configured round-turn commission. Minimum lot is not forced if unaffordable. Planner rejects risk policy above 0.5% per trade; these are conservative research defaults, not personalized financial advice or a recommended profitable configuration.
- One open position maximum; manual demo activation, clear emergency stop, verified trading session/news window, cooldown, spread/slippage, daily/weekly loss, drawdown and loss-streak gates must pass.
- No martingale, recovery multiplier, random entries, AI retraining or automatic parameter changes.

This design can produce at most one distinct candidate per closed bar and does **not** implement tick-level HFT. M1 scalping is not synonymous with high-frequency infrastructure. A separate time-critical VPS execution design and measured broker behavior are still needed; repeated LLM calls are not low-latency proof. Broker-side SL/TP do not guarantee a maximum realized loss during gaps/slippage.

## Zero-spread account handling

The user's account type is reported as zero spread, but actual contract specs/pricing remain unverified. The planner still checks bid/ask spread on each input and requires an explicit finite round-turn commission per lot in **the account's deposit currency**. Unknown commission is rejected, not assumed zero. It includes modeled spread+commission in the target-cost ratio and commission in the sizing budget. Actual broker swaps/fees/slippage/fills still require terminal reconciliation.

Symbol names are exact broker symbols. The earlier screenshot showed XAUUSD and Exness-MT5Trial10; the diagnostic verifies the local private binding against the actual terminal. Neither screenshot nor an account label proves all current execution settings.

## Demo order adapter safeguards and remaining trust boundary

- Defaults to `allow_order_send=False`. Dry run invokes MT5 `order_check` but never `order_send`.
- Submission requires the literal Boolean True and a short-lived explicit local demo permit (armed, stop clear, session/news safe). This is a local interface, **not an implemented authenticated web authorization flow**.
- Reads actual connected terminal/account identity and demo mode, account/trading permissions, current positions and pending orders, tick freshness, spread, price drift, broker volume step, stop-distance/tick precision and broker-calculated loss.
- Requires commission confirmed in adapter configuration, rather than treating the account as free to trade.
- Adds SL/TP and comment `COYN BOOSTER 1.0 DEMO` to the request. Brokers may truncate/change comments. Magic ID is a tracking aid, not an ownership/authentication boundary.
- Uses supported FOK/IOC flags only. Other execution/filling combinations are rejected pending validation.
- Commits a SQLite SUBMITTING intent before any order call, blocks duplicate signals, enforces a persistent cooldown, and locks unknown/pending/partial outcomes for manual reconciliation. No automatic retry or automatic lock-clearing method is provided.
- ACKNOWLEDGED only means the adapter saw a success return. It does not verify later position state, closure, SL/TP persistence or profitability.

The caller's plan/risk/session/news data is not authoritative merely because it is typed. A finished controller still needs to acquire/verify these values, enforce all policy state durably, authenticate manual activation, reconcile orders/positions, control concurrency across terminal sessions, and record execution latency. The adapter is not an exactly-once proof and must not be exposed directly to browser JSON. Local permit objects are not security credentials or tokens to give users.

## Read-only Windows diagnostic — next supported acceptance step

After reviewing the earlier `WINDOWS-PERSONAL-DEMO.md` and setting the **non-secret** private runtime.json correctly, log into your one demo terminal locally. Do not share its password. Run in PowerShell:

```powershell
Set-Location C:\CoynBooster\source
.\.venv-mt5\Scripts\python.exe workers\mt5-monitor\inspect_demo.py `
  --config "$env:LOCALAPPDATA\CoynBooster\runtime.json" `
  --symbol XAUUSD `
  --out "$env:LOCALAPPDATA\CoynBooster\demo-diagnostic.json"
```

This initializes the dedicated terminal without passing/storing a password, then verifies the actual demo identity against the local binding before reading data. It does not log in to an arbitrary other account or trade. If the terminal cannot restore its locally managed demo login, reconnect yourself in MT5; do not modify the script to contain credentials.

The report includes masked login, exact server/symbol, actual tick/volume/stop specifications, quote age, closed-bar analysis and **local analysis CPU time**. Broker execution latency and AI response latency remain null. Review the file and remove anything private before sharing its diagnostic content. Never send runtime secrets.xml, .set token files, broker credentials or administrator credentials.

No Windows/MetaTrader runtime exists in this sandbox, so the diagnostic has not run against your terminal. A successful local report is a prerequisite, not an activation instruction.

## Replay and tests

```
python -m unittest discover -s workers/mt5-monitor -v
pnpm run test:safety
pnpm run typecheck
python workers/mt5-monitor/replay_scalper.py your-local-m1-bars.json --out signal-replay.json
```

Replay uses only each historical prefix. No lookahead signals, fabricated fills or P&L claims. A complete spread/commission-aware tick backtest, held-out validation and demo forward test are still required before judging the candidate. Passing flat and breakout fixtures proves rule behavior, not strategy edge.

## What remains before a website-controlled demo trade

1. A functioning authenticated backend and account-bound token setup, not the isolated showcase/404 route.
2. One chosen transport: chart EA execution OR Python controller. The current chart EA cannot consume this Python adapter; do not run competing controllers on one account.
3. A durable authenticated activation/command API and terminal controller that acquires actual market, session, news and account-risk data and calls the planner/adapter safely.
4. Reconciliation of unknown/partial/restart cases, returned execution events and broker-protective stop acceptance; close/modify/break-even/trailing logic is not implemented by this order-entry adapter.
5. Actual Windows compilation/runtime, broker demo order and SL/TP tests, broker restrictions and measured latency. No execution test has been claimed.
6. Authorized GitHub publication. Local commits and downloadable source are not a pushed branch.

This iteration does not complete all original requirements. Those remaining items are development and external-verification blockers—not another secret the user should paste into chat. Real-money automation remains disabled.

## Verification recorded for this change

- 43 existing TypeScript tests passed.
- 34 Python tests passed, including the existing monitor tests and new planner/adapter/replay tests.
- Python bytecode compilation passed for all four new runtime modules; this is syntax validation, not Windows MT5 execution.
- Workspace TypeScript checks passed; no UI change or new deployment was made.
- No historical market dataset, broker connection, external AI request, Windows terminal or real order was used.
