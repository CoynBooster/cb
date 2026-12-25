# Finish Coyn Booster — final handoff for the owner and next developer

**Read this first. This is Markdown documentation (.md), not an EA (.mq5).**

The owner asked for a usable automated scalper. That was NOT delivered as a complete accepted system. Earlier progress claims repeatedly overstated completion and caused unnecessary setup/reinstall/key-generation loops. Do not repeat them. Finish missing functionality, preserve working services, show evidence, and use beginner-friendly grouped instructions rather than asking the owner to debug long commands from a phone.

## 1. Start from the correct source

- Repository: **CoynBooster/cb**, branch **main**. Old eazyxpro/cb is NOT the destination.
- Verified starting main for this documentation: **5ade8e7edb252bdac7f88ef9884010d41a7baded**, merged PR5. PR4 added bounded scanning; PR5 contains the data/backtester and actual negative recorded-price sample results. These PRs are merged, not pending. Inspect current Git state before changing anything.
- This handoff is a separate docs-only follow-up. Until its PR is actually merged, do not claim this handoff is in main. Never overwrite newer main changes or silently delete branches/data.
- A Git merge, passing tests or READY deployment is NOT installation on Windows and NOT broker-trade acceptance. Report GitHub/Render/Windows versions separately.

## 2. What the owner actually wants

A clean phone-accessible website: **register/login → connect a broker account once → saved account visible → choose lot ceiling → Start/Stop on the SAME screen**. No technical bridge/URL/token/RDP/Python/risk-draft clutter for members. Administration holds configuration, users, delegation, support and diagnostics; verified admins can also use member features. Profile, email/name/settings and Sign out must be visible. Keep the approved black/emerald/gold coin branding. No unnecessary redesign, duplicate navigation or false connected/running labels.

### Later RouterLab authorization — 2026-12-25

The owner explicitly authorized an optional server-side RouterLab advisory review after a locally qualified candidate passes existing demo-worker risk checks. This supersedes the older “no external AI API key” restriction only for that review; it does not authorize an AI-controlled order, changed order parameters, live execution, member execution, a Windows VPS, or a second engine. The deterministic strategy research mandate below still applies. The RouterLab source integration is present, but no key was available and no real provider response has been tested. See [the current implementation status](docs/INTEGRATION-IMPLEMENTATION-STATUS.md).

Desired underlying trading system: deterministic **XAUUSD and BTCUSD M1/M5 scalping**, activity only on valid setups, M5 context/M1 timing. Do not quietly make the local engine depend on an AI subscription/model. No RouterLab connection currently controls or validates a demo candidate; existing contextual-AI adapters are separate.

Latest explicitly staged order: **(1) data/backtester → (2) exact strategies → (3) independent confluence → (4) demo bot → (5) prop section**. Show results and obtain owner OK after each stage. The subsequent request to actually run a historical test was fulfilled only for the small sample below, not all stages. Ask before changing this staged mandate. No real-money automation is authorized. No guaranteed profitability, 90–95% win rate or institutional HFT claim.

Complete requirements, including all strategy families, are preserved in [SCALPING-ACCEPTANCE-SPEC](docs/SCALPING-ACCEPTANCE-SPEC.md). Read it instead of guessing from abbreviated chat text.

## 3. Current architecture — do not rebuild it

| Component | Code / role / important boundary |
|---|---|
| Website and active backend | `artifacts/coyn-booster/src/`, React/TanStack Start/Nitro; Node24/pnpm workspace. `src/server.ts` + `src/lib/site-api.server.ts` route `/api/cb/*`. Not just a static React bundle. |
| Website auth/database | Existing owner-controlled Supabase Auth/Postgres. Direct backend SQL and verified Supabase sessions, server-only secret/service keys, RLS/client grants restrictions. Keep users/auth IDs/records; no new database needed just to change web host. |
| Current host reported by owner | **https://cb-3gcb.onrender.com**. Site has migrated from Vercel; app source in `artifacts/coyn-booster`, monorepo build runs at root. Vercel resources still exist but deployments reported account-blocked. Do not treat old Vercel dashboard capture as current Render version. This handoff makes no external deployment change. |
| Private admin route | `/cb-control-10111-no-access`; server authorization matters, not obscurity. Top-owner rules/delegation in `site-owners.ts`; do not grant owner access solely from unverified typed email. |
| Bot/member UI | `src/components/cb/MemberWorkspace.tsx`, `ScalpingControls.tsx`, `SiteAuth.tsx`. New panel reads owner-only VPS API; ordinary-member execution is NOT completed by changing UI visibility. |
| Active outbound Windows worker | `workers/mt5-monitor/outbound_worker.py`, `demo_order_adapter.py`, `demo_scalper.py`; `Start-Outbound.ps1`. Polls website outbound HTTPS, reads already-logged-in MT5 via official Python connector. No inbound VPS trading ports needed. |
| Worker protocol/backend | `src/lib/vps-api.server.ts`, `vps-protocol.server.ts`, `vps-health.ts`, `scalping-session.server.ts`. Credentials bound to website identity + exact terminal account/server/symbol; hashed server-side. |
| Worker durable state | Private Windows `%LOCALAPPDATA%\CoynBoosterOutbound`: `app`, `venv`, `config.json`, encrypted `worker-secret.xml`, `state` SQLite intent/command/risk journals. DO NOT DELETE/RESET: unknown/in-flight/order caps survive restart deliberately. Never commit or request private secret files. |
| Chart EA | Exact `mt5/CB_MT5_Monitor.mq5`, generated by `src/lib/mt5-bridge-ea.ts`, telemetry ONLY, no trading commands. Chart token is NOT worker credential. Preserve exact existing file and generator parity. Read [MT5-SETUP](MT5-SETUP.md). |
| Other MQ5 research | `mt5/research/CB_PDF_EMA_Tester.mq5` is Strategy Tester-only, not the installed order bridge. Source/provenance checks are not MetaEditor compilation. |
| Legacy services | `artifacts/api-server` (Express/Clerk), `worker.py` inbound/verification path, MetaApi/Deriv code, old scanner/payments are distinct/incomplete legacy integrations. Do not deploy or assume Supabase IDs match old Clerk IDs. Choose active outbound path; avoid competing order controllers. |
| Exness Open API | Preserved in `artifacts/api-server/src/lib/exness.ts`; separate account-scoped integration, not interchangeable with MT5 login or worker token. No actual Open API trade was verified. Don't require these keys for worker heartbeat. |
| Research | `research/scalping/` cost-aware offline tick simulator/export/audit; `workers/mt5-monitor/strategy_registry.py` local PDF draft/review rules; `docs/research/hft/` originals/provenance. Not a completed website strategy-learning product. |

Deployment values and migration details: [ENVIRONMENT-SETUP](ENVIRONMENT-SETUP.md), [DATABASE-MIGRATION](DATABASE-MIGRATION.md). Review provider values privately at their host, never read/print/export them into chat, commits or AI prompts. Existing exposed old credentials must not be reused merely because they appear in historical chat.

## 4. What has actual evidence versus what only exists in source

### Observed by owner on Windows + Render (earlier in this session)

- Official MetaTrader5 Python5.0.6231 installed successfully on Windows Python3.14. This is not an instruction to reinstall Python3.13.
- MT5 initialization/account access True; reports collected with terminal error NONE.
- Dedicated worker credential eventually authorized: heartbeat HTTP200, repeated `Worker report accepted; MT5=connected`.
- Website showed worker online, matching bound Exness DEMO, account balance/equity and fresh XAUUSD quote, no terminal/communication errors.
- Website PROBE finished **PROBE_OK / READ_ONLY_OK**. EVALUATE first rejected unknown commission, then returned **WAIT / NO_SIGNAL** after owner supplied commission7 USD/lot round trip for their current RawSpread gold account.
- This is evidence of that particular connection AT THAT TIME. Latest screen later showed OFFLINE and old-worker capability warning. Do not claim it is online now without checking actual fresh reports. No actual Exness broker order ticket/fill was verified.

### Implemented but not accepted end-to-end on owner's terminal

- Demo-only one-shot entry adapter invokes broker prechecks/order submission only with local and website authorization. Max ONE acknowledged entry per durable installation/server history; unknown/partial/in-flight states conservatively lock. No automatic unlock/reset.
- Bounded scanning PR4/main373b60e: website Start can request up to TEN minutes, evaluate each new completed M1, continue on WAIT, stop after first acknowledged entry, rejection/unknown, expiry, Stop, reporting gap/disconnect/restart/generation change. Not a continuous repeated-entry production robot.
- Needs a compatible worker advertising `bounded-scan-v1`, fresh boot identity, exact account binding and local authorization. Default old launch is read-only; website cannot override it.
- Worker update source: `Update-Scan-Worker.ps1` + `scripts/package-scan-update.py`. Designed to preserve Render APP_URL, commission, credentials/state and back up old app. Its real Windows execution was NOT confirmed by owner. Source/hash/mock tests are not an installed upgrade.
- Website worker account/status persistence repairs are merged. Password-based universal account provisioning is not accepted/complete; current working route relies on MT5 already logged in locally.

## 5. Immediate user-visible blocker — FIRST diagnostic task

Owner sees bot panel OFFLINE + "installed worker needs bounded-scan update". Prior old panel also appeared before Render updated. Do not ask them to enter password or generate more keys.

1. Verify currently deployed Render Git commit and whether process is healthy. Inspect current files/branch first, read actual authenticated worker status with owner's participation (do not impersonate their session).
2. Distinguish **missing/stale heartbeat**, endpoint/config/storage error, unsupported old capability, boot/generation mismatch and local disarm. Current UI treats failed status fetch as offline; absence of capability on a missing report is NOT proof an installed worker is old. Improve that diagnosis without weakening checks.
3. Compare installed app VERSION/HASHES and report capabilities with deployed protocol. The earlier package1f911ca predates bounded sessions. Provide ONE tested, versioned, double-click upgrade/launch path, persistent error window and clear version/result. Do not repeat long phone-pasted PowerShell instructions, silent launcher windows or generate files with hidden path escapes.
4. Preserve `%LOCALAPPDATA%\CoynBoosterOutbound` settings/key/state and existing MQ5. Never reset token/binding/state to bypass uncertainty. Do not rerun Install-Outbound blindly: it can rewrite old default hostname. The owner changed APP_URL to Render and commission7 locally; keep them.
5. Read-only PROBE must work again and show exact binding/freshness before any execution test. Then follow owner-approved demo/research stage; no automatic trading on reconnect, updater run or logout/login.
6. Stop website dispatch is NOT acknowledged terminal stop/flatten, nor guaranteed cancellation of already delivered order. Existing positions need broker stops/MT5 handling until proper reconciliation/exit engine exists.

Avoid premature fixes: no unsupported assumption that Exness key, Python reinstallation, unrestricted leverage or disabled TLS/firewall is needed. There was a real credential mismatch resolved by copying exact current website-generated worker credential into local encrypted store; repeated rotation made troubleshooting worse. A later offline report is not proof of that same root cause.

## 6. Actual historical test — keep failures, don't market this as profitable

[Full report](docs/research/recorded-gold-sample/REPORT.md), [machine-readable results](docs/research/recorded-gold-sample/results.json), [modeled trade ledger](docs/research/recorded-gold-sample/modeled-trades.csv), reproducible runner `research/scalping/run_recorded_sample.py`.

**3,304,222 recorded third-party gold bid/ask ticks, Jan2–27 2023.** Source compilation claims Dukascopy; pinned hashes/commit, quotes validated, not independently re-attested to bank archives. Prices are recorded, but fills/P&L are modeled scenarios, NOT broker demo account results. Exact specs/slippage/delay/margin are explicit assumptions, not verified historical Exness reconstruction. No website/terminal order sent. Existing M1 EMA9/21 + RSI14 + breakout + ATR candidate, intraday07–20UTC experiment/max5min holding. No best-strategy search.

| Deposit/scenario | Trades | Win/loss | Net P&L | Ending balance |
|---|---:|---|---:|---:|
| $10 baseline |0|N/A|$0|$10|
| $10 doubled slippage |0|N/A|$0|$10|
| $500 reference baseline |26|8W /18L|-$13.74|$486.26|
| $500 reference doubled slippage |26|7W /19L|-$16.44|$483.56|

Baseline win rate30.77%, PF0.303, max equity DD3.501%. Stress PF0.242/DD3.980%. **FAIL sample requirements.** At$10, 0.5%=$0.05 risk budget vs .01lot commission$0.07 alone under stated cost scenario; no forced minimum lot. Longest losing streak7 across days. No claim all other strategies fail. Original strategy remains unproven and must not be called "best".

Recorded2024 data acquired but no strategy run there; requested final2024–26 not used. No2020–present full test, no Bitcoin test, no historic multi-year profit growth. Source raw tick archives were not committed/relicensed; retrieve per pinned provenance, confirm usage rights. Actual research results in repository do not substitute for original input availability. Final2026 still incomplete as of request date.

## 7. Remaining implementation — not merely settings

### Data/research

- Reliable lawful XAUUSD2015+ / BTC2017+ ticks, coverage/calendar/timezone/contract/right checks, historical fees/swap/margin/slippage/delay assumptions, development through2021, validation2022–23, once-only final2024–26 when complete. Preserve negative studies; don't tune final or silently remove costs.
- Stage1 engine is single-symbol USD linear CFD constant-spec scenario. Need historical dynamic specs/currency conversion/partial-fill/queue/market impact/calibration where required; NOT all provided by a current leverage/account snapshot.
- Full candidate library not built: up to200 exact rules across trend/momentum/breakout/reversal/profile/price-action/liquidity/volatility/tick families, not padded duplicates. Tick volume only a proxy. Review individually and reject rules without out-of-sample benefit.
- Regime filter, independent-family voting (similar rules count once), M5 direction/M1 timing, per-family ablation, FAST/STRICT tests/first-trade/no-trade latency, realistic news filter unavailable cases.
- Acceptance: PF>=1.2, equityDD<15%,300+ trades, positive after costs AND doubled slippage; report profit/loss/win-rate/streak/trades/coverage. No promised90–95% winrate or guaranteed first trade<60s. More frequent losing trades isn't success.

### Trading execution

- Full persistent strategy-to-risk-to-order-to-fill-to-position-to-history lifecycle, repeated safe trading beyond first-entry cap AFTER acceptance. Do not just remove ten-minute/one-order cap and pretend tested.
- Close/modify/partial close, break-even, monotonic trailing, time/reversal exits, durable risk/loss streak/calendar baselines, account-aware free-margin/exposure checks, synchronization with existing/manual positions.
- Actual broker ticket/position/SLTP confirmation, disconnect/restart/duplicate/partial/unknown-result reconciliation and acknowledged emergency stop. Do not invent exactly-once proof from SQLite locks.
- Windows startup/recovery tested against logged-in desktop terminal; process startup does not establish MT5 readiness. Single controller per terminal.
- Exness demo acceptance first; measure actual latency/slippage/rejection rate and preserve MT5 result/history. An authorized test must not create arbitrary trades for emotional reassurance; label simulations honestly. Real money off until separate explicit approval.

### Account connection/member workflow

- Universal broker-independent terminal assignment/provisioning, encrypted credential vault (no credentials in public/config source), isolated terminals/state/positions/history for simultaneous accounts, broker-symbol discovery/specs, exact auth failure reporting and safe switch/reconnect/OTP handling.
- Current Python worker is personal Exness-demo bound, not universal member service. Website VPS APIs owner-only. Finish real member scoping/auth without replacing owner verification or granting every user admin API access. Don't hardcode broker assumptions into future general executor.
- Saved account must persist across reload/offline; distinguish connection/permission/online/running/rejection. Sign out cannot erase stored account; local secret retrieval/reauth and stop policies need explicit secure semantics. Don't promise indefinite broker passwords/sessions/OTP validity.

### Product/admin/prop/document ingestion

- Finish signed-in Google/email/recovery/profile/admin delegation/support acceptance, correctly scoping member vs owner views and reporting failures without redirect loops. Known public certificate401/showcase consent/PDF flows still need checking; payments remain Coming soon and must not charge.
- PDF local extraction/registry exists, but website upload/security/OCR/extract exact rules/review/edit/version/approve/backtest/apply workflow is incomplete. No automatic retraining or unapproved PDF activation.
- PERSONAL vs PROP section not built to full spec. Configurable phases/custom, balance/equity basis, static/trailing DD, UTC/DST reset/news/weekend/minhold/min-days/targets; show remaining room and stop new exposure at80% loss limits; tick/HFT OFF unless firm's rules permit. Clean free/unlimited prop-user UI requested, no payment activation. Full exact requirements linked above.

## 8. Secrets, hosting and what to preserve

No real key/password/token/connection string belongs in this handoff, .env commit, screenshot or model prompt. Owner enters secrets directly at provider/host or approved local hidden prompt, never sends to next AI in chat.

- Preserve current Supabase project/auth users and RLS/schema. `DATABASE-MIGRATION.md` documents transfer; do NOT delete Vercel marketplace store/integration as a migration shortcut. Changing website host doesn't require new users or DB. Raw DB/auth export, secrets and VPS disk are NOT in Git.
- Current worker key `cbvps_…`, chart key `cbmon_…`, Exness API key, Supabase auth keys and broker password are different. Never interchange. Token role checks must remain.
- Render website variables: matching existing Supabase URL/public keys for server + VITE build time; backend service/secret keys and POSTGRES_URL, APP_URL set to actual host. `ENVIRONMENT-SETUP.md` lists exact names and optional/legacy variables. Never require every old provider key. Node24/pnpm, root workspace build, start `node artifacts/coyn-booster/.output/server/index.mjs` for Node output (verify source output/preset, no VERCEL=1 on Render). No new deploy was done by this handoff.
- Root coynbooster.site / www registration remains with owner/Vercel; Render was being tested under onrender.com. Confirm DNS/current callback URLs before switching anything. DNS/registrar transfer and service deletion require separate owner request; don't presume custom domain moved. Keep Supabase auth allowed redirects and Google callback correct for actual host/project.
- Windows saved state path above; working launcher packaged earlier had an illegal hidden-character defect and was replaced, then owner observed continuous accepted heartbeats. Use checked ASCII/CRLF launcher, full quoted paths, persistent error display and no `Run with PowerShell` window that disappears. Double-click helpers sent in chat may not be authoritative Git source; inventory installed files and package generator rather than assume names/hashes match.
- Exness OpenAPI, old integrations and approved logo remain intact; don't expose old paid scanner/accounting features that intentionally fail closed.

## 9. Test/run and evidence discipline

From repository root (Node24/pnpm; Python matching dependency wheels):

```sh
pnpm install --frozen-lockfile
pnpm run test:safety
pnpm run build
pnpm run test:built-routing
node tests/interactive-preview.mjs
python -m unittest discover -s research/scalping/tests -v
python -m unittest discover -s workers/mt5-monitor -v
```

PDF tests require optional pinned `workers/mt5-monitor/requirements-research.txt`; use separate environment, don't overwrite installed Windows runtime casually. Last reported offline checks:106 TS/32 research/67 worker tests pass. Re-run against current commit; local pass is not broker Windows test. No UI rendered code changed by this handoff, so no new deployed browser validation claimed. Signed-in owner/private tests need legitimate test identity/owner participation, not auth bypass or impersonation.

Deliver evidence per stage: exact source/deploy/installed worker versions, dataset hashes/date coverage, cost assumptions, command/decision reason, actual broker tickets only when real, timestamps/latency, fills/SLTP/history, failures and remaining requirements. Never say complete because code exists, a build passes, heartbeat200 or PROBE_OK. Never invent deposit growth or conceal negative performance. Never tell beginner repeated install/key changes will finish missing code.

## 10. Suggested next-development tools (capabilities, not guarantee)

- **Claude Code on native Windows** is a reasonable technical fit for an experienced developer working on the real Windows repository/MT5 Python environment. Official docs support native Windows/PowerShell; this is not a guarantee of MT5 GUI automation, profitability, or unattended safety. Native Windows sandboxing is not supported per docs: keep least privilege, review commands and scope to a demo account. https://code.claude.com/docs/en/setup
- **Replit Agent** can import this existing GitHub repository and continue web/Python code work; good browser-based option for the owner. Imported secrets, database records and external platform services do not migrate. Windows MT5 terminal must remain on compatible Windows host; do not assume Replit runs it. https://docs.replit.com/build/import-from-providers
- **Lovable** can import code via ZIP according to current docs, but Git sync creates a new repository rather than directly connecting the existing one. It is not the preferred path for continuing this exact multi-service repo/Windows execution without copying/migration. Don't rebuild website or migrate users/DB just to change AI tool. https://docs.lovable.dev/integrations/github

No AI can be promised to "definitely finish" this or make trading profitable. Practical recommendation: a developer experienced in **MQL5, Python/MetaTrader5, broker execution and trading-system testing**, using a repo-aware AI locally on the VPS under controlled demo permissions. A website builder alone doesn't verify Windows orders. Tool account permissions/fees are owner's choice, not shared access from the previous agent.

## Copy this instruction to the next AI

> Work on CoynBooster/cb main. Read FINISH-COYN-BOOSTER.md and AGENTS.md first, then SCALPING-ACCEPTANCE-SPEC and actual recorded-gold results. Preserve website, Supabase/users, approved logo, broker integrations, MQ5 monitor and existing Render/VPS bindings, keys and durable state. Don't redesign or repeatedly reinstall. Keep deterministic XAUUSD/BTCUSD M1/M5 research and its approval gates. The owner additionally authorizes optional RouterLab review of local demo candidates only; no live/provider success has been verified. First establish deployed/installed version and fresh worker status without changing credentials. State what is code-only versus verified. Existing gold sample includes losses; no actual broker trade acceptance is established here. Never claim profitability, blindly retry orders, or activate live money. Give one clear next step suitable for a beginner on a phone. Keep implementation and remaining work in the repo, not only chat.
