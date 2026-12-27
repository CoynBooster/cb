import type pg from "pg";
import { z } from "zod";
import { botSwitchesSchema, DEFAULT_BOT_SWITCHES, normalizeBotSwitches, type BotSwitches } from "./bot-switches";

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
REVOKE ALL ON public.cb_owner_execution_modes FROM anon, authenticated;

CREATE TABLE IF NOT EXISTS public.cb_site_trade_policy (
  id integer PRIMARY KEY CHECK (id = 1),
  default_lot_size numeric(8, 2) NOT NULL DEFAULT 0.05 CHECK (default_lot_size BETWEEN 0.01 AND 5.00),
  max_orders integer NOT NULL DEFAULT 1 CHECK (max_orders BETWEEN 1 AND 10),
  high_lot_warning_threshold numeric(8, 2) NOT NULL DEFAULT 0.05 CHECK (high_lot_warning_threshold BETWEEN 0.01 AND 2.00),
  currency_targets jsonb NOT NULL DEFAULT '{"USD":5.8,"ZAR":105,"INR":490,"NGN":9200,"GBP":4.6,"EUR":5.35}'::jsonb,
  order_limit_enabled boolean NOT NULL DEFAULT true,
  risk_limit_enabled boolean NOT NULL DEFAULT true,
  risk_limit_percent numeric(5, 2) NOT NULL DEFAULT 1.00 CHECK (risk_limit_percent BETWEEN 0.10 AND 2.00),
  spread_filter_enabled boolean NOT NULL DEFAULT true,
  max_spread_points integer NOT NULL DEFAULT 120 CHECK (max_spread_points BETWEEN 1 AND 10000),
  max_crypto_spread_points integer NOT NULL DEFAULT 450 CHECK (max_crypto_spread_points BETWEEN 1 AND 10000),
  break_even_trigger_usd numeric(10, 2) NOT NULL DEFAULT 1.00 CHECK (break_even_trigger_usd BETWEEN 0.01 AND 1000000),
  break_even_lock_usd numeric(10, 2) NOT NULL DEFAULT 0.50 CHECK (break_even_lock_usd BETWEEN 0.01 AND 1000000),
  basket_close_targets jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now());
INSERT INTO public.cb_site_trade_policy(id) VALUES(1) ON CONFLICT DO NOTHING;
ALTER TABLE public.cb_site_trade_policy ADD COLUMN IF NOT EXISTS order_limit_enabled boolean NOT NULL DEFAULT true;
ALTER TABLE public.cb_site_trade_policy ADD COLUMN IF NOT EXISTS risk_limit_enabled boolean NOT NULL DEFAULT true;
ALTER TABLE public.cb_site_trade_policy ADD COLUMN IF NOT EXISTS risk_limit_percent numeric(5, 2) NOT NULL DEFAULT 1.00 CHECK (risk_limit_percent BETWEEN 0.10 AND 2.00);
ALTER TABLE public.cb_site_trade_policy ADD COLUMN IF NOT EXISTS spread_filter_enabled boolean NOT NULL DEFAULT true;
ALTER TABLE public.cb_site_trade_policy ADD COLUMN IF NOT EXISTS max_spread_points integer NOT NULL DEFAULT 120 CHECK (max_spread_points BETWEEN 1 AND 10000);
ALTER TABLE public.cb_site_trade_policy ADD COLUMN IF NOT EXISTS max_crypto_spread_points integer NOT NULL DEFAULT 450 CHECK (max_crypto_spread_points BETWEEN 1 AND 10000);
ALTER TABLE public.cb_site_trade_policy ADD COLUMN IF NOT EXISTS switches jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.cb_site_trade_policy ADD COLUMN IF NOT EXISTS break_even_trigger_usd numeric(10, 2) NOT NULL DEFAULT 1.00 CHECK (break_even_trigger_usd BETWEEN 0.01 AND 1000000);
ALTER TABLE public.cb_site_trade_policy ADD COLUMN IF NOT EXISTS break_even_lock_usd numeric(10, 2) NOT NULL DEFAULT 0.50 CHECK (break_even_lock_usd BETWEEN 0.01 AND 1000000);
ALTER TABLE public.cb_site_trade_policy ADD COLUMN IF NOT EXISTS basket_close_targets jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.cb_site_trade_policy DROP CONSTRAINT IF EXISTS cb_site_trade_policy_max_orders_check;
ALTER TABLE public.cb_site_trade_policy ADD CONSTRAINT cb_site_trade_policy_max_orders_check CHECK (max_orders BETWEEN 1 AND 200);
ALTER TABLE public.cb_site_trade_policy ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cb_site_trade_policy FROM anon, authenticated;`;

export const DEFAULT_CURRENCY_TARGETS: Record<string, number> = {
  USD: 5.8,
  ZAR: 105,
  INR: 490,
  NGN: 9200,
  GBP: 4.6,
  EUR: 5.35,
};

export interface TradePolicy {
  defaultLotSize: number;
  maxOrders: number;
  highLotWarningThreshold: number;
  currencyTargets: Record<string, number>;
  orderLimitEnabled: boolean;
  riskLimitEnabled: boolean;
  riskLimitPercent: number;
  spreadFilterEnabled: boolean;
  maxSpreadPoints: number;
  maxCryptoSpreadPoints: number;
  breakEvenTriggerUsd: number;
  breakEvenLockUsd: number;
  basketCloseTargets: Record<string, number>;
  switches: BotSwitches;
  updatedAt: string | null;
}

export const DEFAULT_TRADE_POLICY: TradePolicy = {
  defaultLotSize: 0.05,
  maxOrders: 1,
  highLotWarningThreshold: 0.05,
  currencyTargets: { ...DEFAULT_CURRENCY_TARGETS },
  orderLimitEnabled: true,
  riskLimitEnabled: true,
  riskLimitPercent: 1,
  spreadFilterEnabled: true,
  maxSpreadPoints: 120,
  maxCryptoSpreadPoints: 450,
  breakEvenTriggerUsd: 1,
  breakEvenLockUsd: 0.5,
  basketCloseTargets: {},
  switches: { ...DEFAULT_BOT_SWITCHES },
  updatedAt: null,
};

export const tradePolicyPatchSchema = z.object({
  defaultLotSize: z.number().min(0.01).max(5).optional(),
  maxOrders: z.number().int().min(1).max(200).optional(),
  switches: botSwitchesSchema.optional(),
  highLotWarningThreshold: z.number().min(0.01).max(2).optional(),
  currencyTargets: z.record(z.string().regex(/^[A-Z]{3,5}$/), z.number().min(0).max(10000000)).optional(),
  orderLimitEnabled: z.boolean().optional(),
  riskLimitEnabled: z.boolean().optional(),
  riskLimitPercent: z.number().min(0.1).max(2).optional(),
  spreadFilterEnabled: z.boolean().optional(),
  maxSpreadPoints: z.number().int().min(1).max(10000).optional(),
  maxCryptoSpreadPoints: z.number().int().min(1).max(10000).optional(),
  breakEvenTriggerUsd: z.number().min(0.01).max(1_000_000).optional(),
  breakEvenLockUsd: z.number().min(0.01).max(1_000_000).optional(),
  basketCloseTargets: z.record(z.string().trim().regex(/^[A-Za-z0-9._\-\s]{2,32}$/), z.number().min(0).max(10_000_000)).optional(),
}).strict();

function normalizeCurrencyTargets(raw: unknown): Record<string, number> {
  const merged: Record<string, number> = { ...DEFAULT_CURRENCY_TARGETS };
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      const code = k.trim().toUpperCase();
      const num = Number(v);
      if (/^[A-Z]{3,5}$/.test(code) && Number.isFinite(num) && num >= 0 && num <= 10000000) {
        merged[code] = Math.round(num * 100) / 100;
      }
    }
  }
  return merged;
}

function normalizeBasketCloseTargets(raw: unknown): Record<string, number> {
  const normalized: Record<string, number> = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return normalized;
  for (const [rawSymbol, rawTarget] of Object.entries(raw as Record<string, unknown>)) {
    const symbol = rawSymbol.trim().toUpperCase();
    const target = Number(rawTarget);
    if (/^[A-Z0-9._\-\s]{2,32}$/.test(symbol) && Number.isFinite(target) && target >= 0 && target <= 10_000_000) {
      normalized[symbol] = Math.round(target * 100) / 100;
    }
  }
  return normalized;
}

export async function getTradePolicy(pool: pg.Pool): Promise<TradePolicy> {
  const res = await pool.query(
    `SELECT default_lot_size, max_orders, high_lot_warning_threshold, currency_targets,
            order_limit_enabled, risk_limit_enabled, risk_limit_percent,
            spread_filter_enabled, max_spread_points, max_crypto_spread_points,
            break_even_trigger_usd, break_even_lock_usd, basket_close_targets, updated_at, switches
     FROM public.cb_site_trade_policy WHERE id=1`,
  );
  const row = res.rows[0];
  return {
    defaultLotSize: Number(row?.default_lot_size) || DEFAULT_TRADE_POLICY.defaultLotSize,
    maxOrders: Math.max(1, Math.min(200, Number(row?.max_orders) || DEFAULT_TRADE_POLICY.maxOrders)),
    highLotWarningThreshold: Number(row?.high_lot_warning_threshold) || DEFAULT_TRADE_POLICY.highLotWarningThreshold,
    currencyTargets: normalizeCurrencyTargets(row?.currency_targets),
    orderLimitEnabled: row?.order_limit_enabled !== false,
    riskLimitEnabled: row?.risk_limit_enabled !== false,
    riskLimitPercent: Number(row?.risk_limit_percent) || DEFAULT_TRADE_POLICY.riskLimitPercent,
    spreadFilterEnabled: row?.spread_filter_enabled !== false,
    maxSpreadPoints: Number(row?.max_spread_points) || DEFAULT_TRADE_POLICY.maxSpreadPoints,
    maxCryptoSpreadPoints: Number(row?.max_crypto_spread_points) || DEFAULT_TRADE_POLICY.maxCryptoSpreadPoints,
    breakEvenTriggerUsd: Number(row?.break_even_trigger_usd) || DEFAULT_TRADE_POLICY.breakEvenTriggerUsd,
    breakEvenLockUsd: Number(row?.break_even_lock_usd) || DEFAULT_TRADE_POLICY.breakEvenLockUsd,
    basketCloseTargets: normalizeBasketCloseTargets(row?.basket_close_targets),
    switches: normalizeBotSwitches(row?.switches),
    updatedAt: row?.updated_at ? new Date(row.updated_at).toISOString() : null,
  };
}

export async function updateTradePolicy(
  pool: pg.Pool,
  patch: z.infer<typeof tradePolicyPatchSchema>,
): Promise<TradePolicy> {
  const cur = await getTradePolicy(pool);
  const nextLot = patch.defaultLotSize !== undefined ? Math.round(patch.defaultLotSize * 100) / 100 : cur.defaultLotSize;
  const nextMaxOrders = patch.maxOrders !== undefined ? Math.min(200, patch.maxOrders) : cur.maxOrders;
  const nextThreshold =
    patch.highLotWarningThreshold !== undefined
      ? Math.round(patch.highLotWarningThreshold * 100) / 100
      : cur.highLotWarningThreshold;
  const nextTargets = patch.currencyTargets
    ? normalizeCurrencyTargets({ ...cur.currencyTargets, ...patch.currencyTargets })
    : cur.currencyTargets;
  const orderLimitEnabled = patch.orderLimitEnabled ?? cur.orderLimitEnabled;
  const riskLimitEnabled = patch.riskLimitEnabled ?? cur.riskLimitEnabled;
  const riskLimitPercent = patch.riskLimitPercent !== undefined
    ? Math.round(patch.riskLimitPercent * 100) / 100
    : cur.riskLimitPercent;
  const spreadFilterEnabled = patch.spreadFilterEnabled ?? cur.spreadFilterEnabled;
  const maxSpreadPoints = patch.maxSpreadPoints ?? cur.maxSpreadPoints;
  const maxCryptoSpreadPoints = patch.maxCryptoSpreadPoints ?? cur.maxCryptoSpreadPoints;
  const breakEvenTriggerUsd = patch.breakEvenTriggerUsd !== undefined
    ? Math.round(patch.breakEvenTriggerUsd * 100) / 100
    : cur.breakEvenTriggerUsd;
  const breakEvenLockUsd = patch.breakEvenLockUsd !== undefined
    ? Math.round(patch.breakEvenLockUsd * 100) / 100
    : cur.breakEvenLockUsd;
  const basketCloseTargets = patch.basketCloseTargets
    ? normalizeBasketCloseTargets(patch.basketCloseTargets)
    : cur.basketCloseTargets;

  const switches = normalizeBotSwitches({ ...cur.switches, ...patch.switches });

  const res = await pool.query(
    `UPDATE public.cb_site_trade_policy
     SET default_lot_size=$1,
         max_orders=$2,
         high_lot_warning_threshold=$3,
         currency_targets=$4::jsonb,
          order_limit_enabled=$5,
          risk_limit_enabled=$6,
          risk_limit_percent=$7,
          spread_filter_enabled=$8,
          max_spread_points=$9,
          max_crypto_spread_points=$10,
          break_even_trigger_usd=$11,
          break_even_lock_usd=$12,
          basket_close_targets=$13::jsonb,
          switches=$14::jsonb,
          updated_at=now()
     WHERE id=1
      RETURNING default_lot_size, max_orders, high_lot_warning_threshold, currency_targets,
                order_limit_enabled, risk_limit_enabled, risk_limit_percent,
                 spread_filter_enabled, max_spread_points, max_crypto_spread_points,
                 break_even_trigger_usd, break_even_lock_usd, basket_close_targets, updated_at, switches`,
    [nextLot, nextMaxOrders, nextThreshold, JSON.stringify(nextTargets), orderLimitEnabled, riskLimitEnabled, riskLimitPercent, spreadFilterEnabled, maxSpreadPoints, maxCryptoSpreadPoints, breakEvenTriggerUsd, breakEvenLockUsd, JSON.stringify(basketCloseTargets), JSON.stringify(switches)],
  );
  const row = res.rows[0];
  return {
    defaultLotSize: Number(row?.default_lot_size) || nextLot,
    maxOrders: Math.max(1, Math.min(200, Number(row?.max_orders) || nextMaxOrders)),
    highLotWarningThreshold: Number(row?.high_lot_warning_threshold) || nextThreshold,
    currencyTargets: normalizeCurrencyTargets(row?.currency_targets),
    orderLimitEnabled: row?.order_limit_enabled !== false,
    riskLimitEnabled: row?.risk_limit_enabled !== false,
    riskLimitPercent: Number(row?.risk_limit_percent) || riskLimitPercent,
    spreadFilterEnabled: row?.spread_filter_enabled !== false,
    maxSpreadPoints: Number(row?.max_spread_points) || maxSpreadPoints,
    maxCryptoSpreadPoints: Number(row?.max_crypto_spread_points) || maxCryptoSpreadPoints,
    breakEvenTriggerUsd: Number(row?.break_even_trigger_usd) || breakEvenTriggerUsd,
    breakEvenLockUsd: Number(row?.break_even_lock_usd) || breakEvenLockUsd,
    basketCloseTargets: normalizeBasketCloseTargets(row?.basket_close_targets ?? basketCloseTargets),
    switches: normalizeBotSwitches(row?.switches),
    updatedAt: row?.updated_at ? new Date(row.updated_at).toISOString() : new Date().toISOString(),
  };
}

/** Infinity when the Admin order limit is OFF; broker margin and volume rules still apply. */
export function effectiveOrderLimit(policy: Pick<TradePolicy, "orderLimitEnabled" | "maxOrders">): number {
  return policy.orderLimitEnabled
    ? Math.max(1, Math.min(200, Math.round(policy.maxOrders)))
    : Number.POSITIVE_INFINITY;
}

export function effectiveRiskLimitAmount(
  policy: Pick<TradePolicy, "riskLimitEnabled" | "riskLimitPercent">,
  equity: number,
): number | null {
  if (!policy.riskLimitEnabled || !Number.isFinite(equity) || equity <= 0) return null;
  return Math.max(1, equity) * (Math.max(0.1, Math.min(2, policy.riskLimitPercent)) / 100);
}

export function effectiveSpreadLimitPoints(
  policy: Pick<TradePolicy, "spreadFilterEnabled" | "maxSpreadPoints" | "maxCryptoSpreadPoints">,
  symbol: string,
): number {
  if (!policy.spreadFilterEnabled) return Number.MAX_SAFE_INTEGER;
  return symbol.trim().toUpperCase().startsWith("BTC")
    ? Math.max(1, Math.min(10000, policy.maxCryptoSpreadPoints))
    : Math.max(1, Math.min(10000, policy.maxSpreadPoints));
}

/**
 * Spread limit for a new entry, in broker points. The spread is judged against the planned
 * stop-loss distance (default: at most 12% of it), so it works for any symbol and any number
 * of price digits. When "Also use a fixed spread ceiling in points" is ON, the stricter of the
 * two limits applies. OFF filter = no spread limit.
 */
export function entrySpreadLimitPoints(
  policy: Pick<TradePolicy, "spreadFilterEnabled" | "maxSpreadPoints" | "maxCryptoSpreadPoints" | "switches">,
  symbol: string,
  plannedStopDistance: number,
  point: number,
): number {
  if (!policy.spreadFilterEnabled) return Number.MAX_SAFE_INTEGER;
  const pct = Math.min(20, Math.max(5, Number(policy.switches?.spreadMaxStopPercent) || 12));
  const costLimit = Number.isFinite(plannedStopDistance) && plannedStopDistance > 0 && Number.isFinite(point) && point > 0
    ? Math.max(1, Math.floor((plannedStopDistance * pct) / 100 / point))
    : 1;
  return policy.switches?.spreadPointsCeiling
    ? Math.min(costLimit, effectiveSpreadLimitPoints(policy, symbol))
    : costLimit;
}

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
    label: "Standard TP and trailing",
    badge: "STANDARD EXITS",
    cadence: "Closed M1 / multi-timeframe confluence",
    engine: "Deterministic local Python rules · $0 AI API credits",
    description: "Leaves positions under their attached take-profit and the worker's existing trailing-stop management. Entry rules are selected separately in Admin > Strategies.",
    riskNote: "Demo-only guardrails remain enforced on every order.",
  },
  hft_tick: {
    id: "hft_tick",
    label: "Quick profit capture",
    badge: "LOT-SCALED USD CLOSE",
    cadence: "Worker-cycle position checks",
    engine: "Deterministic local Python rules · $0 AI API credits",
    description: "For eligible USD demo accounts, closes an individual position after its lot-scaled profit target is met. It does not select or enable an entry strategy.",
    riskNote: "The worker checks on its cycle, so this is not an instant close or tick-level HFT. Demo-only and broker/risk checks remain enforced.",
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
