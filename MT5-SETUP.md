# MT5, exact MQ5 source and Windows VPS

## New outbound-only Windows worker (separate from the installed MQ5)

See [workers/mt5-monitor/OUTBOUND-WINDOWS-SETUP.md](workers/mt5-monitor/OUTBOUND-WINDOWS-SETUP.md) for the complete new package. It polls final HTTPS /api/cb/vps/poll with a dedicated account-bound cbvps_ credential, no inbound listener, and uses the logged-in terminal via official Python connector. Default read-only PROBE/EVALUATE; a locally and website-authorized one-shot DEMO_ENTRY may execute ONLY if original strategy/risk/broker checks pass. No real accounts or automatic live activation. Persistent uncertain results fail closed. Separate optional startup is read-only. This is source-tested, not actual Windows/VPS/Exness acceptance. Existing cbmon_ chart token and exact MQ5 are preserved. No remote close/modify/trailing/flatten in this increment.

## Preserved source and roles

**`mt5/CB_MT5_Monitor.mq5` is preserved byte-for-byte from the previously committed export** (baseline Git revision `43aa3d9`). No invented trading commands or simplified replacement were added during consolidation. Token is deliberately blank. Its generator is `artifacts/coyn-booster/src/lib/mt5-bridge-ea.ts`; parity test `tests/shipped-mq5.test.ts` verifies the export, including its XAUUSD default. See `mt5/README.md` for full function-by-function operating notes.

Website lives on Vercel; desktop MT5 and EA live on the owner's Windows Server 2025 VPS. There is **no requirement to run the Python service alongside the chart EA**. The chart EA calls the website directly over outbound HTTPS; the Python monitor and local demo-order adapter are separate preserved prototypes, not a second required connection layer.

The owner already attached an updated monitoring EA and reported dashboard success; production logs observed accepted heartbeats. Do not force a working installation/token to be replaced merely to complete this repository cleanup. No remote RDP operation/MetaEditor compiler was available to the coding agent.

## Inputs (exact MQ5 names)

| Input | Current default / purpose |
|---|---|
| BridgeUrl | `https://www.coynbooster.site/api/cb/bridge/heartbeat` — final canonical HTTPS endpoint, no redirect needed |
| BridgeToken | Empty in source — copy privately from authenticated admin setup; account-bound monitoring only |
| SyncSeconds | 3 in source; timer enforces minimum 5 seconds |
| DefaultPair | XAUUSD in standalone export; exact terminal symbol required. Metadata only, not an entry strategy |

No account password or administrator password is embedded. The terminal is already logged into the intended demo account. The screenshot's Exness-MT5Trial10 server is not a universal server catalog. Do not substitute another server/symbol without verifying the terminal and token binding. Website login/password/server brokerage authentication remains unimplemented.

## What is sent and accepted

OnInit validates HTTPS, token length and demo mode, starts timer and sends a report. OnTimer repeats; before sending it checks terminal connection/demo mode. Report: account login/server/mode/currency, balance, equity, free and used margin, floating P&L, up to 200 open positions with prices/stops, recent closing deals in a 30-day window, wins/losses/net-closed totals. Broker timestamps are reported without guessed UTC offset. Current standalone EA does not send candle/tick strategy inputs or leverage; Python diagnostic can read leverage, but no website UI should invent it.

JSON POST uses `X-CB-Bridge-Token`. Website stores only token hash, verifies exact account/server/demo snapshot, checks user suspension, bounds the payload and receives at most one accepted report per two-second throttle window. Data is scoped to authenticated website UUID; status expires after 60 seconds without fresh report. Token is not independent broker attestation and its holder could forge their own telemetry. HTTP 200 means report accepted, not broker execution.

**Not handled:** order entry/close/modify; AI decisions; chart strategy; execution commands; break-even/trailing; exactly-once reconciliation; broker-password login; live trading. Chart says Order execution DISABLED intentionally. Website Start remains unavailable. Never enable order capability just by changing this text.

## Windows one-time installation/recovery (only if needed)

1. Connect to Windows using RDP yourself or with a trusted administrator. Don't send administrator/broker passwords in chat. Keep Windows patched; use unique credentials, NLA and provider firewall/source-IP restrictions for RDP. Do not expose MT5/Python/database ports to the internet.
2. Install official desktop MetaTrader 5; log directly into the authorized demo account with exact broker server. Generic MT5 still needs a compatible broker account and correct symbol contract.
3. MT5 File → Open Data Folder → MQL5 → Experts: copy the exact `mt5/CB_MT5_Monitor.mq5`. Open with MetaEditor and Compile (F7). Actual compile results must be checked on Windows; source tests are not compilation.
4. Tools → Options → Expert Advisors: allow WebRequest for `https://www.coynbooster.site`. Keep DLL imports and Algo Trading **OFF for this monitoring-only EA**. No inbound HTTP listener/firewall port is needed for its outbound HTTPS. Check DNS and outbound TCP 443 access and Windows clock synchronization. Never put IP/RDP address/server/password into WebRequest allowlist.
5. Attach once to a demo chart. Privately set BridgeToken issued by the same signed-in website account bound to the terminal; confirm URL and symbol. Replacing a token invalidates the old one. Never publish token-containing .set files.
6. Leave VPS/MT5 running; compare website Overview freshness/account/balance/equity with terminal. Do not keep attaching multiple copies or generating tokens when telemetry is already working.

## Automatic startup and recovery

For chart transport, test the Windows user's startup/logon method that launches the exact MT5 executable/profile; MT5 is a desktop application and needs a functioning user desktop session. Do not assume a boot service with no desktop can run it correctly. Validate saved demo login/EA persistence, terminal restart and WebRequest after reboot. RDP disconnect is not the same as Windows sign-out; do not assume unattended boot/logon/session recovery has been configured.

Preserved Python `Start-Personal.ps1` and `Register-PersonalTasks.ps1` are a different candidate path: DPAPI local secret vault, private loopback service, interactive-logon tasks with restart settings. They have not been run/verified on the owner's Windows host, still reference legacy Clerk/backend assumptions and must not be installed as if they match new Supabase chart transport. Do not run two order-capable controllers. No private runtime.json/secrets.xml belongs in Git.

## Troubleshooting without exposing secrets

| Symptom | Check |
|---|---|
| Initialization refused | Actual demo mode, HTTPS and nonempty valid private token; don't remove validation |
| WebRequest -1 | MT5 GetLastError, allowlisted final HTTPS origin, network/TLS, terminal mode; don't disable TLS |
| HTTP 401 | Revoked/wrong-format token, missing user or suspension; verify same binding privately |
| HTTP 409 | Exact terminal account/server differs from stored binding |
| HTTP 400/413 | Invalid/oversized snapshot; inspect redacted shape, not credentials |
| HTTP 429 | Duplicate EA instances or reporting too fast |
| HTTP 503 | Website storage/config availability, not evidence password is wrong |
| Chart 200, website empty | Same website UUID that issued token, freshness, API response, admin Overview vs member route; don't rotate blindly |
| Reports stop after reboot | Desktop/session/startup/profile/EA loaded and terminal connected |
| No trades | Expected: shipped EA is monitoring-only; execution must be built/tested, not enabled via hidden setting |

## Next execution work

Follow HFT-STRATEGY-REQUIREMENTS.md and NEXT-STEPS.md. Add authenticated activation/commands, local broker checks, protective orders, durable reconciliation and measured demo acceptance before any Start switch sends orders. Preserve the exact monitoring source in Git history; a future execution EA must be explicitly versioned/reviewed, not smuggled into a monitoring update.
