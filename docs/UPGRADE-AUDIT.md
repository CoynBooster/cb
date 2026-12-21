# Coyn Booster upgrade audit and handoff

Branch: `replit-backup/2026-12-21-coyn-booster-latest`
Base revision inspected: `e768ffad7323b54616c565c511d5cbdf81e6c01b`

## Requirements that remain unmet — do not release as a complete trading platform

1. **Automated MT5 strategy execution is still not implemented.** The existing `src/lib/mt5/trade-executor.ts` is a rejecting placeholder and the existing monitor/connector modules are scaffolding. The new Windows worker authenticates and monitors accounts only; it intentionally cannot place or close orders. Live broker SL/TP execution, risk/position management, configured strategy order routing, reconciliation, reconnect-safe execution and HFT latency are NOT verified or complete. Do not market these as operational.
2. **End-to-end authentication and billing identity remain unresolved.** The member application is Clerk-based, while migrated scanner/billing/admin functionality still uses Supabase. Their identities are not interchangeable. The existing `/cb/admin` summary still returns empty/null placeholders. The old hardcoded subscription-active display was replaced with an unavailable status, not with a fake billing implementation. An identity migration/design decision and real provider staging tests are required.
3. **Multi-member Deriv token storage is absent.** Workspace tokens used to be shared implicitly by all members. This upgrade restricts them to an explicitly configured single Clerk owner instead of pretending they are each member's account. Per-member authorization/token lifecycle remains future implementation work.
4. **No actual Windows VPS or broker login was available.** Worker process/terminal isolation, actual MT5 account/password/server validation, MetaApi provisioning behavior, broker positions/history, order acknowledgments and executions have not been tested with external infrastructure. Mock tests do not establish those facts.
5. **No production domain was supplied.** Exact external registrations cannot be finalized. Existing application callback paths and signed Exness API requirements are documented in `OPERATIONS.md`, with a configured canonical origin required in production. No domain, OAuth redirect, DNS record or provider webhook was registered.
6. **Database migration/permissions and consent APIs have not been exercised against a real database.** The schema and incremental migration are provided for review and staging. No production DB changes were made. RLS/grants, PostgreSQL session advisory locks and concurrent failure behavior still need real staging validation.
7. **No deployed preview of these changes was available.** Mobile layouts were adjusted in source, but registration, broker-selection UX, dashboard, certificates/PDF appearance and mobile behavior were not browser-accepted. The metallic coin is an original vector design, not a photorealistic coin rendering. Branding on older migrated scanner/legal/admin surfaces was not comprehensively replaced.
8. **Publishing is blocked.** The public repository can be cloned, but the connected GitHub publication/read tools still reject it as not linked to a project or Vercel CI in the current team. Local changes/commits are not a GitHub push. The available publisher works through pull requests, not an arbitrary direct branch push. No push to `main` or any other branch occurred.

These are implementation/verification limitations, not just a request to paste credentials. Real-money automation remains disabled. No profitability, win-rate, exactly-once execution, HFT or complete security-audit claim is made.

## Findings fixed locally

### Connection/authentication/account isolation

- `artifacts/api-server/src/lib/metaapi.ts` previously searched all provisioned accounts by login + server and reused a match without validating the supplied password. Removed that path: each new connection must provision/authenticate with the submitted credentials. Encrypted connection records now bind a full login; old records without that binding require reconnection.
- Unknown account mode was guessed from server text. MetaApi now reports unknown mode as unknown; the VPS reads actual MT5 trade mode and matches it to the selected demo/real mode. Contest accounts fail closed.
- Fake success while MetaApi was still deploying was removed. Failed/billing-blocked connections no longer fall back to a simulated MT5 balance or pretend authentication succeeded.
- Deriv MT5 accounts are distinguished from Deriv options by market mode plus server, not by a misleading server-name prefix alone.
- Workspace Deriv credentials cannot override a member's selected MT5 connection or be consumed by another member. Closing a Deriv contract requires ownership of its recorded ID.
- Bridge heartbeat token lookup is member-bound; every heartbeat must also match the configured login, exact server and actual account mode. Worker credentials are never sent to the browser.
- Browser dashboard caches are keyed by member ID and cleared from displayed state on identity change. Logging redaction covers worker tokens and credential fields; credential/environment files are ignored by Git.

### Trading safety and accounting

- GET/state polling no longer places Deriv orders. Demo entries run only from the explicitly enabled persistent backend worker.
- Added cross-process PostgreSQL state locks, persisted pre-submit intent, fail-closed stopping on execution/settlement errors, and restart blocking after uncertain outcomes. Removed retries-by-refresh behavior. A full broker reconciliation workflow remains required.
- Risk-driven stops and status messages are now persisted, rather than just returned in a transient payload.
- Duplicate proposal/buy messages cannot submit a second buy/subscription on the same Deriv order WebSocket.
- Real Deriv execution is rejected at the low-level execution function as well as the start route. Exness test-connection requests are read-only; the previously callable test-order helper also refuses real/unknown accounts. Legacy MT5 bot starts and test-order queueing are blocked pending a validated idempotent executor.
- Actual settled payout is now stake + realized profit: a losing one-dollar digit trade records zero payout, not the quoted potential winning payout. This also makes new certificate ledgers internally consistent.
- Malformed/non-finite/inconsistent OHLC data cannot produce strategy entries. Flat-price RSI is neutral (50), not 100. Existing strategy selection/confluence was preserved; no invented profitability upgrade was enabled.
- MetaApi positions/history request failures no longer become an apparently empty portfolio or zero P&L in the full snapshot. Closing-deal side is reported correctly, break-even is not counted as a win, and 30-day P&L is not labelled today's P&L.
- MT5 custom symbols are preserved instead of being rewritten into Deriv synthetic symbols. The monitor's terminal checks symbol existence. The separate simulator's source remains present, but simulated balances are not presented as authenticated broker data.

### Broker onboarding and monitoring

- Replaced the hardcoded Exness-only speculative server list with broker selection (Exness/Deriv/Weltrade), demo/real choice, searchable/scrollable current operator-verified options, explicit exact custom server, blank login/password inputs and default XAUUSDm with a custom symbol option.
- Server list is empty until an operator supplies exact names with broker-owned verification sources and recent check dates. No broker server names or trademark assets were invented; broker names are textual labels.
- A verified connection opens the MT5 dashboard; a saved profile is not enough. Added a separate monitoring dashboard with reported balances, equity, floating P&L, margin, SL/TP, positions and closing-deal history instead of displaying Deriv-only controls on an MT5 account.
- Added `workers/mt5-monitor`: loopback-only authenticated Windows service scaffold with real MetaTrader5 calls, isolated member terminal paths/processes, identity/mode/symbol verification, periodic authenticated snapshots, stale-state handling, nonredirecting transport and disconnect support. This is usable monitoring code to install/test on Windows, not a claim that a VPS is running.

### Certificates and branding

- PNG/PDF exports fetch an owned, completed session from the backend, validate a complete unique settled ledger and its original currency, and recompute P&L/trade counts. A changed localStorage summary cannot become a certified performance number.
- Old sessions without complete settled entries/original currency cannot issue a verified record automatically. They need reconciliation, not guessed figures.
- Replaced print-popup-only PDF behavior with an actual downloadable PDF, structurally tested. Certificate has one shared coin logo, a stylized Karabo Maledu signature, CEO / Founder label and clear session-record/non-independent-audit wording.
- Added explicit consent publishing/withdrawal endpoints and month/date-organized public showcase. Public records omit account login/email/user ID. No member was opted in and no sample earnings/certificates were fabricated.
- Coin logo is shared across current CB navigation/auth and certificate, with subtle reduced-motion-aware animation. Other migrated branding remains an open visual review item.

### Deployment and configuration

- Repaired the frozen-lockfile failure using pnpm's lockfile generator, pinned the package manager, and aligned workspace Vite versions to eliminate conflicting plugin types. Mockup build defaults no longer require development PORT/BASE_PATH to build.
- Configured Nitro's Vercel preset, Node 24 and app-level Vercel configuration. Added fixed-target same-origin backend routing and explicit 503 responses when the backend is not configured.
- **Runtime smoke testing found an extra blocker:** the leftover `artifacts/coyn-booster/index.html` SPA scaffold caused Nitro to serve HTML with HTTP 200 for `/api/cb/*`, even though both client and server bundles built. Removed the obsolete scaffold so Nitro selects the actual SSR handler. The built server now reaches the guarded proxy on those API paths; this was retested, not inferred from build success.
- Added canonical configured production-origin handling for payment callbacks; an arbitrary request host is not used as a production callback. Existing Exness signing/authentication logic was preserved and checked against official documentation; environment-based access now requires the actual account-specific Gateway instead of guessing review hosts.
- Added operations/environment/callback inventory, reviewed incremental SQL and Windows provisioning/demo acceptance instructions. No secret values are included.

## Checks and limits

- Safety regression suite: 18 passing tests (catalog, MT5 auth rejection/tenant binding, certificate arithmetic/ledger rejection, PDF offsets, strategy determinism/invalid data, fixed backend proxy, real-order lock, settled payout and production-origin validation).
- Windows monitor mock suite: 10 passing tests (account/server isolation, offline detection, actual mode, P&L/SL/TP mapping, missing-data rejection and unique terminal/member provisioning).
- Full workspace TypeScript checks: passed.
- Full workspace production build: passed; Vercel-adapter frontend build: passed. Build warnings about bundle size/module directives/dynamic imports remain; these are not broker-runtime proof.
- Built Node frontend smoke: three backend/Clerk API paths correctly return guarded JSON 503 with no configured backend; shared SVG returns 200. This demonstrates SSR API routing, not successful auth/broker connectivity.
- Limited tracked-source credential-pattern scan: only repeated-character placeholder identifiers in existing example setup panels were found. This is not a complete secret-history scan or permission to leave potentially leaked real keys unrotated.
- Not run: real database migration/grants, Clerk/Supabase identity acceptance, provider OAuth/webhooks/payment sandbox, actual Windows package/terminal startup, broker demo login/orders/SL/TP, process-kill and multi-instance fault injection, mobile/visual browser review or deployed runtime tests.

## Next release gates

1. Restore authorized GitHub publication and review/apply the local commit on the named backup branch only.
2. Confirm production domain, chosen backend/DB hosts, identity provider migration policy, Windows VPS availability and intended deterministic MT5 strategy/risk parameters.
3. Review/apply schema changes in staging; provision two isolated demo members; configure public/secret variables yourself.
4. Validate real monitoring and account isolation against those demo terminals, then implement/review the still-missing execution command ledger and demo strategy worker.
5. Run broker/identity/callback and visual/mobile acceptance checks. Do not enable real-money automation without separate explicit authorization after those gates pass.

See `OPERATIONS.md` and `workers/mt5-monitor/README.md` for exact setup dependencies and paths. All figures/tests above describe local evidence, not production state.

## Modified / added / removed files

- `.gitignore`
- `artifacts/api-server/src/app.ts`
- `artifacts/api-server/src/lib/bridge-payload.ts`
- `artifacts/api-server/src/lib/broker-catalog.ts`
- `artifacts/api-server/src/lib/certificate-record.ts`
- `artifacts/api-server/src/lib/credential-vault.ts`
- `artifacts/api-server/src/lib/deriv.ts`
- `artifacts/api-server/src/lib/exness.ts`
- `artifacts/api-server/src/lib/logger.ts`
- `artifacts/api-server/src/lib/metaapi.ts`
- `artifacts/api-server/src/lib/strategy-engine.ts`
- `artifacts/api-server/src/routes/cb-bridge.ts`
- `artifacts/api-server/src/routes/cb-certificates.ts`
- `artifacts/api-server/src/routes/cb-client.ts`
- `artifacts/api-server/src/routes/cb.ts`
- `artifacts/api-server/src/routes/index.ts`
- `artifacts/coyn-booster/index.html` (removed obsolete SPA scaffold)
- `artifacts/coyn-booster/package.json`
- `artifacts/coyn-booster/public/coyn-booster-mark.svg`
- `artifacts/coyn-booster/src/components/cb/CBMemberPages.tsx`
- `artifacts/coyn-booster/src/components/cb/CertificateShowcase.tsx`
- `artifacts/coyn-booster/src/components/cb/certificateExport.ts`
- `artifacts/coyn-booster/src/components/cb/shared.tsx`
- `artifacts/coyn-booster/src/components/cb/views.tsx`
- `artifacts/coyn-booster/src/lib/app-origin.server.ts`
- `artifacts/coyn-booster/src/lib/backend-proxy.server.ts`
- `artifacts/coyn-booster/src/routes/api/paystack-callback.ts`
- `artifacts/coyn-booster/src/routes/api/paystack-checkout.ts`
- `artifacts/coyn-booster/src/server.ts`
- `artifacts/coyn-booster/src/styles.css`
- `artifacts/coyn-booster/vercel.json`
- `artifacts/coyn-booster/vite.config.ts`
- `artifacts/mockup-sandbox/vite.config.ts`
- `docs/OPERATIONS.md`
- `docs/UPGRADE-AUDIT.md`
- `lib/db/migrations/20261221_certificates.sql`
- `lib/db/src/schema/certificates.ts`
- `lib/db/src/schema/index.ts`
- `lib/db/src/schema/mt5-bridges.ts`
- `package.json`
- `pnpm-lock.yaml`
- `pnpm-workspace.yaml`
- `tests/built-routing.mjs`
- `tests/safety.test.ts`
- `workers/mt5-monitor/README.md`
- `workers/mt5-monitor/requirements.txt`
- `workers/mt5-monitor/test_worker.py`
- `workers/mt5-monitor/worker.py`
