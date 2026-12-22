# Start here — Coyn Booster

## Approved Tickwire migration — read-only checkpoint only

See [docs/tickwire/MIGRATION.md](docs/tickwire/MIGRATION.md) for the approved plan, actual task ledger, hosting/cost gates and rollback. New isolated observer: [workers/tickwire/README.md](workers/tickwire/README.md). **No Tickwire trade capability, real account test, website cutover or Windows retirement is claimed.** It requires a privately entered read-only provider key and exact Exness demo binding. Current website/Windows/MQ5/Auth/DB remain unchanged. Pause at actual read-only acceptance before enabling any order path.

## Demo execution bundle increment

[docs/DEMO-EXECUTION-BUNDLE.md](docs/DEMO-EXECUTION-BUNDLE.md) records opt-in local demo risk/fixed-lot settings and automated one-position entry→brokerSL/TP→closed-history→next-entry lifecycle. This is source/fake-tested only until actual matching website/worker versions are deployed and broker-tested; not a completed PDF/HFT/universal-account robot. Local risk defaults0.25%, repeatOFF; explicit local consent required, real funds remain blocked. Preserve existing keys/journals and negative performance evidence.

## Latest original-strategy reference

Owner's20-page original16source+Pulse guide is preserved with page-linked rules and openEA gaps in [docs/research/original-strategies/README.md](docs/research/original-strategies/README.md). New `workers/mt5-monitor/pulse_entry.py` validates zone→push→return→in-zone-confirmation evidence and other aligned strategy groups; **not connected to broker execution, not complete PDF feature detection or a new profitable robot**. Preserve this version when fuller source arrives; don't invent missing thresholds or require another upload/key/Windows install for this source-only update.

**Latest owner-requested handoff:** [FINISH-COYN-BOOSTER.md](FINISH-COYN-BOOSTER.md). Read it first for verified connection evidence, current offline/version-mismatch blocker, exact missing work, negative recorded-price results and next-developer instructions. Where older status text conflicts, use its dated evidence carefully and verify the current installed/deployed versions. This is a documentation handoff, not a completed robot.

## Latest scope — staged deterministic scalping research

The owner's latest instruction is **data/backtester → exact strategy library → confluence → demo bot → prop section**, with an approval gate after each stage and **NO AI API key for trade decisions**. See [research/scalping/README.md](research/scalping/README.md) and [Stage 1 evidence](docs/SCALPING-STAGE1-REPORT.md). Older model-driven/universal execution plans below are historical targets, not permission to skip these stages. Keep website, MQ5 and working VPS credentials unchanged. A completed recorded-gold January2023 sample and negative/zero-trade results are in [the actual backtest report](docs/research/recorded-gold-sample/REPORT.md); the multi-year/BTC study remains incomplete. Synthetic unit tests are not profitability evidence. No live trading.

Coyn Booster is a website for controlling an intended automated gold-scalping system through a Windows-hosted MetaTrader 5 terminal. **Today the website and read-only MT5 account monitoring exist; automated trading is not complete. No AI model is currently taking trades.**

## Latest implementation status

Read [docs/INTEGRATION-IMPLEMENTATION-STATUS.md](docs/INTEGRATION-IMPLEMENTATION-STATUS.md) first for the new bound-demo password verification service, exact-provider contextual AI interface, local PDF rule registry and actually executed synthetic paper workflow. These are partial increments, NOT finished broker execution or a completed universal platform. The working chart monitor/token is unchanged.

## Current Git destination

**CoynBooster/cb → main** was consolidated in merged PR #1, commit `f30f3b0b8462fefebde92ba54fa1540114923fd7`. Production cb-yfyn deployed that commit. New outbound-worker work is a focused follow-up PR from that actual main, not a replacement website. Read `workers/mt5-monitor/OUTBOUND-WINDOWS-SETUP.md` for exact install, worker endpoints, read-only/default and optional one-shot demo limits. It has NOT been installed or broker-tested by the agent; current installed chart monitor remains unchanged.

A merge can trigger production builds on both linked Vercel projects. The authoritative website project is **cb-yfyn**, app root `artifacts/coyn-booster`, Node 24, TanStack Start. Project `cb` has different old build settings and is not a second authoritative application. Check build results instead of calling a successful merge a working deployment.

## Read in this order

1. [NEXT-STEPS.md](NEXT-STEPS.md): what works, what is missing, exact next tasks.
2. [AGENTS.md](AGENTS.md): safe development and architecture rules.
3. [AI-TRADING-ENGINE.md](AI-TRADING-ENGINE.md): actual model state, PDF learning design and decision validation.
4. [HFT-STRATEGY-REQUIREMENTS.md](HFT-STRATEGY-REQUIREMENTS.md): requested M1/M5 system and execution/risk requirements.
5. [MT5-SETUP.md](MT5-SETUP.md): exact MQ5 source, Windows installation, monitor/worker distinction.
6. [DATABASE-MIGRATION.md](DATABASE-MIGRATION.md): current and legacy data, auth, RLS and migration.
7. [ENVIRONMENT-SETUP.md](ENVIRONMENT-SETUP.md): variable names/placeholders, providers and hosting.

[START-HERE-NEXT-AGENT.md](START-HERE-NEXT-AGENT.md) preserves the detailed chronological handoff. Old dated reports are historical, not overrides of these root guides.

## Where things live

| Area | Authoritative location |
|---|---|
| Website and website API | `artifacts/coyn-booster/src/` — TanStack Start/React/Nitro |
| Website auth/admin/monitor handlers | `artifacts/coyn-booster/src/lib/site-api.server.ts` and `chart-monitor.server.ts` |
| Backend and Exness integration | `artifacts/api-server/` — separate Express/Clerk legacy service, not automatically connected to current Supabase website |
| AI provider adapters, PDF corpus and scanner | website `src/lib/ai-providers.server.ts`, `strategy-library.server.ts`, `scan-engine.server.ts` — NOT an integrated trading engine |
| Strategy and execution research | `workers/mt5-monitor/demo_scalper.py`, `demo_order_adapter.py` — fake-broker-tested prototypes |
| Standalone MQ5 source | `mt5/CB_MT5_Monitor.mq5` — monitoring only, unchanged |
| MQ5 generation | website `src/lib/mt5-bridge-ea.ts` — parity-tested against standalone export |
| Database | `lib/db/`, website schema baseline SQL in `lib/db/migrations/20261221_website_schema.sql` |
| Branding and assets | website `public/` and `src/components/brand/`; approved logo `public/coyn-booster-mark.svg` |
| Tests | `tests/`, `workers/mt5-monitor/test_*.py` |
| Historical distinct source | `.migration-backup/` — reference only, deduplication map in `docs/ARCHIVE-DEDUPLICATION.json` |
| Developer mockup harness | `artifacts/mockup-sandbox/` — isolated package, not active member application |

## First action for the next developer

Check the remote branch/commit and existing production before editing. Read NEXT-STEPS.md, run the listed tests, verify the already-reporting account without rotating its token, then finish one authenticated chart-EA execution path. Do not redesign screens again or ask the owner to repeat setup to compensate for missing code.

This repository backs up source/configuration templates, **not Supabase data/users/secrets, VPS disk or provider settings**. Preserve these external resources and migrate them privately before canceling services.

## New uploaded HFT references

Five original PDFs and their page-linked findings are preserved in [docs/research/hft/README.md](docs/research/hft/README.md), with machine-readable strategy/provenance files. A separate MQ5 **Strategy Tester-only** EMA candidate is in `mt5/research/`; it is not the installed monitor or a working website robot, has not been MetaEditor-compiled here, and cannot trade in a connected terminal. This addendum changes no active app feature or account token.
