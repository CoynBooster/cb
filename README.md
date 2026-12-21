# Coyn Booster

**Open [START-HERE.md](START-HERE.md) first.** This repository contains the website, backend integrations, strategy research, exact monitoring MQ5 source, tests and all next-developer instructions. No chat attachment is required.

## Current state

Website/authentication and read-only MT5 reporting are implemented. **Automated execution, a connected trade-decision AI model and verified HFT performance are not finished.** No real-money activation is authorized. See [NEXT-STEPS.md](NEXT-STEPS.md) for implementation order and [verification](docs/CONSOLIDATION-VERIFICATION.md) for actual results.

## Authoritative guides

- [START-HERE.md](START-HERE.md) — source map and what the next AI does first.
- [AGENTS.md](AGENTS.md) — architecture/development/testing rules.
- [AI-TRADING-ENGINE.md](AI-TRADING-ENGINE.md) — actual model state, PDF learning, voting and fallback design.
- [HFT-STRATEGY-REQUIREMENTS.md](HFT-STRATEGY-REQUIREMENTS.md) — requested M1/M5 strategies, risk and measured-performance gates.
- [MT5-SETUP.md](MT5-SETUP.md) — exact [standalone MQ5](mt5/CB_MT5_Monitor.mq5), Windows/VPS connection and limitations.
- [DATABASE-MIGRATION.md](DATABASE-MIGRATION.md) — schemas/auth/RLS, migrations and safe provider transfer.
- [ENVIRONMENT-SETUP.md](ENVIRONMENT-SETUP.md) — names/placeholders/providers/deployment; no real secret values.
- [NEXT-STEPS.md](NEXT-STEPS.md) — working/incomplete/fix/build/test checklist.

Detailed historical handoff: [START-HERE-NEXT-AGENT.md](START-HERE-NEXT-AGENT.md). Current root guides override old setup/branch/status claims in archived docs.

## Requested single main branch

Correct repo: **CoynBooster/cb**, not the old eazyxpro account. [PR #1](https://github.com/CoynBooster/cb/pull/1) is prepared to consolidate all source into **main**. Until GitHub reports it merged, main still has the initial README. Available publisher cannot merge/mark ready/delete branches. Owner: **Ready for review → Merge pull request → Confirm merge**, verify main, then optionally **Delete branch**. Never delete the sole source branch before merge. A merge may trigger automatic production builds; verify those separately.

## Reproducible development

Node 24.x / pnpm 12.29.0. Workspace root:

```sh
pnpm install --frozen-lockfile
pnpm run test:safety
pnpm run build
pnpm run test:built-routing
node tests/interactive-preview.mjs
python3 -m unittest discover -s workers/mt5-monitor -v
```

Active website root: `artifacts/coyn-booster`. Separate backend: `artifacts/api-server`. Research/worker candidates: `workers/mt5-monitor`. Database source/migrations: `lib/db`. Historical distinct source: `.migration-backup` (NOT deployable). Mockup harness is an isolated development package, not a second production site.

**Git is a source backup, not a private database, credential vault or VPS image.** Do not delete Supabase/Vercel/domain resources until a verified migration exists. Preserve current users and monitoring token binding. Enter replacement secrets directly at the host/provider, never in source or AI prompts.
