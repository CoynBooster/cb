import type pg from "pg";
import { createSchemaInitializer } from "./ensure-schema.server";
import {
  fetchDemoCurrentPrice,
  fetchDemoSymbolSpec,
  verifyPinnedDemoAccount,
} from "./tickwire-execution.server";
import {
  matchBrokerSymbolCandidates,
  type VerifiedSymbolSummary,
  type WorkspaceStep,
} from "./bot-workspace";

type Env = Record<string, string | undefined>;
type Pool = pg.Pool;

export const BOT_WORKSPACE_DDL = `CREATE TABLE IF NOT EXISTS public.cb_member_bot_workflow (
  user_id text PRIMARY KEY,
  primary_model_id text,
  reviewer_model_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  verified_symbol text,
  symbol_verified_at timestamptz,
  step text NOT NULL DEFAULT 'models',
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.cb_member_bot_workflow ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cb_member_bot_workflow FROM anon, authenticated;`;
const ensureBotWorkspaceTables = createSchemaInitializer(BOT_WORKSPACE_DDL);

export interface MemberWorkflowState {
  primaryModelId: string | null;
  reviewerModelIds: string[];
  verifiedSymbol: string | null;
  symbolVerifiedAt: string | null;
  step: WorkspaceStep;
  updatedAt: string | null;
}

export const DEFAULT_MEMBER_WORKFLOW: MemberWorkflowState = {
  primaryModelId: null,
  reviewerModelIds: [],
  verifiedSymbol: null,
  symbolVerifiedAt: null,
  step: "models",
  updatedAt: null,
};

function normalizeStep(value: unknown): WorkspaceStep {
  return value === "connect" || value === "symbol" || value === "ready" ? value : "models";
}

export async function loadMemberWorkflow(pool: Pool, userId: string): Promise<MemberWorkflowState> {
  await ensureBotWorkspaceTables(pool);
  const res = await pool.query(
    `SELECT primary_model_id, reviewer_model_ids, verified_symbol, symbol_verified_at, step, updated_at
     FROM public.cb_member_bot_workflow WHERE user_id = $1`,
    [userId],
  );
  const row = res.rows[0];
  if (!row) return { ...DEFAULT_MEMBER_WORKFLOW };
  const reviewers = Array.isArray(row.reviewer_model_ids)
    ? row.reviewer_model_ids.filter((x: unknown): x is string => typeof x === "string")
    : [];
  const primaryModelId = typeof row.primary_model_id === "string" ? row.primary_model_id : null;
  const verifiedSymbol = typeof row.verified_symbol === "string" ? row.verified_symbol : null;
  let step = normalizeStep(row.step);
  // Step is always reconciled against real server state by callers; never claim ready without a symbol.
  if (step === "ready" && !verifiedSymbol) step = verifiedSymbol ? "ready" : "symbol";
  if (primaryModelId && step === "models") step = "connect";
  return {
    primaryModelId,
    reviewerModelIds: reviewers,
    verifiedSymbol,
    symbolVerifiedAt: row.symbol_verified_at ? new Date(row.symbol_verified_at).toISOString() : null,
    step,
    updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : null,
  };
}

export async function saveMemberModelSelection(
  pool: Pool,
  userId: string,
  primaryModelId: string,
  reviewerModelIds: string[],
): Promise<void> {
  await ensureBotWorkspaceTables(pool);
  await pool.query(
    `INSERT INTO public.cb_member_bot_workflow (user_id, primary_model_id, reviewer_model_ids, step, updated_at)
     VALUES ($1, $2, $3::jsonb, 'connect', now())
     ON CONFLICT (user_id) DO UPDATE SET
       primary_model_id = EXCLUDED.primary_model_id,
       reviewer_model_ids = EXCLUDED.reviewer_model_ids,
       step = CASE WHEN cb_member_bot_workflow.step = 'models' THEN 'connect' ELSE cb_member_bot_workflow.step END,
       updated_at = now()`,
    [userId, primaryModelId, JSON.stringify(reviewerModelIds)],
  );
}

export async function saveMemberWorkflowStep(pool: Pool, userId: string, step: WorkspaceStep): Promise<void> {
  await ensureBotWorkspaceTables(pool);
  await pool.query(
    `INSERT INTO public.cb_member_bot_workflow (user_id, step, updated_at)
     VALUES ($1, $2, now())
     ON CONFLICT (user_id) DO UPDATE SET step = EXCLUDED.step, updated_at = now()`,
    [userId, step],
  );
}

export async function saveVerifiedBrokerSymbol(pool: Pool, userId: string, brokerSymbol: string): Promise<void> {
  await ensureBotWorkspaceTables(pool);
  await pool.query(
    `INSERT INTO public.cb_member_bot_workflow (user_id, verified_symbol, symbol_verified_at, step, updated_at)
     VALUES ($1, $2, now(), 'ready', now())
     ON CONFLICT (user_id) DO UPDATE SET
       verified_symbol = EXCLUDED.verified_symbol,
       symbol_verified_at = EXCLUDED.symbol_verified_at,
       step = 'ready',
       updated_at = now()`,
    [userId, brokerSymbol],
  );
}

export async function clearMemberVerifiedSymbol(pool: Pool, userId: string, step: WorkspaceStep = "symbol"): Promise<void> {
  await ensureBotWorkspaceTables(pool);
  await pool.query(
    `INSERT INTO public.cb_member_bot_workflow (user_id, verified_symbol, symbol_verified_at, step, updated_at)
     VALUES ($1, NULL, NULL, $2, now())
     ON CONFLICT (user_id) DO UPDATE SET
       verified_symbol = NULL,
       symbol_verified_at = NULL,
       step = EXCLUDED.step,
       updated_at = now()`,
    [userId, step],
  );
}

const SYMBOL_INPUT_RE = /^[A-Za-z0-9._\-#]{1,24}(?:\s[A-Za-z0-9._\-#]{1,24})?$/;

export function isWellFormedSymbolInput(raw: unknown): raw is string {
  return typeof raw === "string" && SYMBOL_INPUT_RE.test(raw.trim()) && raw.trim().length <= 48;
}

/** Reads the connected demo account's actual MT5 symbol list via the verified Tickwire terminal. */
export async function fetchBrokerSymbolList(
  env: Env,
  fetcher: typeof fetch = fetch,
): Promise<{ ok: true; symbols: string[]; apiKey: string; baseUrl: string } | { ok: false; message: string; errorCode: string }> {
  const verified = await verifyPinnedDemoAccount(env, "read", fetcher);
  if (!verified.ok) return { ok: false, message: verified.message, errorCode: verified.errorCode };
  try {
    const res = await fetcher(`${verified.baseUrl}/symbols`, {
      method: "GET",
      headers: { "auth-token": verified.apiKey, accept: "application/json" },
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
    const body = (await res.json().catch(() => null)) as unknown;
    if (!res.ok || !Array.isArray(body)) {
      return { ok: false, message: "The broker did not return a symbol list. Check the terminal connection and retry.", errorCode: "BROKER_SYMBOL_LIST_UNAVAILABLE" };
    }
    const names = body
      .map((item) => (typeof item === "string" ? item : item && typeof item === "object" ? String((item as Record<string, unknown>).symbol ?? "") : ""))
      .map((s) => s.trim())
      .filter(Boolean);
    return { ok: true, symbols: names, apiKey: verified.apiKey, baseUrl: verified.baseUrl };
  } catch {
    return { ok: false, message: "Timed out reading symbols from the broker terminal.", errorCode: "BROKER_SYMBOL_LIST_TIMEOUT" };
  }
}

/** Verifies one exact broker symbol (already in the broker's symbol list) and its live specification + fresh quote. */
export async function verifyExactBrokerSymbol(
  env: Env,
  brokerSymbol: string,
  fetcher: typeof fetch = fetch,
  context?: { symbols: string[]; apiKey: string; baseUrl: string },
): Promise<{ ok: true; summary: VerifiedSymbolSummary; contractSize: number } | { ok: false; message: string }> {
  let symbols = context?.symbols;
  let apiKey = context?.apiKey;
  let baseUrl = context?.baseUrl;
  if (!symbols || !apiKey || !baseUrl) {
    const list = await fetchBrokerSymbolList(env, fetcher);
    if (!list.ok) return { ok: false, message: list.message };
    symbols = list.symbols;
    apiKey = list.apiKey;
    baseUrl = list.baseUrl;
  }
  if (!symbols.includes(brokerSymbol)) {
    return { ok: false, message: `Exact broker symbol "${brokerSymbol}" is not in the connected account's symbol list.` };
  }
  const preverified = { apiKey: apiKey!, baseUrl: baseUrl! };
  const [specRes, priceRes] = await Promise.all([
    fetchDemoSymbolSpec(env, brokerSymbol, fetcher, preverified),
    fetchDemoCurrentPrice(env, brokerSymbol, fetcher, Date.now(), preverified),
  ]);
  if (!specRes.ok) return { ok: false, message: specRes.message };
  if (!priceRes.ok || !priceRes.price.timeMs) {
    return { ok: false, message: priceRes.ok ? `No broker timestamp for ${brokerSymbol} quote.` : priceRes.message };
  }
  const nowMs = Date.now();
  if (priceRes.price.timeMs > nowMs + 3_000 || nowMs - priceRes.price.timeMs > 20_000) {
    return { ok: false, message: `Market quote for ${brokerSymbol} is stale or future-dated.` };
  }
  const spec = specRes.spec;
  const spreadPoints = Math.max(0, Math.round(priceRes.price.spreadPrice / spec.point));
  const contractSize = spec.contractSize && Number.isFinite(spec.contractSize) ? spec.contractSize : 1;
  return {
    ok: true,
    contractSize,
    summary: {
      brokerSymbol,
      minVolume: spec.minVolume,
      maxVolume: spec.maxVolume,
      volumeStep: spec.volumeStep,
      digits: spec.digits,
      point: spec.point,
      contractSize,
      bid: priceRes.price.bid,
      ask: priceRes.price.ask,
      spreadPoints,
      quoteTimeMs: priceRes.price.timeMs,
    },
  };
}

/**
 * Non-final symbol check: exact match is verified immediately; non-exact input returns
 * safe candidate names for the user to choose from — NEVER substitutes automatically.
 */
export async function inspectRequestedSymbol(
  env: Env,
  requestedRaw: string,
  fetcher: typeof fetch = fetch,
): Promise<{
  ok: boolean;
  exact: string | null;
  candidates: string[];
  verified: VerifiedSymbolSummary | null;
  message: string;
}> {
  const requested = requestedRaw.trim();
  const list = await fetchBrokerSymbolList(env, fetcher);
  if (!list.ok) return { ok: false, exact: null, candidates: [], verified: null, message: list.message };
  const { exact, candidates } = matchBrokerSymbolCandidates(requested, list.symbols);
  if (exact) {
    const verified = await verifyExactBrokerSymbol(env, exact, fetcher, list);
    if (!verified.ok) return { ok: false, exact, candidates, verified: null, message: verified.message };
    return {
      ok: true,
      exact,
      candidates: [],
      verified: verified.summary,
      message: `Exact broker symbol "${exact}" verified with live specification and fresh quote.`,
    };
  }
  return {
    ok: false,
    exact: null,
    candidates,
    verified: null,
    message: candidates.length
      ? `No exact symbol "${requested}" on this broker. Confirm one of the detected broker symbols below, or retype.`
      : `Symbol "${requested}" was not found on this broker's symbol list.`,
  };
}

const PRICING_TTL_MS = 10 * 60_000;
let cachedPricing: { atMs: number; map: Record<string, { input: number; output: number } | null> } | null = null;
let pricingRefresh: Promise<void> | null = null;
let nextPricingRetryAt = 0;

/** Return cached pricing without making workspace loading wait on OpenRouter. */
export function readCachedOpenRouterPricingMap(
  allowlistedIds: ReadonlyArray<string>,
  fetcher: typeof fetch = fetch,
): Record<string, { input: number; output: number } | null> {
  const now = Date.now();
  const fresh = cachedPricing && now - cachedPricing.atMs < PRICING_TTL_MS;
  if (!fresh && !pricingRefresh && now >= nextPricingRetryAt) {
    nextPricingRetryAt = now + 30_000;
    pricingRefresh = fetchOpenRouterPricingMap(allowlistedIds, fetcher)
      .then(() => {})
      .finally(() => { pricingRefresh = null; });
  }
  return Object.fromEntries(allowlistedIds.map((id) => [id, fresh ? cachedPricing!.map[id] ?? null : null]));
}

/** Retrieves live per-1M-token USD pricing from OpenRouter's public /models catalog (cached 10 min). Null when unavailable. */
export async function fetchOpenRouterPricingMap(
  allowlistedIds: ReadonlyArray<string>,
  fetcher: typeof fetch = fetch,
): Promise<Record<string, { input: number; output: number } | null>> {
  const now = Date.now();
  if (cachedPricing && now - cachedPricing.atMs < PRICING_TTL_MS) return cachedPricing.map;
  const empty: Record<string, { input: number; output: number } | null> = {};
  for (const id of allowlistedIds) empty[id] = null;
  try {
    const res = await fetcher("https://openrouter.ai/api/v1/models", {
      method: "GET",
      headers: { accept: "application/json" },
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) return empty;
    const body = (await res.json().catch(() => null)) as { data?: Array<Record<string, unknown>> } | null;
    if (!body || !Array.isArray(body.data)) return empty;
    const byId = new Map(body.data.map((m) => [String(m.id ?? ""), m]));
    const map: Record<string, { input: number; output: number } | null> = {};
    for (const id of allowlistedIds) {
      const row = byId.get(id);
      const pricing = row?.pricing as Record<string, unknown> | undefined;
      const priceValue = (value: unknown) =>
        (typeof value === "number" || (typeof value === "string" && value.trim() !== "")) ? Number(value) : NaN;
      const pIn = priceValue(pricing?.prompt);
      const pOut = priceValue(pricing?.completion);
      map[id] =
        Number.isFinite(pIn) && pIn >= 0 && Number.isFinite(pOut) && pOut >= 0
          ? { input: Math.round(pIn * 1e8) / 100, output: Math.round(pOut * 1e8) / 100 }
          : null;
    }
    cachedPricing = { atMs: now, map };
    return map;
  } catch {
    return empty;
  }
}

/** Reads ONE page (latest 200) of broker history deals for the dashboard History list — never pages the whole lifetime on every poll. */
export async function fetchRecentClosedTrades(
  env: Env,
  fetcher: typeof fetch = fetch,
  daysBack = 7,
  maxRows = 40,
): Promise<{ ok: true; rows: Array<{ id: string; closeTime: string | null; symbol: string; side: "BUY" | "SELL"; volume: number; profit: number }> } | { ok: false; message: string }> {
  const verified = await verifyPinnedDemoAccount(env, "read", fetcher);
  if (!verified.ok) return { ok: false, message: verified.message };
  const nowMs = Date.now();
  const fromIso = new Date(nowMs - daysBack * 86_400_000).toISOString();
  const toIso = new Date(nowMs + 60_000).toISOString();
  const range = [fromIso, toIso].map(encodeURIComponent).join("/");
  try {
    const res = await fetcher(`${verified.baseUrl}/history-deals/time/${range}?offset=0&limit=200`, {
      method: "GET",
      headers: { "auth-token": verified.apiKey, accept: "application/json" },
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(12_000),
    });
    const body = (await res.json().catch(() => null)) as unknown;
    if (!res.ok || !Array.isArray(body)) return { ok: false, message: "Broker history deals could not be read." };
    const rows = body
      .filter((raw): raw is Record<string, unknown> => Boolean(raw && typeof raw === "object"))
      .filter((d) => (d.type === "DEAL_TYPE_BUY" || d.type === "DEAL_TYPE_SELL") && String(d.entryType ?? "").startsWith("DEAL_ENTRY_OUT"))
      .map((d, idx) => {
        const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
        const profit = num(d.profit) + num(d.commission) + num(d.swap);
        const rawTime = d.time ?? d.closeTime ?? d.timestamp;
        const closeTime = typeof rawTime === "string"
          ? rawTime
          : typeof rawTime === "number" && Number.isFinite(rawTime)
            ? new Date(rawTime > 1e12 ? rawTime : rawTime * 1000).toISOString()
            : null;
        return {
          id: String(d.id ?? d.positionId ?? idx),
          closeTime,
          symbol: typeof d.symbol === "string" && d.symbol ? d.symbol : "—",
          side: (d.type === "DEAL_TYPE_SELL" ? "SELL" : "BUY") as "BUY" | "SELL",
          volume: num(d.volume),
          profit: Math.round(profit * 100) / 100,
        };
      });
    return { ok: true, rows: rows.slice(0, maxRows) };
  } catch {
    return { ok: false, message: "Broker history request timed out." };
  }
}
