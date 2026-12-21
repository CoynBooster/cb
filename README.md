# Coyn Booster

**Next developer or AI: start with [START-HERE-NEXT-AGENT.md](START-HERE-NEXT-AGENT.md).** All source, setup instructions, implementation status and outstanding requirements are in this repository. No separate chat attachment is required to understand the project.

## Correct repository and branch

- Repository: **CoynBooster/cb**. `eazyxpro/cb` is the owner's OLD account.
- The owner now wants **main to contain the complete project**, rather than keeping the work only on the backup branch.
- Pull request **[#1](https://github.com/CoynBooster/cb/pull/1)** contains the complete source and these instructions. Until it is merged, the files remain on `replit-backup/2026-12-21-coyn-booster-latest`; main still has the initial README. The publication tools cannot merge PRs or delete remote branches.
- After the merge is confirmed, the temporary backup branch can be deleted using GitHub's Delete branch button. Do not delete the sole source branch before merging. Branches are not duplicate folders within the application.

## Honest status

| Component | Status |
|---|---|
| Website, Supabase authentication, private administration | Implemented/deployed; some authenticated acceptance tests remain |
| MT5 chart EA -> website balance/position/history reporting | Implemented; accepted production heartbeats observed and owner reported visibility |
| Website password-based MT5 login | Not implemented; chart EA uses the account already logged into desktop MT5 |
| Website Start/Stop -> broker trades | **NOT connected**; active EA is monitoring-only |
| AI model making live trading decisions | **None connected** |
| Gold-scalping research and demo order-adapter modules | Source/tests included; not wired to installed EA or website |
| HFT speed, profitability, accurate AI predictions | **Not established** |
| Payments/subscriptions, actual AI usage reporting | Not activated; no invented totals |

Do not present tests, monitoring or a polished screen as a finished trading robot. No automated broker trade was verified. Real-money activation is not authorized.

## Where everything is

| Path | Purpose |
|---|---|
| `START-HERE-NEXT-AGENT.md` | Full handoff: architecture, resources, failures, tests, incomplete work and migration warnings |
| `docs/NEXT-STEPS-AND-REQUESTED-ROBOT.md` | Owner's desired automatic/scalping/AI behaviour and ordered implementation/acceptance checklist |
| `docs/ENVIRONMENT-AND-ACCESS.md` | Exact active variable names, optional legacy keys, where access comes from and secret-handling rules |
| `mt5/CB_MT5_Monitor.mq5` | Actual standalone chart EA source, blank token, monitoring-only |
| `mt5/README.md` | EA installation, inputs, telemetry and execution limits |
| `artifacts/coyn-booster/` | Active TanStack/React website, server routes, auth/admin, telemetry API |
| `artifacts/api-server/` | Preserved separate backend/Exness integration; do not assume its legacy auth matches current Supabase |
| `workers/mt5-monitor/` | Python monitoring/research/demo-execution prototypes and tests; not an installed integrated trading controller |
| `lib/db/` | Additional backend schemas/migrations, not a database-data backup |
| `tests/` | TypeScript safety/API/source tests; not broker acceptance evidence |
| `docs/` | Operations, keys/auth, website, admin, connection and scalping documentation |
| `.migration-backup/` | Preserved older source; not a second active app. Historical instructions do not override this README/AGENTS.md |
| `BACKUP-COMMITS.txt` | Historical old-checkout commits incorporated into the snapshot |

The standalone MQ5 is generated from `artifacts/coyn-booster/src/lib/mt5-bridge-ea.ts`. A parity test prevents the shipped file from silently diverging. It uses the current exact gold symbol `XAUUSD` as an input default, not a promise of compatibility with every broker.

## Development

Node **24.x**, pnpm **12.29.0**. Inspect package scripts before running them. Install with `pnpm install --frozen-lockfile` in the workspace root, then:

```sh
pnpm run test:safety
pnpm run typecheck
pnpm run build
python -m unittest discover -s workers/mt5-monitor -v
```

Website deployment root: `artifacts/coyn-booster`, TanStack Start, Node 24. The production hostname is `https://www.coynbooster.site` (apex redirects to www). A merge to main may trigger automatic production builds on connected Vercel projects. Check build results; a successful Git merge is not a verified deployment.

## Credentials, users and moving hosts

**This repository does not contain private runtime credentials, Supabase user/database rows or a VPS disk image.** Never commit those. Enter replacement secrets directly at the provider/host; previously pasted credentials must be rotated. The current website Supabase project belongs to the owner's Vercel team, not an AI account.

See the migration section in START-HERE-NEXT-AGENT.md. You can keep existing Supabase users while changing frontend hosts. Transfer a Vercel-managed Supabase project before uninstalling its integration; uninstalling first can delete the project. DNS changes and registrar transfers are separate. Do not delete resources to 'start fresh'.
