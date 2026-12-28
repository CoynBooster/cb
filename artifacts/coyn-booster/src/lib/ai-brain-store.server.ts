import type pg from "pg";
import { createSchemaInitializer } from "./ensure-schema.server";
import {
  DEFAULT_AI_BRAIN_SELECTION,
  type AiBrainSelection,
} from "./ai-brain-config";
import {
  aiBrainSelectionSchema,
  type AiBrainUsageState,
} from "./ai-brain.server";

export const AI_BRAIN_DDL = `CREATE TABLE IF NOT EXISTS public.cb_ai_brain_config (
  id integer PRIMARY KEY CHECK (id = 1),
  selection jsonb NOT NULL DEFAULT '{}'::jsonb,
  model_checks jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.cb_ai_brain_config(id) VALUES(1) ON CONFLICT DO NOTHING;
ALTER TABLE public.cb_ai_brain_config ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cb_ai_brain_config FROM anon, authenticated;

CREATE TABLE IF NOT EXISTS public.cb_ai_brain_usage (
  id bigserial PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  model_id text NOT NULL,
  role text NOT NULL,
  ok boolean NOT NULL,
  error_code text,
  latency_ms integer,
  input_tokens integer,
  output_tokens integer,
  reported_cost_usd numeric(12, 6)
);
CREATE INDEX IF NOT EXISTS cb_ai_brain_usage_created_at_idx ON public.cb_ai_brain_usage (created_at DESC);
ALTER TABLE public.cb_ai_brain_usage ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cb_ai_brain_usage FROM anon, authenticated;`;
const initializeAiBrainTables = createSchemaInitializer(AI_BRAIN_DDL);

export type ModelCheckMap = Record<
  string,
  {
    available?: boolean;
    lastCheckedAt?: string | null;
    lastTestPassedAt?: string | null;
    lastErrorCode?: string | null;
    lastLatencyMs?: number | null;
    lastCalls?: number;
    lastReportedCostUsd?: number | null;
  }
>;

export async function ensureAiBrainTables(pool: pg.Pool) {
  await initializeAiBrainTables(pool);
}

export async function loadAiBrainState(pool: pg.Pool): Promise<{
  selection: AiBrainSelection;
  modelChecks: ModelCheckMap;
  usage: AiBrainUsageState;
}> {
  await ensureAiBrainTables(pool);
  const cfg = await pool.query(
    "SELECT selection, model_checks, updated_at FROM public.cb_ai_brain_config WHERE id = 1",
  );
  const rawSel = cfg.rows[0]?.selection ?? {};
  const parsed = aiBrainSelectionSchema.safeParse(rawSel);
  const selection: AiBrainSelection = parsed.success
    ? { ...parsed.data, updatedAt: cfg.rows[0]?.updated_at ? new Date(cfg.rows[0].updated_at).toISOString() : null }
    : { ...DEFAULT_AI_BRAIN_SELECTION };
  const modelChecks = (cfg.rows[0]?.model_checks && typeof cfg.rows[0].model_checks === "object"
    ? cfg.rows[0].model_checks
    : {}) as ModelCheckMap;

  const usageQuery = await pool.query(
    `SELECT
      COALESCE(SUM(CASE WHEN created_at >= date_trunc('day', now()) THEN reported_cost_usd ELSE 0 END), 0)::float8 AS daily_spend,
      COALESCE(SUM(CASE WHEN created_at >= date_trunc('month', now()) THEN reported_cost_usd ELSE 0 END), 0)::float8 AS monthly_spend,
      COALESCE(COUNT(*) FILTER (WHERE created_at >= date_trunc('day', now())), 0)::int AS calls_today
     FROM public.cb_ai_brain_usage
     WHERE created_at >= date_trunc('month', now())`,
  );
  const uRow = usageQuery.rows[0] ?? {};
  return {
    selection,
    modelChecks,
    usage: {
      dailySpendUsd: Number.isFinite(Number(uRow.daily_spend)) ? Number(uRow.daily_spend) : 0,
      monthlySpendUsd: Number.isFinite(Number(uRow.monthly_spend)) ? Number(uRow.monthly_spend) : 0,
      reportedBalanceUsd: null,
      callsToday: Number.isSafeInteger(Number(uRow.calls_today)) ? Number(uRow.calls_today) : 0,
    },
  };
}

export async function saveAiBrainSelection(pool: pg.Pool, input: unknown): Promise<AiBrainSelection> {
  const validated = aiBrainSelectionSchema.parse(input);
  await ensureAiBrainTables(pool);
  const saved = await pool.query(
    `INSERT INTO public.cb_ai_brain_config(id, selection, updated_at)
     VALUES (1, $1::jsonb, now())
     ON CONFLICT (id) DO UPDATE SET selection = EXCLUDED.selection, updated_at = now()
     RETURNING selection, updated_at`,
    [JSON.stringify({ ...validated, updatedAt: undefined })],
  );
  return {
    ...validated,
    updatedAt: saved.rows[0]?.updated_at ? new Date(saved.rows[0].updated_at).toISOString() : new Date().toISOString(),
  };
}

export async function saveAiBrainModelChecks(pool: pg.Pool, patch: ModelCheckMap): Promise<ModelCheckMap> {
  await ensureAiBrainTables(pool);
  const existing = await pool.query("SELECT model_checks FROM public.cb_ai_brain_config WHERE id = 1");
  const current = (existing.rows[0]?.model_checks && typeof existing.rows[0].model_checks === "object"
    ? existing.rows[0].model_checks
    : {}) as ModelCheckMap;
  const merged: ModelCheckMap = { ...current };
  for (const [id, value] of Object.entries(patch)) {
    merged[id] = { ...(current[id] ?? {}), ...value };
  }
  await pool.query(
    "UPDATE public.cb_ai_brain_config SET model_checks = $1::jsonb, updated_at = now() WHERE id = 1",
    [JSON.stringify(merged)],
  );
  return merged;
}

export async function recordAiBrainUsage(
  pool: pg.Pool,
  entry: {
    modelId: string;
    role: string;
    ok: boolean;
    errorCode?: string | null;
    latencyMs?: number | null;
    inputTokens?: number | null;
    outputTokens?: number | null;
    reportedCostUsd?: number | null;
  },
) {
  await ensureAiBrainTables(pool);
  await pool.query(
    `INSERT INTO public.cb_ai_brain_usage
      (model_id, role, ok, error_code, latency_ms, input_tokens, output_tokens, reported_cost_usd)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [
      entry.modelId.slice(0, 120),
      entry.role.slice(0, 40),
      entry.ok,
      entry.errorCode ?? null,
      typeof entry.latencyMs === "number" ? Math.round(entry.latencyMs) : null,
      entry.inputTokens ?? null,
      entry.outputTokens ?? null,
      typeof entry.reportedCostUsd === "number" && Number.isFinite(entry.reportedCostUsd)
        ? entry.reportedCostUsd
        : null,
    ],
  );
}
