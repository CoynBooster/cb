# Coyn Booster — detailed historical handoff

**Current authoritative entry: START-HERE.md and the eight root guides.** This detailed history records earlier stages; use NEXT-STEPS.md and docs/CONSOLIDATION-VERIFICATION.md for consolidation/test status. Archive duplicates were audited and removed without changing active features.


> **Current owner instruction — 2026-12-21 15:35 UTC:** Correct repository is **CoynBooster/cb**. The owner wants the complete project and handoff in **main**, not only in the backup branch. PR #1 contains the full snapshot and documentation; the available publisher can update the PR but cannot merge it or delete the branch. Until the owner merges it, main still contains the initial README. After merge, main is canonical. Read root README.md and docs/NEXT-STEPS-AND-REQUESTED-ROBOT.md first. `mt5/CB_MT5_Monitor.mq5` is the standalone monitoring source with blank token. This remains a SOURCE backup, not a Supabase data/secret backup or VPS image.

**Read this first. Do not tell the owner the trading robot is almost finished. It is not.** The previous implementation repeatedly delivered UI/monitoring while the owner expected automated execution. Separate implementation, unit tests, deployment, terminal installation and actual broker acceptance rigorously. The owner is a beginner, pays for agent usage and wants grouped actions rather than repeated confirmations or unnecessary redesigns.

## 1. Exact source and publication status

- Current repository: `https://github.com/CoynBooster/cb.git`. `eazyxpro/cb` is the owner's old account; previous publication failures there are resolved by using the correct repository.
- Full source snapshot from local `5d4ec21762ff4bfad9d583dc8687e2c7e72d9ed4` was published to backup branch `replit-backup/2026-12-21-coyn-booster-latest` in four verified commits ending `c56b22b1e6ab9465e507bad0fa75e4699586f43c`. Current documentation/MQ5 export changes follow on that branch in PR #1.
- Latest owner request supersedes the earlier no-main instruction: put all source/docs on main by merging PR #1, then optionally delete the temporary branch after verifying main. Do not claim it is merged until GitHub confirms. Branches are not duplicate folders.
- Old source ancestry started at `e768ffad7323b54616c565c511d5cbdf81e6c01b`; application before handoff was `1d3a494544207e68f3d3d31da0740d5d72809f73`. BACKUP-COMMITS.txt lists the 25 old-checkout commits incorporated in the published snapshot. GitHub creates verified publication commits with different hashes; original ancestry was not recreated on fresh main.
- Vercel projects cb-yfyn and cb both link CoynBooster/cb; their production branch is main. Merging may trigger builds. Partial backup batches triggered failed previews; these are not proof the final snapshot fails. Verify full-head build/runtime separately before describing a new release as working. Existing production should not be overwritten with an error/showcase merely to finish the backup.
- All current source/docs are in-repository; standalone source ZIP/patch/bundle downloads were additional recovery copies, not required reading for the next developer. Private database records/users, secrets, runtime token and VPS disk are NOT in Git.

## 2. Owner's actual requested product

A phone/website-controlled automated gold scalper: connect account, lot size, Start/Stop, real-time candles/prices, algorithmic/validated AI decisions, broker execution, SL/TP, position management, trade history and reporting. The Windows VPS should host MT5 continuously; members should not be asked to operate PowerShell daily. Exness only for the initial personal demo; no real-money activation and no new multi-user execution platform without separate design/authorization.

Public vendor descriptions used as conceptual references: HFT AI Fast M1 Gold Scalper V10.2 and ARIA AI Connector. No proprietary EA code/strategy was acquired, reproduced or verified. M1 bar analysis is not measured HFT. AI is not inherently accurate and does not guarantee profit. Zero-spread account is user-reported, not proof of zero commission or safe sizing. Preserve cost/broker/margin/risk checks.

Member UI should remain minimal: account information, requested lot, Start/Stop availability. Hide developer bridge/token/risk-draft material in administration. Black/emerald brand, clean mobile layout. Never show a fake Connected/Start success, made-up account data, fabricated profitability or empty usage counters as measured zeroes.

## 3. Current hosting/resources

- Vercel team: `coynbooster-3784`, team ID `team_p5XcsFlao1ptKzuU6FsW0lQg`.
- Main project: `cb-yfyn`, project ID `prj_pzicjzgTlsdY0PrkTx1XKn3xKSvk`. Other old project `cb` exists; do not confuse targets.
- Public website: `https://www.coynbooster.site`; apex `https://coynbooster.site` redirects 308 to www. Use the final origin for token-bearing EA WebRequests (do not follow redirects with credentials).
- Current production deployment observed: `dpl_AUmgx1bDzrb4Sx5hya3Msf73EviE`, READY, source metadata `1d3a494...`.
- Framework: TanStack Start + React + Nitro, root `artifacts/coyn-booster`, Node 24.x, pnpm 12.29.0. Build `pnpm run build`, install `pnpm install --frozen-lockfile`, include workspace source outside app root. Vercel preset emits `.vercel/output`.
- The obsolete app-level index.html was removed because it made Nitro serve a blank SPA HTML template for API requests. Do not restore that scaffold.
- Team-owned Supabase Free resource `coyn-booster`, region iad1; project reference `znsbbzdcitbbuwblnpci`, resource `store_jl6l7UlgK1A6FJbN`, installation `icfg_xBAsiRLwIaJaWzHLsPhtfMF8`.
- Resource access uses owner's Vercel SSO. Resource page: `https://vercel.com/coynbooster-3784/~/stores/integration/store_jl6l7UlgK1A6FJbN`. This is owned by the user's team, not the agent.
- Database TLS initially failed SELF_SIGNED_CERT_IN_CHAIN; fixed with the public Supabase production CA copied from official supabase/cli commit `abaa29aba9798da6b766b3bf1038f6d6bd315532`. `rejectUnauthorized` remains true. Do not disable TLS/hostname verification.
- User-provided Windows VPS: hostname cb-mt5-worker, public IP 102.130.126.36, Windows Server 2025. No remote administration/RDP capability was available. Installation state beyond screenshots is unverified. Never ask for passwords in chat.

## 4. What works / evidence

### Website
- Production actual application, not only a static HTML mockup. Domain 404 was fixed by deploying real app outputs and correcting framework/root/runtime settings.
- Active website authentication migrated from inaccessible Replit-managed Clerk to new Supabase email/password and Google-provider flow. Session, logout, display-name editing and recovery code exists. Owner reported successful use, but this agent did not complete an end-to-end real member signup/recovery/profile session.
- Google provider subsequently reports enabled and button is available. Actual Google identity acceptance for the owner's session was not exercised by the agent.
- Password-reset redirect formerly went to localhost; owner was given exact provider Site URL and allowed redirect settings. Their current saved config/email delivery is not independently verified.
- Website API verifies Supabase bearer token via getUser, never trusts browser role metadata. Anonymous protected endpoint tests pass.
- Current website tables are created lazily via server-owned PG connection: `cb_site_support`, `cb_site_settings`, `cb_site_admins`, `cb_site_chart_monitors`. RLS enabled; direct anon/authenticated grants revoked. This is not a fully reviewed migration framework. Preserve existing records and back up before schema changes.
- Support storage/readiness checked, member-scoped queries/rate limit implemented. Authenticated ticket submission/admin mutation acceptance was not performed by the agent.
- No legacy Replit/Clerk users, billing/subscription rows, old strategy/scanner records or certificate ledgers were migrated. Existing new Supabase users are real current project data and must not be deleted.

### Admin console
- Private route `/cb-control-10111-no-access`, noindex/nofollow. `/admin` returns 404. Route secrecy is NOT authorization.
- Top owners: coynbooster@gmail.com and karabojosephmaledu@gmail.com. Code requires a matching Google identity with email_verified=true, not simply a typed email/auto-confirmed email. Delegated admins stored server-side; only verified top owners can grant/revoke admins. Protect against privilege escalation and current-owner suspension.
- Unified black menu: Overview, Users & access, Support, Robot status, Connection setup, AI usage, Subscriptions & payments. Member workspace remains accessible. Admin landing after login implemented; signed-in owner redirect/delegation needs controlled acceptance testing.
- Member count/list, invite, reversible suspension, support status, maintenance mode implemented server-side. No real invitation/suspension/role change/maintenance pause was performed for testing. Permanent deletion is intentionally absent. Maintenance does not stop MT5 or close trades; legacy unmigrated endpoints are not a complete enforcement surface.
- Plans/payments Coming soon. Admin website access has no subscription charge; not unlimited model/provider credits. AI usage ledger NOT integrated; unavailable counters are intentional.
- Legacy rich portal source remains in `src/routes/_authenticated/cb-control-no-acces.tsx` and `.migration-backup/`; it depends on old schema/integrations. Do not switch it on against the fresh database and call it migrated. User does NOT want strategy-library UI copied back.

### Styling/UI
- Utility CSS sometimes failed to load while separate workspace CSS did; screenshots showed unstyled edges/forms. Processed global CSS is now embedded in RootShell (`styles.css?inline`) plus black zero-margin body fallback. Workspace CSS remains bundled. Exact user cached-asset cause was not fully reproduced. Browser checks of fresh previews passed; old user caches need actual testing.
- Google multicolour icon, readable typography, simple member form/status, admin-only technical help. Simulation risk draft was removed from normal rendered interfaces; source remains research-only.

### MT5 MONITORING — actual telemetry milestone
- Current chart EA successfully running in user's Windows terminal screenshot: `Coyn Booster: demo monitoring connected. Order execution DISABLED.`
- Logs showed 80 recent production POST `/api/cb/bridge/heartbeat` HTTP 200 responses; owner/account-state/overview requests also 200. This establishes accepted telemetry, not profitable trading or independent broker attestation.
- Last change added auto-refreshing **Your MT5 account** on admin Overview (5s), received timestamp, balance/equity/free margin/positions; setup polls freshness. Agent did not view private actual balance or compare to MT5.
- Removed unusable member password form because broker-password login is not implemented. The EA path uses MT5's already logged-in account and does not need website re-entry of its password.
- Admin Connection setup issues random 256-bit `cbmon_...` token, stores SHA256 hash only, binds to website UUID/account/server, masks/shows raw token once. No actual token is packaged. Rotation invalidates old token; revoke removes record. User has issued their own token; DO NOT rotate it just to test.
- Heartbeat must match exact account/server/demo mode and bounded finite payload, uses hash lookup, revoked/suspended user checks, 2s throttle, rotation-safe update. Snapshot online <60s based on received time. Token holder can fabricate their own matching telemetry; it is not broker-account ownership attestation. No commands returned.
- User's visible terminal: demo login account already registered privately, Exness-MT5Trial10, gold symbol XAUUSD (not blindly XAUUSDm). Do not publish/hardcode their account number or password into public source.
- Existing chart source `src/lib/mt5-bridge-ea.ts` generates monitoring MQ5. Legacy unsafe test-order helper was removed; source generation quote/header escaping corrected. No MetaEditor tool exists here: compilation was achieved only by the user's reported running-terminal screenshots, not agent compiler acceptance. Keep original source history for regression.

## 5. WHAT IS NOT FINISHED — do not gloss over this

1. **No end-to-end automated order execution.** Active heartbeat always responds botRunning=false/pendingCommand empty/executionEnabled=false. Website Start is disabled. The installed EA is MONITORING ONLY and contains no order-sending implementation.
2. **No model trades live market data.** Gemini/OpenRouter/etc code exists for old scanner/provider features but is not wired to current execution. No AI-provider request ledger or real-time model-to-order loop has been accepted.
3. **No current website-to-EA command queue**, authenticated manual activation, one-time/expiring order envelope, acknowledgments, idempotent broker reconciliation, restart-safe trading state or remote emergency stop.
4. **No server-to-MT5 password login.** Generic member login/password/server form previously returned 503; it was removed from rendering rather than pretending it worked. The chart bridge cannot log into another account from that form. Choose architecture deliberately before reintroducing credential collection.
5. **No automatic SL/TP/trailing/break-even management accepted.** Reporting existing MT5 positions' stops does not show app-created stops.
6. **No tick/closed-candle feed in current EA telemetry** for the decision engine. Add freshness/sequence/timezone handling and use actual broker specs.
7. **No measured HFT** signal-to-fill latency, tick throughput, quote age distribution, slippage, broker restrictions or profitability validation. M1 candidate below is a scalping RESEARCH rule, not HFT evidence.
8. **No real historical cost-aware performance backtest or demo forward test**; no broker order placed by agent.
9. **No independent optional-verification state** for 'register immediately, verify later'. Supabase disabling Confirm Email implicitly confirms users; do not rely on that to bootstrap owners. Current provider confirmation policy preserved/unverified.
10. **No full legacy billing/admin/scanner migration**, real AI usage ledger or payment activation. Keep coming-soon states.
11. **Publication resolved for the source snapshot** in CoynBooster/cb backup branch; main integration remains pending until PR #1 is merged. Refer to current README rather than old publication blockers.

## 6. Research/prototype modules — do not mistake them for integration

`workers/mt5-monitor/`:
- `worker.py`: alternative Python monitoring service, one personal demo binding option, loopback-only; NOT needed concurrently with installed chart EA. Its original backend uses Clerk; current website uses Supabase. Do not run incompatible services and assume identities match.
- `demo_scalper.py`: deterministic closed-M1 breakout across prior 10-bar range with EMA9/21 direction, RSI exhaustion filter, ATR stop planning, commission/cost-aware conservative sizing and risk gates. Original logic, not either commercial EA. WAIT is a normal valid outcome.
- `demo_order_adapter.py`: separate default-dry-run demo MT5 adapter; actual order_send code exists ONLY in this unconnected Python prototype. Broker account identity/demo checks, quote freshness/drift, volume/tick/stop constraints, order_calc_profit/order_check and confirmed commission. Short-lived local permit is NOT an authenticated web protocol. SQLite intent log blocks duplicate/unknown/partial outcomes. Not wired to website, worker or chart EA. No exactly-once proof.
- `inspect_demo.py`: read-only Windows diagnostic, no password argument/order call. User had not completed Python install in latest setup discussion; they correctly preferred website-first work. Do not require it for a chart-EA path without justification.
- `replay_scalper.py`: chronological signal replay only, no fills/P&L simulation.
- `Start-Personal.ps1`, `Register-PersonalTasks.ps1`, `runtime.example.json`: previous optional Python setup candidate, DPAPI local vault loader and interactive-logon tasks. Not run in Windows here. Runtime template still mentions Clerk ID; it is not a ready configuration for new Supabase website. Previous source ZIP nests `coyn-booster/` inside extraction path; avoid path confusion.

Do NOT tell the owner to run this prototype as a finished autonomous robot or enable Algo Trading merely because telemetry is accepted.

## 7. Recommended next implementation milestones

A. Freeze UI redesigns. Confirm the latest dashboard displays the user's already-reporting telemetry, in the SAME Supabase account that issued the token. Do not repeat token setup unnecessarily.
B. Choose **chart EA execution** as continuation of installed transport unless owner explicitly approves replacing it. Integrate one path, not parallel Python and EA controllers.
C. Define original deterministic entry/exit rules and AI role in a written contract. Use live ticks/closed candles and broker specifications. External model latency cannot be called HFT; keep time-critical broker handling on VPS. Models must output validated schemas and cannot bypass risk gates.
D. Add DB-backed personal-demo activation and expiring commands with unique IDs, exact account/server/symbol binding, manual Start, local fail-closed flags and emergency stop semantics. Never serialize provider/broker secrets to command logs.
E. EA validates actual demo/account identity, quote age, symbol permissions, aggregate exposure/free margin/order_calc_margin, broker lot/stop precision, SL/TP, spread/commission/slippage. Leverage is not loss protection. Risk disclaimer is not authorization to ignore broker/risk constraints or a legal waiver guarantee.
F. Persist submission intent before broker call; reconcile accepted/partial/rejected/unknown orders, do not blindly retry after timeout. Log request/ack/fill/modification/closure reason with synchronized time; maintain crash-safe state. Stop must have explicit behavior for new entries vs existing positions.
G. Compile updated EA in MetaEditor; test in user's one demo terminal with returned tickets, actual SL/TP and restart/disconnect/stop behavior. Only controller after these gates can be described as executing. No real funds authorization exists.
H. Add profile/role/session, support/admin mutation acceptance tests with controlled owner/member accounts; never impersonate owners from an email string or create hidden superuser credentials.

## 8. Tests and acceptance evidence

Latest app suite: 57 TypeScript tests passed, full workspace typechecks and Nitro build passed. Earlier research suite: 34 Python fake-terminal tests passed. These are not live broker tests. Keep counts current; don't accumulate incompatible counts to imply system acceptance.

Browser tooling verified signed-out homepage/login/private-route behavior and isolated no-data layouts on desktop/mobile. No full owner login was available. The isolated `/preview` route is gated by VERCEL_ENV=preview + CB_PREVIEW_SHOWCASE=true and blocks other app APIs. NEVER promote it as the actual functioning member application. Actual production must not have that flag.

Current accepted heartbeat logs provide real telemetry evidence, but no private financial records were exported in this handoff. Do not share tokens or session/recovery URL fragments in screenshots.

## 9. Secrets and resource migration

Credentials previously pasted in chat (old Clerk, Exness signing/API, MetaApi, Deriv, session secrets) are exposed; rotate directly with their providers and update the owning deployment/host. Do not reuse attachment values or echo them. Current Supabase integration credentials were managed automatically; don't disconnect or rotate them blindly due to dashboard labels.

Current website uses SUPABASE_URL/PUBLISHABLE_KEY, VITE_SUPABASE_URL/PUBLISHABLE_KEY, POSTGRES_URL and server-only SUPABASE_SECRET_KEY/SERVICE_ROLE_KEY for admin operations. Supabase integration adds others; see `docs/TEAM-OWNED-WEBSITE.md` and delivered key guide. Public VITE_ keys must never contain server secrets.

Google OAuth is configured in Supabase provider, not supplied by agent. Exact callback: `https://znsbbzdcitbbuwblnpci.supabase.co/auth/v1/callback`; Google origin `https://www.coynbooster.site`. Supabase allowed `/home` and `/reset-password` and canonical Site URL must be checked if moving host/domain. Actual provider state and recovery email delivery need acceptance.

You may change frontend hosting while retaining the SAME Supabase project/users. Add env credentials securely on the new host, update URLs/OAuth/recovery redirects, validate, then change DNS. Users need not create new app accounts just because the frontend moves.

To fully leave Vercel-managed Supabase billing/SSO: transfer the existing project from its Vercel-managed organization to an organization controlled by the owner in Supabase (requires target org access/account). **Transfer first; do not uninstall/delete the Marketplace integration/resource. Uninstalling deletes projects still in that managed organization.** Reconfigure environment/billing/access after transfer and verify before canceling old services.
Official: https://supabase.com/docs/guides/platform/project-transfer/vercel-marketplace

If creating a new Supabase project instead, use provider-supported database/auth migration including users/password hashes; normal new signing keys require users to log in again, not recreate accounts. Do not export auth tables/password hashes into a public repo/handoff ZIP. Storage objects/OAuth/settings must be handled separately.
Official: https://supabase.com/kb/troubleshooting/migrating-auth-users-between-projects

## 10. Domain portability

`coynbooster.site` registered via Vercel on 2026-12-21; expiration 2027-12-21; nameservers Vercel; registrant email verified; team owner controls it. Registrar transfer and website hosting/DNS change are DIFFERENT.

You can host elsewhere while leaving registration at Vercel by pointing DNS to the new verified host; preserve all existing DNS/mail/verification records. No registrar transfer is needed just to deploy elsewhere.

For GoDaddy/another supported registrar, the newly registered domain is ordinarily subject to the 60-day registration transfer lock; current eligibility must be checked in domain settings. Do not promise immediate transfer, disable lock or obtain/send auth code without explicit transfer authorization. When eligible, team Domains -> domain -> Transfer Out/authorization code, submit privately to receiving registrar, pay its quoted fee if approved and preserve DNS continuity. Do not delete domain/team first.
Official: https://vercel.com/docs/domains/working-with-domains/transfer-your-domain

## 11. Start here, avoid further time loss

1. Use the full source in CoynBooster/cb PR #1; merge into main when authorized and verify the remote result. Do not work from the stale old eazyxpro repository.
2. Verify production identity/monitoring status without printing secrets, exporting users or rotating token.
3. Finish the execution milestones above; don't build another cosmetic preview and call it the robot.
4. State exactly what remains externally blocked and give ONE grouped beginner-friendly terminal installation/acceptance procedure once tested source is ready.

No transfer/deletion/cancellation, secret export, real trade or payment activation is authorized by this documentation handoff.
