# MetaTrader 5 chart bridge — actual source

`CB_MT5_Monitor.mq5` is the standalone EA source, not a placeholder file or compiled EX5. It is exported from `artifacts/coyn-booster/src/lib/mt5-bridge-ea.ts`; `tests/shipped-mq5.test.ts` checks parity. Keep both consistent. DefaultPair is XAUUSD for this export; the exact terminal symbol must always be checked.

## What it actually does

1. Initializes only with HTTPS, a nonempty input token and a connected demo account check before sending.
2. On a timer (minimum five seconds), reads the MT5 terminal's already logged-in account: account/server/currency, balance/equity/used and free margin/floating profit, up to 200 positions and recent closing deals (30-day window).
3. Sends JSON to `https://www.coynbooster.site/api/cb/bridge/heartbeat` with the private X-CB-Bridge-Token header.
4. The website matches token hash, exact account/server/demo binding, validates payload and stores its snapshot scoped to the website user. Admin Overview reads it automatically.
5. HTTP 200 sets the chart comment to monitoring connected. That is accepted reporting, not proof of execution, broker password authentication, AI analysis or account ownership attestation.

It contains **no OrderSend/CTrade execution**, candle/tick strategy loop, command parser, trailing/break-even engine or automatic trade activation. No current AI model chooses trades. Legacy commandAck variables are inert: no commands are read or executed. Website execution remains disabled. DefaultPair is metadata only in this monitoring version; attaching to a different chart does not add a strategy.

## Already installed and reporting?

**Do not replace a working installation or regenerate its token merely to make the backup match.** The owner supplied running-terminal screenshots and accepted heartbeats were observed. This checked-in source provides recoverable code for a future developer. No MetaEditor compiler exists in the coding sandbox; source tests are not MQL compilation evidence. Confirm actual build/runtime before replacing a working EA.

## One-time recovery install (only when needed)

1. In desktop MT5 on Windows VPS choose File -> Open Data Folder. Open MQL5 -> Experts. Copy CB_MT5_Monitor.mq5 there.
2. Open it in MetaEditor, press Compile (F7), and resolve actual compiler errors before attaching. Do not claim success from a source test. Keep DLL imports and Algo Trading OFF for this monitoring-only version.
3. Ensure MT5 is signed into the intended demo account with its exact server; do not put broker passwords in this file.
4. Tools -> Options -> Expert Advisors -> Allow WebRequest for listed URL: add only the final origin `https://www.coynbooster.site` for this bridge. Do not put broker server, VPS address or passwords there.
5. Website private administration -> Connection setup: use the SAME website account bound to this terminal. If recovering a lost token, deliberately generate/replace once, knowing the old one immediately stops working. Copy the new token directly into EA Inputs, never into source, repository, screenshots or AI/chat.
6. Attach to one chart. Inputs: BridgeUrl as above, BridgeToken private value, SyncSeconds 5, DefaultPair exact terminal symbol (XAUUSD in the owner's screenshot). Current input file has a blank token and will deliberately refuse initialization until configured. That is not an error to bypass.
7. Leave terminal/VPS running. Compare website freshness/balance/equity/positions with MT5. For errors share only HTTP/error code, not token/Inputs/passwords. The website must show stale/offline if terminal stops reporting. Do not run a second Python monitor/controller against the account as a workaround.

Tokens are free application-generated monitoring credentials, not Exness API keys, Clerk secrets, MetaApi tokens or an AI subscription. Plain .set presets can expose tokens; no secret preset is committed. Signing into another terminal account requires a corresponding deliberate binding update; do not turn an admin's account into a global shared member account.

## To make it trade

Implement the authenticated expiring command channel, local activation/interlocks, risk/contract checks, broker SL/TP and persistent order/ack/reconciliation state described in `../docs/NEXT-STEPS-AND-REQUESTED-ROBOT.md`. Update/compile/test on one demo account before enabling any executable command. Monitoring authorization must not silently become unlimited trading permission. Never add a test-order helper without broker-valid SL/TP, safe size and duplicate/uncertain-outcome handling.

The isolated Python demo adapter is a different prototype; merely placing that file beside this MQ5 does not connect the two or make the website Start work. No live-money execution is authorized.
