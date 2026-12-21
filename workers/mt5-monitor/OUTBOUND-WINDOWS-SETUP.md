# Coyn Booster outbound Windows worker — beginner setup

**New, separately installed connection. Your existing chart EA/token stays unchanged.** This package does NOT contain broker passwords, a worker token or an active AI key. It does not require opening a VPS port. It connects OUTBOUND to your website over HTTPS. Install only after the website contains these matching VPS endpoints.

## What is actually implemented

- Website endpoint `/api/cb/vps/poll`, private admin `/api/cb/owner/vps` status/credential/command/stop/revoke endpoints, server-only workers/commands tables.
- Windows Python worker uses official MetaTrader5 connector against the demo terminal ALREADY logged in. No broker password collected/stored. It verifies actual login, exact server, demo mode and company containing Exness before reporting account data. If terminal changes account, reports stop exposing account figures.
- Reports every roughly 5–6 seconds (backoff to 60s on temporary errors): MT5 health, actual balance/equity/margin/positions/recent deals and last closed 120 M1 bars/latest quote. Worker online expires after 45s without report. VPS online means this worker reached the backend, not an independent ping/remote-desktop check.
- Dedicated **cbvps_** credential is bound to current website user + exact account/server/symbol. DB stores hash only. Existing **cbmon_** chart credential not rotated or promoted to execution. Worker requests carry no member UUID selector. No raw errors/passwords/tokens logged.
- Three owner-queued instructions: PROBE (read-only), EVALUATE (strategy/risk/broker precheck, NO order), DEMO_ENTRY (one candidate entry IF all checks pass and locally enabled). Uses original closed-M1 breakout/EMA9/21/RSI14/ATR research rules, NOT external AI. WAIT is valid. No invented/fixed BUY to demonstrate activity.
- Durable server delivery and local SQLite claim-before-call. Repeat command never re-executes. Unknown/partial/crash states remain blocked for manual reconciliation, not blind retries. Initial rollout permits at most ONE confirmed demo entry per durable worker installation/server account. Reinitializing/deleting state to evade this limit is unsupported.
- Broker/demo identity, lot/step/SL/TP/price drift/actual margin/order_check/commission checks, conservative existing risk planner, local manual execution opt-in, website explicit instruction + session/news review. These checks don't guarantee max realized loss: gaps/slippage can exceed planned stops.
- Broker success code is followed by a check for a matching magic/symbol position with positive SL/TP. If not found, UNKNOWN and blocked. ACKNOWLEDGED is not proof of later profitability or that every protective field exactly equals requested values. Returned broker tickets/report must be checked directly in terminal.
- Reports actual positions/history after entries close via broker stops, but **no remote close/modify/trailing/break-even/flatten command** in this version. Stop blocks future dispatch; a delivered/in-flight order may still complete. No continuous robot, AI-driven execution or institutional HFT performance claim.

## Before you start — all on the Windows VPS, not your phone's local Windows

1. Keep desktop MT5 installed and signed into your ONE Exness demo account. Record the login number, exact server and gold symbol privately. Earlier screenshots showed Exness-MT5Trial10 and XAUUSD; confirm YOUR terminal. Do not buy a new VPS or reuse a real account.
2. Keep existing chart EA for monitoring. Do NOT attach the separate Strategy Tester-only research EA to this terminal. Do NOT run the old password-connection worker/another order controller against the same account. The new outbound worker has no strategy EA to install; it calls MT5 via the official Python connector.
3. Install official **64-bit Python 3.13** from https://www.python.org/downloads/windows/ if absent, selecting Add Python to PATH. Record full python.exe path (not Microsoft Store alias). Package pins MetaTrader5==5.0.6231; actual Windows wheel compatibility/install must pass, never use an unofficial connector mirror. Code cannot remotely install this for you.
4. Review Windows security: updates, a unique Windows login, RDP Network Level Authentication/provider firewall restricted to your address, no public Python/DB/listener ports, encrypted disk/backups and protected terminal directories. DPAPI protects the worker credential for the same Windows identity/machine, not a compromised administrator. MT5 may cache its broker credentials; protect terminal storage. No remote RDP capability exists in this chat.

## A. Website deployment first (one-time)

These files are published in the worker PR based on main. Merge and verify its actual cb-yfyn production build BEFORE generating the new worker credential. Existing website/monitor remains functional without installing this package. Worker endpoints are new implementation, not assumed to exist merely from this document.

In website Administration → **Connection setup → Windows VPS connection**:
1. Expand **One-time worker credential setup**.
2. Enter your demo login, EXACT server and exact symbol. Generate dedicated worker credential.
3. Keep the value private; you will paste it into the Windows installer's hidden prompt. Don't paste in chat, GitHub, source or screenshots. This is free and does not change existing chart token.

No new shared Vercel secret is required: the backend generates/stores only the worker hash. Existing Supabase URL/public/server keys and POSTGRES_URL remain in place. Application initializes `cb_vps_workers` and `cb_vps_commands` with RLS enabled/client grants revoked; SQL baseline in `lib/db/migrations/20261221_outbound_vps.sql`. It changes no old records. Actual database deployment/permissions still require readiness testing; don't run an unrelated old full schema.

## B. Install the package once

1. Download **Coyn-Booster-Outbound-Windows-Worker.zip** inside Edge on your VPS. Extract it. Open the extracted worker folder (contains Install-Outbound.ps1).
2. In that folder click File Explorer's address bar, type `powershell`, press Enter.
3. Paste the complete line below and press Enter:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\Install-Outbound.ps1
```

This sets execution policy only for the launched process, NOT your global machine policy. Read/review scripts before executing downloaded code. The installer prompts for:
- Full installed python.exe path.
- Full already-logged-in demo terminal64.exe path (MT5 File → Open Data Folder is the data folder, NOT necessarily executable location; use MT5 shortcut Properties → target if needed).
- Demo account number, exact server, exact gold symbol.
- Actual round-turn commission per LOT in account deposit currency. Leave blank if unknown: monitoring/probe works; evaluation/orders refuse rather than assume free pricing. 'Zero spread' does not establish zero commission.
- Dedicated **cbvps_** credential via a hidden secure prompt, never broker password.

It creates a private folder `%LOCALAPPDATA%\CoynBoosterOutbound`, restricts ACLs, creates venv, installs official connector, stores nonsecret config plus DPAPI `worker-secret.xml` bound to your Windows user, copies runtime modules and starts **READ-ONLY** mode. If a step fails, it stops; send only the redacted error code, no config/token/secret file. Script/package have not been run on Windows here.

## C. Verify connection before any order

Leave worker and demo MT5 open. Website → same signed-in admin that issued credential → Connection setup → Windows VPS connection:
1. Click Check VPS connection. Expect worker fresh, matching demo/MT5, recent heartbeat, actual account currency/balance/equity and latest quote. Compare with MT5 Trade tab. The already-working chart monitor is a DIFFERENT status; it does not prove this worker connected.
2. Send **read-only test**. Expect PROBE → finished → PROBE_OK / READ_ONLY_OK, no broker order/deal. A queued record is NOT proof. No real funds/order request for this test.
3. Record redacted status/result screenshot if failed. Don't share credential or Windows/MT5 passwords. A stopped process/no heartbeat is offline even if VPS itself exists.

## D. Optional read-only strategy evaluation

Only after C passes, confirm actual broker commission in local config, review current session/news conditions yourself, and choose Evaluate once · no order. This is your explicit manual safety review, NOT a connected economic-calendar provider. It evaluates real CLOSED M1 bars once, computes conservative lot/SL/TP and calls broker order_check, never order_send. Result can be WAIT, RISK_REJECTED or DRY_RUN. Wide spread, stale/gapped candles, existing positions/pending orders, too-small account, invalid stop rules, unknown commission or insufficient margin correctly BLOCK. Do not weaken checks to force a trade.

## E. Optional ONE demo entry — no unattended/live trading

The initial task authorized a demo test, but installation defaults disarmed. Only take this step when you deliberately want a position on demo, C/D pass and can watch/manage it:

1. Stop read-only worker using Ctrl+C. **Do not delete state/SQLite files.** Confirm no duplicate process.
2. Run from extracted folder:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\Start-Outbound.ps1 -AllowOneShotDemoOrders
```

3. Type `AUTHORIZE ONE-SHOT DEMO COMMANDS` ONLY if you intend to arm the worker locally. Restart/automatic scheduled startup always returns read-only.
4. Enable MT5's algorithmic/expert trading permission for this Python demo execution test; leave DLL imports OFF. Monitoring-only chart EA does not need Algo Trading, but the connector's order_check/order_send requires terminal/account permissions. No other execution EA/controller may be attached.
5. Website shows local execution enabled only after fresh worker report. Review session/news checkbox, then Request one validated demo entry and confirm. Server binds user/account/symbol, limits frequency and expires command in 30s. Worker checks expiry immediately before broker prechecks; an in-flight order cannot be guaranteed canceled by Stop.
6. A genuine qualifying signal may NOT occur. WAIT is success of a safe no-trade decision, not a reason to invent one. If ACKNOWLEDGED, verify actual order/deal/position, volume and broker SL/TP directly in MT5 and next worker report. You can manually close in MT5 or let demo protective orders act; account history updates on later reports. Stop new instructions does not close a position.
7. After test: Ctrl+C locally, disable Algo Trading, restart without AllowOneShotDemoOrders. Do not reset/delete state to allow more entries. Unknown/partial/delivered-without-result states require reviewing terminal/history manually; no automatic unlock/retry is provided.

## F. Recovery/startup (READ-ONLY only)

Network errors retry outbound reports with bounded backoff; HTTP401/403/409 stops (wrong/revoked/binding mismatch). It never follows redirects carrying credential. Use https://www.coynbooster.site exactly; root redirect is not followed. Temporary terminal disconnect attempts reconnect to same local saved session, no password replay or identity switching. Commands expire; processed IDs/uncertain states survive restart. Process file lock prevents duplicate workers using same state directory.

Optional at-logon task registration from extracted folder:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\Register-OutboundStartup.ps1
```

Uses current interactive Windows user, restart settings and **no demo-order flag**. Desktop MT5 needs an interactive session; not a headless system service guarantee. Windows restart/sign-out differs from RDP disconnect. No auto-login/password storage setup is performed. Task name: CoynBooster-Outbound-Demo-ReadOnly. In Windows Task Scheduler you can stop/disable it. Confirm reboot/logon/terminal restoration/read-only status yourself before relying on recovery. Installer/script not actually Windows-tested by agent.

## Firewall/environment summary

- VPS outbound TCP443 and DNS to final website; package install access to official Python/PyPI/MetaQuotes dependencies. No inbound 8090/5000 or new public listener. RDP inbound restrict to your IP through provider/Windows rules, don't expose to everyone just for this worker.
- Website uses existing Supabase/POSTGRES environment. No Exness Open API/MetaApi/AI key required for worker or read-only PROBE.
- VPS launch sets `CB_VPS_WORKER_TOKEN` transiently from encrypted store, clears launcher environment at exit. No managed key is printed. config.json names: APP_URL, LOGIN, SERVER, SYMBOL, TERMINAL_PATH, STATE_DIRECTORY, COMMISSION_PER_LOT. Broker password stays in local terminal, not config.
- Python log shows only allowlisted error/HTTP codes. No endpoint/database/password values in diagnostic upload. DPAPI store must never be committed or copied to another identity as a plaintext workaround.

## Tested versus NOT tested

Automated tests use a fake MT5 terminal, mocked database/transport and existing research fixtures: real-mode/account mismatch rejection; no orders by default; read-only probe; explicit local demo opt-in; one-shot broker ack/protective check; wrong/missing protection becomes UNKNOWN; duplicates/crash/stale/expiry/stop locks; schema/hash/freshness/owner boundaries. Node builds/typechecks/runtime routing checks must pass. Tests are not Windows installation, SQL transaction integration proof or an actual Exness order.

**Requires your participation:** deploy/merge worker PR, create dedicated credential, run installer on VPS, compare actual account data, send PROBE and return result. Actual Windows/MetaEditor/VPS desktop/broker access unavailable to agent. No claim an order or connection succeeded before your terminal and backend acknowledge it.

Still unfinished beyond this package: continuous automatic AI trading, multi-user/other-broker execution, authenticated remote close/modify/flatten, reliable live calendar, complete restart reconciliation/unlock tooling, broker rejection/slippage/latency measurements, strategy profitability/HFT proof. The installed MQ5 remains EXACT monitoring version. No real-money execution is enabled.

### Package integrity and pre-release review fixes

ZIP generation uses scripts/package-outbound-worker.py with an explicit source allowlist and SHA256SUMS.json, never local config/secret/state. Installer's connector import check is a Python FILE, not a fragile Windows PowerShell -c string. Adapter rechecks short-lived permit after broker precheck and immediately before sending after durable intent commit; delay-expired permits do not send. UI cached online status expires independently and failed refreshes clear online. No actual Windows execution is claimed from these fixes/tests.
