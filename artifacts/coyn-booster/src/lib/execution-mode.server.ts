import type pg from "pg";
import { z } from "zod";

export const executionModes = ["standard_scalping", "hft_tick"] as const;
export type ExecutionMode = (typeof executionModes)[number];

export const executionModeSchema = z.object({
  mode: z.enum(executionModes),
}).strict();

export const EXECUTION_MODE_DDL = `CREATE TABLE IF NOT EXISTS public.cb_owner_execution_modes (
  user_id uuid PRIMARY KEY,
  mode text NOT NULL DEFAULT 'standard_scalping' CHECK (mode IN ('standard_scalping', 'hft_tick')),
  updated_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE public.cb_owner_execution_modes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cb_owner_execution_modes FROM anon, authenticated;`;

export const EXECUTION_MODE_PROFILES: Record<ExecutionMode, {
  id: ExecutionMode;
  label: string;
  badge: string;
  cadence: string;
  engine: string;
  description: string;
  riskNote: string;
}> = {
  standard_scalping: {
    id: "standard_scalping",
    label: "Standard Scalping",
    badge: "CLOSED-CANDLE ENGINE",
    cadence: "Closed M1 / multi-timeframe confluence",
    engine: "Deterministic local Python rules · $0 AI API credits",
    description: "Evaluates completed candles with trend, momentum, spread, and protective SL/TP validation. Default mode used for clean, repeatable demo execution.",
    riskNote: "Demo-only guardrails remain enforced on every order.",
  },
  hft_tick: {
    id: "hft_tick",
    label: "HFT Tick Mode",
    badge: "ADMIN / MENTOR ONLY",
    cadence: "Sub-second local tick scan on VPS (1s command check-in)",
    engine: "Deterministic local Python rules · $0 AI API credits",
    description: "High-responsiveness tick & micro-structure execution profile restricted strictly to Admins & Mentors. Never shown on client dashboards.",
    riskNote: "Remains demo-protected and requires Stage 4 strategy PDF confluence + backtest validation before autonomous live deployment.",
  },
};

export async function getOwnerExecutionMode(pool: pg.Pool, userId: string): Promise<{ mode: ExecutionMode; updatedAt: string | null }> {
  const result = await pool.query(
    "SELECT mode, updated_at FROM public.cb_owner_execution_modes WHERE user_id=$1",
    [userId],
  );
  const row = result.rows[0];
  const mode: ExecutionMode = row?.mode === "hft_tick" ? "hft_tick" : "standard_scalping";
  return { mode, updatedAt: row?.updated_at ? new Date(row.updated_at).toISOString() : null };
}

export async function setOwnerExecutionMode(pool: pg.Pool, userId: string, mode: ExecutionMode): Promise<{ mode: ExecutionMode; updatedAt: string }> {
  const result = await pool.query(
    `INSERT INTO public.cb_owner_execution_modes (user_id, mode, updated_at)
     VALUES ($1, $2, now())
     ON CONFLICT (user_id) DO UPDATE SET mode=excluded.mode, updated_at=now()
     RETURNING mode, updated_at`,
    [userId, mode],
  );
  const row = result.rows[0];
  return {
    mode: row?.mode === "hft_tick" ? "hft_tick" : "standard_scalping",
    updatedAt: new Date(row?.updated_at ?? Date.now()).toISOString(),
  };
}
