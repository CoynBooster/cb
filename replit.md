# Coyn Booster

Coyn Booster provides trading analysis, account sign-in, and read-only MT5 monitoring. Automated trading execution is unfinished and real-money activation is not authorized.

## Run & Operate

- Replit Preview runs the managed `artifacts/coyn-booster: web` service.
- Local command: `pnpm --filter @workspace/coyn-booster run dev` (Vite defaults to port 5173).
- Install dependencies from the repository root with `pnpm install --frozen-lockfile`.
- Use Node.js 24.x and pnpm 12.29.0.
- The website needs Supabase URL and publishable-key settings to render its authenticated shell. Server-backed account features also require the existing Supabase PostgreSQL connection and service-role key. Do not use placeholder credentials.
- Optional integrations (payments, broker connections, AI providers, and the legacy API worker) are not required to start the web preview.
- `pnpm run typecheck` — full typecheck across packages.
- `pnpm run build` — typecheck and build all packages.
- `pnpm run test:safety` — focused safety checks.
- `pnpm run test:built-routing` — built route checks.

## Stack

- pnpm workspaces, Node.js 24, TypeScript, React, Vite, and TanStack Start.
- Website data and authentication use the project's existing Supabase services.
- A separate Express API artifact and MT5 monitoring worker are present; they are not required for the main website preview.

## Where things live

- `artifacts/coyn-booster` — active website and website-side API routes.
- `artifacts/api-server` — separate Express API service.
- `workers/mt5-monitor` and `mt5` — monitoring worker and MT5 source.
- `lib/db` — shared database schema and code.
- `FINISH-COYN-BOOSTER.md`, `NEXT-STEPS.md`, and `ENVIRONMENT-SETUP.md` — current handoff, implementation status, and environment requirements.

## Pointers

- Keep the existing Supabase project and user data; do not replace the database during hosting setup.
- Use secret storage for credentials. Never put keys or connection strings in source files or chat.
- Run through the documented safety and out-of-sample validation gates before any trading execution work.
