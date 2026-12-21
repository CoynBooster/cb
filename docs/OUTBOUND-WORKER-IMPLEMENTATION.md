# Outbound VPS worker implementation and acceptance status

**Release evidence:** see [OUTBOUND-RELEASE-VERIFICATION.md](OUTBOUND-RELEASE-VERIFICATION.md) for the exact deployed source, completed checks, package delivery and remaining Windows/operator acceptance. Production release is not a claim that the worker is installed on the VPS.


Base: verified merged main f30f3b0b8462fefebde92ba54fa1540114923fd7. Active website/backend origin https://www.coynbooster.site (apex redirects). cb-yfyn TanStack Start server is the active /api/cb API and uses existing Supabase/Postgres configuration. Exact current values were NOT read/exported. Exness Open API remains separate/unchanged. No website rebuild/redesign beyond one private connection-status panel.

## New files and integration points

- `artifacts/coyn-booster/src/lib/vps-protocol.server.ts`: strict credential/binding/heartbeat/command/result schemas and freshness.
- `vps-api.server.ts`: separate worker/command DDL, authenticated outbound poll and owner-scoped provisioning/status/command/stop/revoke.
- `site-api.server.ts`: routes outbound poll before session auth (dedicated credential only), protected owner routes after existing owner auth, ensures additive VPS DDL.
- `components/cb/VpsConnection.tsx`: private status/credential/test/stop/results panel in existing Administration → Connection setup; ControlConsole imports it. Member bot/legacy monitor untouched.
- `lib/db/migrations/20261221_outbound_vps.sql`: exact parity-tested additive SQL; RLS + no client grants, no existing row deletion. No manual hosted migration performed before release.
- `workers/mt5-monitor/outbound_worker.py`: outbound polling/recovery, exact actual demo identity and Exness-company check, MT5 data, local command/result journal, conservative one-shot order path using existing original planner and demo adapter.
- `Install-Outbound.ps1`, `Start-Outbound.ps1`, `Register-OutboundStartup.ps1`: private DPAPI/ACL installation, official connector venv and read-only-at-logon recovery. Windows execution NOT tested in this environment.
- `OUTBOUND-WINDOWS-SETUP.md`: complete beginner/operator instructions, URL/env/input/firewall/secrets/MT5/command semantics/troubleshooting and limits.
- `tests/vps-protocol.test.ts`, `test_outbound_worker.py` and additions to route-auth/built-server tests.

## Security/communication semantics

Worker credential prefix cbvps_, 256-bit randomness, SHA256 stored server-side; issued only in signed-in authorized owner context, bound to account/server/symbol/current generation. No raw worker token in SQL/logs/source. It never reuses/rotates the user's existing cbmon_ chart token. VPS has no new inbound HTTP/WS listener; only outbound HTTPS POST `/api/cb/vps/poll`, no credential-bearing redirects. No backend env secret value needs to be copied into chat: worker secret is generated in private UI, pasted into local hidden installer prompt, stored encrypted with Windows-user DPAPI plus ACLs. Worker processes need access in memory; DPAPI/OS security is not protection from a compromised Windows administrator or terminal credential cache.

Existing website Supabase credentials and Postgres pool used. New tables cb_vps_workers / cb_vps_commands are server-only and keyed by authenticated website UUID, not browser-selected owner UUID. Incoming workers can report/query only their token binding, cannot create commands or call website owner APIs. Server checks auth user still exists/not banned. Account mode derived from terminal, real accounts rejected. Client report is trusted worker telemetry, NOT independent broker attestation.

Server transaction locks worker row, records result, bounds report bytes/shape and poll cadence, checks account/server/symbol, honors maintenance/stop and command expiry. Delivery is repeatable until acknowledgement/expiry; local durable claimed IDs prevent replay. A missing/unknown/partial result stays blocked—no automatic unlock/force retry. Expires unclaimed queued instructions; a delivered/expired uncertain instruction remains a conservative barrier. A credential/binding change does not clear unresolved risk. One current owner can queue only ten instructions/hour and one confirmed demo entry; default only read-only PROBE/EVALUATE.

Stop is **stop future dispatch**, not guaranteed cancellation of already-delivered work or flatten. Worker reports last server stop it observed on next heartbeat; UI distinguishes freshness/ack from the server's requested state. Network errors retry REPORTS only, never unacknowledged broker sends; authentication/binding rejection stops process. Redacted last communication error category is reported once connectivity returns; an offline VPS cannot report its current network failure, and the field represents last observed category since worker start, not complete incident history. Offline status is not independent proof whether VPS or its Python/MT5 process failed.

## Demo order scope

Original deterministic closed-M1 breakout/EMA/RSI/ATR strategy, no LLM, no random/fixed test orders. PROBE reads actual terminal identity/report only. EVALUATE performs strategy/planner/prechecks without submission. DEMO_ENTRY requires local command-line flag + typed confirmation AND a fresh website-reviewed one-shot request + actual signal. One-position/pending order cap, real quote/cost/risk/lot/stop/filling/margin/order_check gates, committed intent before order_send, no blind retry. One confirmed actual demo entry per durable installation/owner in initial rollout. State deletion to repeat is unsupported.

Risk anchors begin when this worker first observes account equity; historical realized losses/news/calendar are NOT independently imported. One entry is permitted specifically to bound this incomplete acceptance rollout. No continuous trading, full streak history, M5 strategy selection, AI-driven signals, remote close/modify/BE/trailing/flatten or automatically reconciled unlock. Broker SL/TP remain responsible for the open test position unless owner manages it in MT5. Magic/symbol/protection presence is checked after broker acknowledgement; missing position/protection becomes UNKNOWN, not presumed safe or auto-resubmitted. Partial fill/error is conservatively UNKNOWN. No exactly-once distributed execution proof or guaranteed maximum loss. No HFT/profitability claim.

## Verification

Local regression suite at implementation: 92 TypeScript tests + 65 Python tests pass (mock DB/fake MT5; counts rerun before publication). Workspace typecheck/build and built-server route/isolated-preview smoke pass. Existing MQ5 SHA256 abba82e1e4a3c927c78af786af575f9d3d6c92945da2b0ff689a6fe9102fabd1 unchanged. No broker secrets/API credentials used, no actual order sent. Dedicated protocol tests cover wrong/chart tokens before DB, account mismatch, honest offline status, expiry/schema/binding, missing owner freshness, server-only schema parity. Python tests cover read-only probe, failed/real/other broker identity, local disarm, precheck-only path, simulated order protection, lost/unknown/crash duplicates and stop/expiry.

Mock tests do NOT validate a real Postgres transaction deployment, Windows PowerShell/DPAPI/scheduled-task operation, MetaTrader connector package installation, terminal restore, live quote correctness, real Exness account authentication/permissions, actual order/fill/SL/TP, broker latency, slippage or profitability. These require owner's Windows installation and direct terminal comparison. No desktop/RDP tool exists in this session.

Release/browser/hosted endpoint checks and exact commits are recorded on the pull request. Do not promote the isolated layout preview (CB_PREVIEW_SHOWCASE=true) as production. An actual-app production build must have this flag absent. No raw token or current account financial records should be exposed in verification screenshots.

## What the owner must do (one grouped flow)

After matching website implementation is deployed: private Administration → Connection setup → Windows VPS connection → generate dedicated credential for exact personal Exness demo. Download package on VPS, run Install-Outbound.ps1, supply nonsecret paths/account binding/commission plus private credential to hidden prompt. No broker/VPS password in code. Start in read-only mode, confirm fresh status and compare actual balances/quote, send PROBE and inspect PROBE_OK. This is the first acceptance milestone. Only after that deliberately consider local + website one-shot demo entry, if real strategy conditions occur. If no opportunity, keep WAIT; use labelled local paper demo for simulation instead.

Optional read-only scheduled startup is at interactive Windows logon, not a headless boot/auto-login guarantee; manual order activation never auto-restores. Do not run multiple order controllers. Existing chart EA may keep monitoring but must not be replaced or given new order commands. No extra VPS, MetaApi or AI subscription is needed for PROBE.

## Completion claim

This worker package is implemented source, tested locally and prepared for real installation. **It is not yet a demonstrated Windows/VPS/Exness connection or broker execution.** Actual setup/first heartbeat/read-only instruction/broker test needs the owner, with redacted results. Main integration follows the new PR; publisher cannot merge. Deployment does not install or start Windows processes. No live-money authorization or hidden change to existing tokens/data/domain.

## Pre-release review corrections

Review found a slow broker order_check could consume the original demo permit, stale UI status after failed refresh, and Windows PowerShell -c quoting ambiguity. Reused demo adapter now refreshes time after order_check AND immediately before order_send after DB commit; expired permission records NOT_SUBMITTED_EXPIRED without broker call. Tests simulate both precheck and final-boundary delay. VPS UI invalidates cached online on any failed refresh and independently expires heartbeat with a browser timer. Installer calls a separate check_connector.py file (no nested Python -c string quotes). Package generator includes it explicitly. These are source/mock verified, not a claim of running PowerShell in Windows. Exact reviewed commit/hosted results on PR.

Final pre-send boundary also re-reads demo account/login/server/trading permissions, quote age/drift and account exposure after broker precheck/intent commit. Operator account switches or a new manual position block without order_send, regression-tested. This narrows a non-atomic external-terminal race; it is not a claim of full OS/terminal concurrency isolation or distributed exactly-once execution.
