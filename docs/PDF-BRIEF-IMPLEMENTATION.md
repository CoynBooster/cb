# PDF brief implementation — December 21, 2026

Source: user-provided `Coyn_Booster_Brief_and_Screenshots.pdf` (20 pages). Pages 1–11 are image-only mobile references; pages 12–20 contain the written brief. Written pages were extracted with PyMuPDF; all 11 image pages were rendered and OCR-read locally. OCR captures layout labels but does not establish pixel-perfect visual matching. No third-party branding or unverified server lists were copied.

Exact working branch: `replit-backup/2026-12-21-coyn-booster-latest`. Never `main`. Existing earlier local commits and their safeguards are retained.

## Reference patterns applied

- Broker chooser and exact-server input, blank login/password fields.
- An always-visible bot destination instead of hiding it behind successful account connection.
- Grouped bot settings for instruments, maximum positions, sizing and risk.
- Dedicated settings/profile, support and history/certificate destinations.
- Calm, consistent dark fintech styling, real empty states, no fabricated profits or active-account claims.

The brief includes Exness, Deriv and Weltrade; the user's later conversation narrowed the current work to **Exness only**. This iteration keeps that scope. Screenshots do not prove a server name is currently valid for the user's account.

## Earlier findings and status

| Finding from earlier audit | Current status |
| --- | --- |
| Saved MT5 profile falsely appeared authenticated / fallback simulation | Fixed earlier; preserved. This iteration additionally surfaces disconnected state in a real workspace instead of a forced connect-only page. |
| Cross-member MetaApi lookup and shared Deriv access | Earlier safeguards preserved. No broader broker access enabled. |
| Production SPA scaffold swallowed API routes | Fixed earlier; built-server routing regression retained. |
| No Windows worker | Earlier monitoring-only worker retained. Actual MT5 order execution is still unfinished and unverified. |
| No live interactive preview | An earlier isolated React preview exists. This iteration replaces its limited tabs with a shared workspace and separate desktop/mobile verification. |
| Local Git commits could not be published | Still blocked: GitHubRead returns `repo_not_allowed` for the requested repository. Public cloning is not publication authorization. |
| Missing deployed authentication | Still unresolved: no project variables are listed by `vercel env ls` in either cb or cb-yfyn; current showcase deliberately avoids auth while blocking all account/API routes. |
| Mixed Clerk and legacy Supabase identities | Still unresolved for legacy billing/admin/scanner. This iteration's profile and support use Clerk IDs rather than assuming the two identities match. |
| Certificates/PDF lacked ledger verification and public consent | Earlier ledger-backed export and consent routes preserved and exposed in the shared certificates destination. No certificates were seeded or auto-shared. |

## Implemented in this iteration

### Unified member workspace

`MemberWorkspace.tsx` and scoped `workspace.css` implement one navigation/sidebar/header/layout system for Dashboard, Broker Connection, Trading Bot, Session Certificates, Settings & Profile, and Support. The same workspace is mounted in the authenticated MT5 member flow and in `/preview`; it is not a standalone HTML mock-up. Existing Deriv options dashboard remains separate and is not deleted.

The bot navigation is always present before connection. Start remains visibly disabled until there is an implemented, validated execution service; a connected monitor does not satisfy that gate. Balance, equity, P&L and position metrics are unavailable rather than fake when disconnected. Original session certificate exports re-fetch the owned ledger; no client-only result is certified.

Profile editing uses the existing Clerk user update method for an authenticated member; secure password/account management opens Clerk's own account panel. The signed-out preview only edits the display field locally and labels this explicitly. Compact table-row preference is device-local. Logout is only real when a member session exists.

Connection form remains blank for credentials and defaults only the requested symbol, not an account identity. No real credentials are needed to view the preview.

### Support tickets

Added member-scoped support ticket GET/POST endpoints and admin-only list/status endpoints under `/api/cb/support`. Input limits, parameter validation, authenticated ownership and a transactionally serialized five-tickets-per-hour member rate limit are enforced. The browser reports submission success only after the backend confirms persistence. The preview only validates/downloads a clearly NOT SUBMITTED local draft.

Added `cb_support_tickets` Drizzle schema and `20261221_support.sql`. The migration enables RLS with no anonymous/client policy. It has **not** been applied. A dedicated authorized backend database role and staging migration/grant tests are required. No production records were changed. Admin API is supplied, but a full support-agent/admin reply console is not implemented.

### Simulation-only AI and risk preflight

Added a pure typed decision gate, not a live engine. It validates model response shape, unique provider votes, exact symbol, freshness, confidence threshold and configured agreement. It blocks unknown news safety, stale ticks, disconnected/inactive/non-demo accounts, emergency interlock, excessive spread/slippage, daily/weekly loss, drawdown, loss streak, position cap and cooldown. Invalid values fail closed. A conservative risk-sized volume calculator rounds down to broker volume step and refuses an unaffordable minimum.

The UI validates/exports a risk **draft** and runs labelled synthetic rejection scenarios. Those values are not saved as active account controls. The local safety stop only affects the rehearsal; it is not falsely presented as an MT5 stop acknowledgment.

No AI-provider requests, broker orders, historical backtest, provider authentication check or execution-latency measurement occurred. The synthetic passing case means only that a pure preflight accepted its fixture, not that a strategy is profitable, broker-valid or authorized for execution.

## Environment verification (names/status only)

- `vercel env ls --project cb-yfyn --scope coynbooster-3784`: no project variables found.
- `vercel env ls --project cb --scope coynbooster-3784`: no project variables found.
- Supplied account event says a shared `DERIV_DEMO_API_TOKEN` was added for Production and Preview. Team shared-variable inspection returned permission denied. Its project linkage/value/validity are therefore **unverified**, not assumed missing and not assumed working.
- The preview uses a deployment-only non-secret `CB_PREVIEW_SHOWCASE=true`; `VERCEL_ENV=preview` is also required. All non-preview application/API paths are blocked before authentication middleware is omitted. Normal production retains Clerk middleware.
- Earlier pasted private credentials were not used, copied to commands, committed or shown in reports. Their rotation remains necessary. Do not paste replacement values into chat.
- No provider keys were overwritten. No `.env` file was created or uploaded. Backend service URLs, Clerk, Exness Gateway and MT5 service credentials still need entry on their appropriate hosts; see `OPERATIONS.md`.
- Safe network requests to arbitrary external broker/AI hosts are not supported from this session. Live provider authentication/connectivity is not validated here. The earlier local `localhost` model URL is not a deployable hosted service endpoint.

## Product references

The named EA products were researched via public vendor descriptions, not purchased/decompiled/copied:

- HFT AI Fast M1 Gold Scalper V10.2 vendor page describes multi-model agreement, confidence gates, volatility/spread filters and multiple sizing approaches: https://binaryforexea.com/product/hft-fast-m1-gold-scalper-mt5-ea/
- The currently accessible ARIA page describes version 6.00 (not the requested V5), including a rule-based execution layer and AI explanations: https://binaryforexea.com/product/aria-ai-connector-mt5-ea

These are vendor claims, not independent performance evidence. The exact V5 behavior was not verified. Reused only general concepts: strict decision validation, independent votes, observable rejection reasons and risk gates. No HFT capability, return, confidence-as-probability or latency claim is made.

## Tests and remaining release gates

Local verification includes 40 TypeScript safety/preflight tests, 10 Python fake-terminal monitor tests, full TypeScript checks, full workspace build, built Node routing checks and preview-only endpoint-isolation checks. Browser results for the deployment are reported separately; a build is not an end-to-end broker test.

Still requires implementation or real staging verification:

1. Durable AI-to-MT5 command execution with broker-verified symbol constraints, SL/TP, trailing/break-even, reconciliation, explicitly authorized activation and remote emergency-stop acknowledgments.
2. Market/news feeds, actual model integrations in the decision pipeline, complete strategy backtests, broker demo forward tests and measured latency/slippage.
3. VPS/terminal setup and per-member OS/process isolation; no Windows terminal is running in Vercel.
4. Clerk configuration and successful real registration/login/profile/password testing. Legacy Supabase/Clerk identity migration, billing/admin completion.
5. Database migrations, grants, API isolation/rate-limit integration tests with a real database and support-agent operations.
6. Actual verified server catalog entries. Exact custom server entry remains available; broker verification is still required.
7. Full visual regression of older migrated/legal/admin surfaces and all production routes. The workspace overhaul is not a claim that every legacy component is finished.
8. Authorized GitHub publication and production/domain rollout. Neither is automatically implied by this preview deployment.

Production domain, real trading authorization, secrets, databases and production traffic are unchanged.
