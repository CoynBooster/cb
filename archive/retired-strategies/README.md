# RETIRED / ARCHIVED / NOT FOR EXECUTION

This folder contains preserved, read-only snapshots of Coyn Booster's **retired built-in trading strategies, strategy PDF library, local SQLite rule registry, and synthetic client simulator**.

## Status

- **Status:** `RETIRED / ARCHIVED / NOT FOR EXECUTION`
- **Archived on:** `2026-12-27`
- **Active runtime rule:** Active production, staging, scanner, mentor, and robot code **must NOT import, load, auto-discover, evaluate, recommend, or execute** anything inside `archive/retired-strategies/`.
- **Why preserved:** Retained solely for auditability, historical reference, and safe rollback. Never destroy the only copy of original strategy files without explicit owner approval.

## Archived Files

See [`manifest.json`](./manifest.json) for exact SHA-256 hashes, byte sizes, and original paths:

| Archived File | Original Path | Role |
| :--- | :--- | :--- |
| `playbook-strategies.ts` | `artifacts/coyn-booster/src/lib/scalper-engine/playbook-strategies.ts` | Multi-strategy deterministic playbook council |
| `regime-gatekeeper.ts` | `artifacts/coyn-booster/src/lib/scalper-engine/regime-gatekeeper.ts` | Legacy volatility/session/spread regime gatekeeper |
| `sandbox-engine.ts` | `artifacts/coyn-booster/src/lib/scalper-engine/sandbox-engine.ts` | Synthetic fixture simulator (NOT historical broker ticks) |
| `strategy-library.server.ts` | `artifacts/coyn-booster/src/lib/strategy-library.server.ts` | Bundled PDF strategy corpus text dump |
| `strategy_registry.py` | `workers/mt5-monitor/strategy_registry.py` | Legacy local SQLite PDF rule registry |
| `pulse_entry.py` | `workers/mt5-monitor/pulse_entry.py` | Legacy Python pulse entry helper |

## Simulator Investigation Summary

`SandboxEnginePanel.tsx` / `sandbox-engine.ts` used a deterministic synthetic price generator (`BREAKOUT_SPIKE`, fixed `$1,000` fixture balance, `650ms` client timer) with **no** live broker connection, **no** historical tick replay, **no** real commissions, and **no** real slippage. Its output was strictly an engineering demonstration of guard/trail logic — **not** proof of a profitable strategy. Do not automatically extract or activate its rules.

## Auto-Discovery Exclusion

TypeScript (`tsconfig.json`), Vite (`vite.config.ts`), and automated tests treat `/archive/` as excluded historical storage. Do not add imports pointing into `archive/retired-strategies/`.

Additional retired wrappers archived during full runtime disconnection (2026-12-27):

- `SandboxEnginePanel.tsx` — retired synthetic simulator UI (unmounted and removed from active `src/`).
- `route-strategy-library.ts` — retired `/api/strategy-library` route wrapper (removed from active routes).
- Originals of `playbook-strategies.ts`, `regime-gatekeeper.ts`, `sandbox-engine.ts`, and `strategy-library.server.ts` were byte-identical to the SHA-256 verified copies above and have been deleted from active `src/lib` so active runtime can never import them.
