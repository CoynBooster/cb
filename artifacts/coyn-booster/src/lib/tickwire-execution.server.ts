import { finitePositive, utcTimeMs, validBar } from "./tickwire-market-data";
import { createHash, randomUUID } from "node:crypto";
import type pg from "pg";
import { classifyTickwireHttp } from "./tickwire-results.server";
import { tickwireSelected } from "./fxapis-readiness.server";
import {
  evaluateTwoStageTrail,
  type TwoStageTrailInput,
} from "./scalper-engine/profit-vault";
import {
  evaluatePreTradeHook,
  type PreTradeCheckInput,
} from "./scalper-engine/pre-trade-hook";
import {
  finalizeTickwireIntent,
  recordTickwireEvent,
  reserveTickwireIntent,
  updateTickwireSession,
} from "./tickwire-ledger.server";

type Env = Record<string, string | undefined>;

export interface TickwireAccountSnapshot {
  verifiedDemo: boolean;
  login: string;
  server: string;
  broker: string;
  currency: string;
  balance: number;
  equity: number;
  margin: number;
  freeMargin: number;
  leverage?: number;
}

export interface TickwirePosition {
  id: string;
  symbol: string;
  type: "POSITION_TYPE_BUY" | "POSITION_TYPE_SELL" | string;
  volume: number;
  openPrice: number;
  currentPrice: number;
  stopLoss: number | null;
  takeProfit: number | null;
  profit: number;
  /** Broker order comment — used to distinguish robot-owned ("COYN BOOSTER...") vs manual positions. */
  comment?: string | null;
  magic?: number | null;
}

export interface TickwireCandle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
}

export interface TickwireSymbolSpec {
  symbol: string;
  minVolume: number;
  maxVolume: number;
  volumeStep: number;
  digits: number;
  point: number;
  stopsLevel: number;
  stopsLevelVerified: boolean;
  contractSize?: number;
  tickSize?: number;
}

export interface TickwireCurrentPrice {
  symbol: string;
  bid: number;
  ask: number;
  spreadPrice: number;
  /** Provider timestamp only. Never replace missing market time with receipt time. */
  timeMs?: number;
  /** Account-currency loss of one lot for one tick (REST quotes only). */
  lossTickValue?: number;
}

export interface TickwireExecutionConfigStatus {
  readOnlyKeyConfigured: boolean;
  tradingKeyConfigured: boolean;
  webhookSecretConfigured: boolean;
  accountBindingConfigured: boolean;
  demoOnly: true;
  symbols: string[];
  autonomousExecutionReady: boolean;
  blockers: string[];
}

export interface DemoOrderRequest {
  idempotencyKey: string;
  symbol: string;
  side: "BUY" | "SELL";
  /** MARKET for Standard Scalping; STOP for HFT Buy Stop / Sell Stop breakout orders */
  orderType?: "MARKET" | "STOP";
  openPrice?: number;
  volume: number;
  stopLoss: number;
  takeProfit?: number;
  comment?: string;
  preTrade: PreTradeCheckInput;
  /** Must be explicitly true only when broker-demo acceptance has passed for this account. */
  accepted?: boolean;
}

export interface DemoOrderOutcome {
  ok: boolean;
  status: "ACKNOWLEDGED" | "PARTIAL" | "REJECTED" | "UNKNOWN";
  idempotencyKey: string;
  requestHash: string;
  brokerOrderId?: string;
  errorCode?: string;
  message: string;
  unknownReconcileRequired: boolean;
}

export interface FlattenDemoResult {
  ok: boolean;
  closedCount: number;
  failedCount: number;
  unknownCount: number;
  remainingCount: number;
  message: string;
}

export type UsdLockStopResult =
  | { ok: true; stopLoss: number; updateRequired: boolean; reason: string }
  | { ok: false; reason: string };

/** Converts a USD lock to a price only when the broker's live valuation is complete. */
export function calculateUsdLockStop(input: {
  side: "BUY" | "SELL";
  accountCurrency: string;
  openPrice: number;
  currentStopLoss: number | null;
  bid: number;
  ask: number;
  volume: number;
  profitUsd: number;
  triggerUsd: number;
  lockUsd: number;
  tickSize: number | undefined;
  lossTickValue: number | undefined;
  digits: number;
  point: number;
  stopsLevel: number;
  stopsLevelVerified: boolean;
}): UsdLockStopResult {
  const {
    side, accountCurrency, openPrice, currentStopLoss, bid, ask, volume, profitUsd,
    triggerUsd, lockUsd, tickSize, lossTickValue, digits, point, stopsLevel, stopsLevelVerified,
  } = input;
  if (accountCurrency.trim().toUpperCase() !== "USD") return { ok: false, reason: `USD break-even is unsupported for ${accountCurrency || "unknown"} account currency.` };
  if (![openPrice, bid, ask, volume, profitUsd, triggerUsd, lockUsd, tickSize, lossTickValue, point, stopsLevel].every((v) => typeof v === "number" && Number.isFinite(v)) ||
      openPrice <= 0 || bid <= 0 || ask < bid || volume <= 0 || triggerUsd <= 0 || lockUsd <= 0 ||
      (tickSize ?? 0) <= 0 || (lossTickValue ?? 0) <= 0 || point <= 0 || stopsLevel < 0 ||
      !Number.isInteger(digits) || digits < 0 || digits > 10 || stopsLevelVerified !== true) {
    return { ok: false, reason: "Verified broker tick value, tick size, quote, or stop specification is unavailable." };
  }
  if (profitUsd < triggerUsd) return { ok: false, reason: "Per-position profit trigger has not been reached." };
  const monetaryPerPriceUnit = (lossTickValue! * volume) / tickSize!;
  if (!Number.isFinite(monetaryPerPriceUnit) || monetaryPerPriceUnit <= 0) {
    return { ok: false, reason: "Broker monetary conversion is invalid." };
  }
  const rawStop = openPrice + (side === "BUY" ? 1 : -1) * (lockUsd / monetaryPerPriceUnit);
  const tickUnits = rawStop / tickSize!;
  const alignedUnits = side === "BUY"
    ? Math.ceil(tickUnits - 1e-10)
    : Math.floor(tickUnits + 1e-10);
  const factor = 10 ** digits;
  const alignedPrice = alignedUnits * tickSize!;
  const stopLoss = side === "BUY"
    ? Math.ceil(alignedPrice * factor - 1e-10) / factor
    : Math.floor(alignedPrice * factor + 1e-10) / factor;
  if (Math.abs(stopLoss / tickSize! - Math.round(stopLoss / tickSize!)) > 1e-7) {
    return { ok: false, reason: "Broker tick size cannot be represented at the verified price precision." };
  }
  const priorStop = currentStopLoss !== null && currentStopLoss > 0 ? currentStopLoss : null;
  const improves = priorStop === null || (side === "BUY" ? stopLoss > priorStop : stopLoss < priorStop);
  if (!improves) {
    return {
      ok: true,
      stopLoss: priorStop!,
      updateRequired: false,
      reason: "Existing stop already protects at least the configured USD lock; no modification is needed.",
    };
  }
  const minimumGap = Math.max(point, point * stopsLevel);
  const referencePrice = side === "BUY" ? bid : ask;
  const brokerValid = side === "BUY"
    ? stopLoss <= referencePrice - minimumGap
    : stopLoss >= referencePrice + minimumGap;
  if (!brokerValid) return { ok: false, reason: "The requested lock-in stop violates the broker's current stop distance; existing protection was retained." };
  return {
    ok: true,
    stopLoss,
    updateRequired: true,
    reason: `Locks approximately USD ${lockUsd.toFixed(2)} using the verified broker tick value.`,
  };
}

export interface TickwirePendingOrder {
  id: string;
  symbol: string;
  type: string;
  openPrice: number;
  timeMs: number;
}

export interface ReconcileDemoResult {
  ok: boolean;
  account: TickwireAccountSnapshot | null;
  positions: TickwirePosition[];
  pendingOrders?: TickwirePendingOrder[];
  pendingOrderCount: number;
  message: string;
  errorCode?: string;
}

export interface AcceptanceTestResult {
  ok: boolean;
  steps: string[];
  positionId?: string;
  message: string;
  errorCode?: string;
}

function readExecutionConfig(env: Env) {
  const accountId = env.TICKWIRE_ACCOUNT_ID?.trim() || "";
  const expectedLogin = env.CB_TICKWIRE_EXPECTED_LOGIN?.trim() || "";
  const expectedServer = env.CB_TICKWIRE_EXPECTED_SERVER?.trim() || "";
  const readKey = env.TICKWIRE_API_KEY?.trim() || "";
  const tradingKey = env.TICKWIRE_TRADING_API_KEY?.trim() || "";
  const webhookSecret = env.TICKWIRE_WEBHOOK_SECRET?.trim() || "";
  const symbols = (env.CB_TICKWIRE_SYMBOLS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  return {
    accountId,
    expectedLogin,
    expectedServer,
    readKey,
    tradingKey,
    webhookSecret,
    symbols,
  };
}

export function getTickwireExecutionConfigStatus(
  env: Env,
  session?: { brokerDemoAcceptedAt?: string | null } | null,
  options?: { verifiedSymbol?: string | null },
): TickwireExecutionConfigStatus {
  const cfg = readExecutionConfig(env);
  const readOnlyKeyConfigured = /^tw_ro_[A-Za-z0-9_-]+$/.test(cfg.readKey);
  const tradingKeyConfigured = /^tw_live_[A-Za-z0-9_-]+$/.test(cfg.tradingKey);
  const webhookSecretConfigured = cfg.webhookSecret.length >= 16;
  const accountBindingConfigured = Boolean(
    cfg.accountId && cfg.expectedLogin && cfg.expectedServer && (cfg.symbols.length > 0 || options?.verifiedSymbol),
  );
  const brokerAccepted = Boolean(session?.brokerDemoAcceptedAt);

  const blockers: string[] = [];
  if (!tickwireSelected(env)) blockers.push("Tickwire execution is disabled by the selected provider. FXAPIS execution is not implemented.");
  if (!readOnlyKeyConfigured) blockers.push("Add TICKWIRE_API_KEY (tw_ro_...) in Render environment variables.");
  if (!accountBindingConfigured) blockers.push("Configure Tickwire account ID, expected demo login, server, and symbols.");
  if (!tradingKeyConfigured) blockers.push("Add TICKWIRE_TRADING_API_KEY (tw_live_...) scoped to your MT5 demo account.");
  if (!webhookSecretConfigured) blockers.push("Add TICKWIRE_WEBHOOK_SECRET (at least 16 chars) from Tickwire Webhooks.");
  if (!brokerAccepted) {
    blockers.push("Run the 1-Trade Demo Acceptance Test (minimum lot) to verify open, stop-loss modify, and close readback on the demo account.");
  }

  return {
    readOnlyKeyConfigured,
    tradingKeyConfigured,
    webhookSecretConfigured,
    accountBindingConfigured,
    demoOnly: true,
    symbols: cfg.symbols,
    autonomousExecutionReady:
      tickwireSelected(env) &&
      readOnlyKeyConfigured &&
      tradingKeyConfigured &&
      webhookSecretConfigured &&
      accountBindingConfigured &&
      brokerAccepted,
    blockers,
  };
}

function accountBaseUrl(accountId: string): string {
  return `https://api.tickwire.io/users/current/accounts/${encodeURIComponent(accountId)}`;
}

export function hashTradeIntent(payload: Record<string, unknown>): string {
  return createHash("sha256").update(JSON.stringify(payload), "utf8").digest("hex");
}

function isPinnedMt5Demo(
  info: Record<string, unknown> | null,
  expectedLogin: string,
  expectedServer: string,
): boolean {
  // Broker-neutral, strictly demo-only identity pin: exact MT5 login + exact server + DEMO trade mode.
  // Supports Weltrade, Exness, or any other MT5 broker reported by the hosted terminal without hardcoding a broker name.
  return (
    !!info &&
    typeof info === "object" &&
    info.platform === "mt5" &&
    info.type === "ACCOUNT_TRADE_MODE_DEMO" &&
    String(info.login) === expectedLogin &&
    info.server === expectedServer &&
    typeof info.broker === "string" &&
    info.broker.trim().length > 0
  );
}

async function fetchJsonStrict(
  url: string,
  init: RequestInit,
  fetcher: typeof fetch,
): Promise<
  | { ok: true; status: number; body: unknown; networkError: false }
  | { ok: false; status: number; networkError: boolean; body: unknown }
> {
  try {
    const response = await fetcher(url, {
      ...init,
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(12_000),
    });
    if (!response.ok) {
      return {
        ok: false,
        status: response.status,
        networkError: false,
        body: await response.json().catch(() => null),
      };
    }
    const body = await response.json().catch(() => null);
    return { ok: true, status: response.status, body, networkError: false };
  } catch {
    return { ok: false, status: 0, networkError: true, body: null };
  }
}

export async function verifyPinnedDemoAccount(
  env: Env,
  keyMode: "read" | "trade",
  fetcher: typeof fetch = fetch,
): Promise<
  | { ok: true; account: TickwireAccountSnapshot; apiKey: string; baseUrl: string }
  | { ok: false; errorCode: string; message: string }
> {
  if (!tickwireSelected(env)) {
    return { ok: false, errorCode: "PROVIDER_DISABLED", message: "Tickwire execution is disabled by the selected provider." };
  }
  const cfg = readExecutionConfig(env);
  if (
    !/^[A-Za-z0-9_-]{1,128}$/.test(cfg.accountId) ||
    !/^[0-9]{1,20}$/.test(cfg.expectedLogin) ||
    !cfg.expectedServer ||
    cfg.expectedServer.length > 128 ||
    /[\u0000-\u001f]/.test(cfg.expectedServer)
  ) {
    return {
      ok: false,
      errorCode: "ACCOUNT_BINDING_MISSING",
      message: "Configure Tickwire account ID, expected demo login, and exact server first.",
    };
  }

  const apiKey = keyMode === "trade" ? cfg.tradingKey : cfg.readKey;
  if (!apiKey) {
    return {
      ok: false,
      errorCode: keyMode === "trade" ? "TRADING_KEY_MISSING" : "API_KEY_MISSING",
      message:
        keyMode === "trade"
          ? "Add TICKWIRE_TRADING_API_KEY in server secrets for demo order execution."
          : "Add TICKWIRE_API_KEY in server secrets first.",
    };
  }
  if (
    (keyMode === "trade" && !/^tw_live_[A-Za-z0-9_-]+$/.test(apiKey)) ||
    (keyMode === "read" && !/^tw_ro_[A-Za-z0-9_-]+$/.test(apiKey))
  ) {
    return {
      ok: false,
      errorCode: "READ_ONLY_KEY_CANNOT_TRADE",
      message:
        "Read-only keys (tw_ro_) cannot submit or close orders. Add a demo trading key in TICKWIRE_TRADING_API_KEY.",
    };
  }

  const base = accountBaseUrl(cfg.accountId);
  const res = await fetchJsonStrict(
    `${base}/account-information`,
    {
      method: "GET",
      headers: { "auth-token": apiKey, accept: "application/json" },
    },
    fetcher,
  );
  if (!res.ok || !res.body || typeof res.body !== "object") {
    let message = "Tickwire returned an invalid account response. Demo verification remains blocked.";
    if (res.networkError) {
      message = "Tickwire account verification timed out or could not reach Tickwire. Check the terminal connection and retry.";
    } else if (!res.ok) {
      if (res.status === 401 || res.status === 403) {
        message = `Tickwire rejected the ${keyMode === "read" ? "read-only" : "trading"} key or its access to this account (HTTP ${res.status}). Check the key and account permissions in Render.`;
      } else if (res.status === 404) {
        message = "Tickwire could not find this account (HTTP 404). Check the configured account ID and its key permissions.";
      } else if (res.status === 429) {
        message = "Tickwire is rate limiting account verification (HTTP 429). Wait briefly before retrying.";
      } else {
        message = `Tickwire could not confirm the demo account (HTTP ${res.status}). Check Tickwire account health and retry.`;
      }
    }
    return {
      ok: false,
      errorCode: res.networkError ? "TICKWIRE_UNREACHABLE" : "ACCOUNT_INFO_REJECTED",
      message,
    };
  }

  const info = res.body as Record<string, unknown>;
  if (!isPinnedMt5Demo(info, cfg.expectedLogin, cfg.expectedServer)) {
    return {
      ok: false,
      errorCode: "DEMO_IDENTITY_MISMATCH",
      message: "Blocked: only the selected MT5 DEMO account matching the exact login and server is authorized. Real accounts are forbidden.",
    };
  }
  const fields = ["balance", "equity", "margin", "freeMargin"] as const;
  if (
    !fields.every((field) => typeof info[field] === "number" && Number.isFinite(info[field])) ||
    typeof info.currency !== "string" ||
    !/^[A-Z]{3,6}$/.test(info.currency)
  ) {
    return {
      ok: false,
      errorCode: "INVALID_ACCOUNT_METRICS",
      message: "Tickwire account financial data is incomplete. No action is authorized.",
    };
  }

  return {
    ok: true,
    apiKey,
    baseUrl: base,
    account: {
      verifiedDemo: true,
      login: String(info.login),
      server: String(info.server),
      broker: String(info.broker),
      currency: String(info.currency),
      balance: Number(info.balance),
      equity: Number(info.equity),
      margin: Number(info.margin),
      freeMargin: Number(info.freeMargin),
      ...(typeof info.leverage === "number" && Number.isFinite(info.leverage) && info.leverage > 0
        ? { leverage: Number(info.leverage) }
        : {}),
    },
  };
}

export async function reconcileDemoAccount(
  env: Env,
  fetcher: typeof fetch = fetch,
): Promise<ReconcileDemoResult> {
  const verified = await verifyPinnedDemoAccount(env, "read", fetcher);
  if (!verified.ok) {
    return {
      ok: false,
      account: null,
      positions: [],
      pendingOrderCount: 0,
      errorCode: verified.errorCode,
      message: verified.message,
    };
  }

  const [posRes, ordRes] = await Promise.all([
    fetchJsonStrict(
      `${verified.baseUrl}/positions`,
      { method: "GET", headers: { "auth-token": verified.apiKey, accept: "application/json" } },
      fetcher,
    ),
    fetchJsonStrict(
      `${verified.baseUrl}/orders`,
      { method: "GET", headers: { "auth-token": verified.apiKey, accept: "application/json" } },
      fetcher,
    ),
  ]);

  if (!posRes.ok || !Array.isArray(posRes.body) || !ordRes.ok || !Array.isArray(ordRes.body)) {
    return {
      ok: false,
      account: verified.account,
      positions: [],
      pendingOrderCount: 0,
      errorCode: "EXPOSURE_UNAVAILABLE",
      message:
        "Could not confirm both open positions and pending orders from Tickwire. Existing uncertainty stays locked.",
    };
  }

  if (
    posRes.body.some((item: unknown) => {
      if (!item || typeof item !== "object" || Array.isArray(item)) return true;
      const p = item as Record<string, unknown>;
      return (
        typeof p.id !== "string" ||
        !p.id ||
        typeof p.symbol !== "string" ||
        !p.symbol ||
        !["POSITION_TYPE_BUY", "POSITION_TYPE_SELL"].includes(String(p.type)) ||
        !["volume", "openPrice", "currentPrice", "profit"].every(
          (k) => typeof p[k] === "number" && Number.isFinite(p[k]),
        ) ||
        Number(p.volume) <= 0 ||
        Number(p.openPrice) <= 0 ||
        Number(p.currentPrice) <= 0
      );
    })
  ) {
    return {
      ok: false,
      account: verified.account,
      positions: [],
      pendingOrderCount: 0,
      errorCode: "INVALID_EXPOSURE",
      message: "Tickwire returned incomplete position data. No execution is authorized.",
    };
  }

  const positions: TickwirePosition[] = posRes.body.map((raw) => {
    const item = raw as Record<string, unknown>;
    return {
      id: String(item.id),
      symbol: String(item.symbol),
      type: String(item.type),
      volume: Number(item.volume),
      openPrice: Number(item.openPrice),
      currentPrice: Number(item.currentPrice),
      stopLoss: typeof item.stopLoss === "number" && Number.isFinite(item.stopLoss) ? item.stopLoss : null,
      takeProfit: typeof item.takeProfit === "number" && Number.isFinite(item.takeProfit) ? item.takeProfit : null,
      profit: Number(item.profit),
      comment: typeof item.comment === "string" ? item.comment : null,
      magic: typeof item.magic === "number" && Number.isFinite(item.magic) ? item.magic : null,
    };
  });

  const pendingOrders: TickwirePendingOrder[] = ordRes.body
    .filter((raw): raw is Record<string, unknown> => Boolean(raw && typeof raw === "object"))
    .map((item) => {
      const rawTime = item.time ?? item.brokerTime ?? item.openTime;
      const parsedMs =
        typeof rawTime === "number"
          ? rawTime > 1e12
            ? rawTime
            : rawTime * 1000
          : typeof rawTime === "string"
            ? Date.parse(rawTime)
            : NaN;
      return {
        id: String(item.id ?? ""),
        symbol: String(item.symbol ?? ""),
        type: String(item.type ?? ""),
        openPrice: Number(item.openPrice ?? 0),
        timeMs: Number.isFinite(parsedMs) ? parsedMs : 0,
      };
    })
    .filter((o) => o.id.length > 0 && o.symbol.length > 0);

  const pendingOrderCount = ordRes.body.length;

  return {
    ok: true,
    account: verified.account,
    positions,
    pendingOrders,
    pendingOrderCount,
    message: `Reconciled pinned MT5 demo account: ${positions.length} open position(s), ${pendingOrderCount} pending order(s).`,
  };
}

export type ClosedSessionResult = {
  /** Closed profit since the session started, including commission and swap. Excludes deposits. */
  netProfit: number;
  wins: number;
  losses: number;
  closedPositionIds: string[];
};

/** Sums broker trade deals into realised results per closed position. Open positions never count. */
export function summarizeClosedDeals(deals: unknown[]): ClosedSessionResult {
  const positions = new Map<string, { net: number; closed: boolean }>();
  let netProfit = 0;
  for (const raw of deals) {
    if (!raw || typeof raw !== "object") continue;
    const deal = raw as Record<string, unknown>;
    if (deal.type !== "DEAL_TYPE_BUY" && deal.type !== "DEAL_TYPE_SELL") continue;
    const net = [deal.profit, deal.commission, deal.swap].reduce<number>(
      (sum, value) => sum + (typeof value === "number" && Number.isFinite(value) ? value : 0),
      0,
    );
    netProfit += net;
    const key = typeof deal.positionId === "string" ? deal.positionId : String(deal.id);
    const entry = positions.get(key) ?? { net: 0, closed: false };
    entry.net += net;
    if (String(deal.entryType).startsWith("DEAL_ENTRY_OUT")) entry.closed = true;
    positions.set(key, entry);
  }
  const closed = [...positions].filter(([, p]) => p.closed);
  return {
    netProfit: Math.round(netProfit * 100) / 100,
    wins: closed.filter(([, p]) => p.net > 0).length,
    losses: closed.filter(([, p]) => p.net < 0).length,
    closedPositionIds: closed.map(([id]) => id),
  };
}

/** Returns null when the broker history cannot be read completely. Callers must not assume zero. */
export async function fetchClosedSessionResult(
  env: Env,
  sinceIso: string,
  nowMs: number,
  fetcher: typeof fetch = fetch,
): Promise<ClosedSessionResult | null> {
  const verified = await verifyPinnedDemoAccount(env, "read", fetcher);
  if (!verified.ok) return null;
  const range = [sinceIso, new Date(nowMs + 60_000).toISOString()].map(encodeURIComponent).join("/");
  const deals: unknown[] = [];
  for (let page = 0; page < 20; page++) {
    const res = await fetchJsonStrict(
      `${verified.baseUrl}/history-deals/time/${range}?offset=${page * 1000}&limit=1000`,
      { method: "GET", headers: { "auth-token": verified.apiKey, accept: "application/json" } },
      fetcher,
    );
    if (!res.ok || !Array.isArray(res.body)) return null;
    deals.push(...res.body);
    if (res.body.length < 1000) return summarizeClosedDeals(deals);
  }
  return null;
}

export async function fetchDemoSymbolSpec(
  env: Env,
  symbol: string,
  fetcher: typeof fetch = fetch,
  preverified?: { apiKey: string; baseUrl: string },
): Promise<{ ok: true; spec: TickwireSymbolSpec } | { ok: false; message: string }> {
  const verified = preverified
    ? ({ ok: true as const, apiKey: preverified.apiKey, baseUrl: preverified.baseUrl })
    : await verifyPinnedDemoAccount(env, "read", fetcher);
  if (!verified.ok) return { ok: false, message: verified.message };
  const res = await fetchJsonStrict(
    `${verified.baseUrl}/symbols/${encodeURIComponent(symbol)}/specification`,
    { method: "GET", headers: { "auth-token": verified.apiKey, accept: "application/json" } },
    fetcher,
  );
  if (!res.ok || !res.body || typeof res.body !== "object") {
    return { ok: false, message: `Could not read symbol specification for ${symbol}.` };
  }
  const s = res.body as Record<string, unknown>;
  const minVolume = Number(s.minVolume);
  const maxVolume = Number(s.maxVolume);
  const volumeStep = Number(s.volumeStep);
  const digits = Number.isInteger(s.digits) ? Number(s.digits) : 2;
  const point = typeof s.point === "number" && s.point > 0 ? s.point : Math.pow(10, -digits);
  const stopsLevelVerified = typeof s.stopsLevel === "number" && Number.isFinite(s.stopsLevel) && s.stopsLevel >= 0;
  const stopsLevel = stopsLevelVerified ? Number(s.stopsLevel) : 0;
  const contractSize = typeof s.contractSize === "number" && s.contractSize > 0 ? s.contractSize : undefined;
  if (!Number.isFinite(minVolume) || minVolume <= 0 || !Number.isFinite(maxVolume) || !Number.isFinite(volumeStep)) {
    return { ok: false, message: `Symbol specification for ${symbol} is incomplete.` };
  }
  return {
    ok: true,
    spec: {
      symbol, minVolume, maxVolume, volumeStep, digits, point, stopsLevel, stopsLevelVerified, contractSize,
      tickSize: typeof s.tickSize === "number" && s.tickSize > 0 ? s.tickSize : undefined,
    },
  };
}

export async function fetchDemoCandles(
  env: Env,
  symbol: string,
  timeframe: "1m" | "5m" | "15m" = "1m",
  limit = 60,
  fetcher: typeof fetch = fetch,
): Promise<{ ok: true; candles: TickwireCandle[] } | { ok: false; message: string }> {
  const verified = await verifyPinnedDemoAccount(env, "read", fetcher);
  if (!verified.ok) return { ok: false, message: verified.message };
  const tfSec = timeframe === "15m" ? 900 : timeframe === "5m" ? 300 : 60;
  const res = await fetchJsonStrict(
    `${verified.baseUrl}/historical-market-data/symbols/${encodeURIComponent(symbol)}/timeframes/${timeframe}/candles?limit=${Math.max(10, Math.min(300, limit))}`,
    { method: "GET", headers: { "auth-token": verified.apiKey, accept: "application/json" } },
    fetcher,
  );
  if (!res.ok || !Array.isArray(res.body)) {
    return { ok: false, message: `Could not read ${timeframe} candles for ${symbol}.` };
  }
  const nowSec = Math.floor(Date.now() / 1000);
  const candles: TickwireCandle[] = [];
  for (const raw of res.body) {
    if (!raw || typeof raw !== "object") return { ok: false, message: `Invalid ${timeframe} candle data for ${symbol}.` };
    const c = raw as Record<string, unknown>;
    const tMs = typeof c.time === "number" ? c.time * 1000 : utcTimeMs(c.time);
    const bar = { time: tMs / 1000, open: c.open, high: c.high, low: c.low, close: c.close } as TickwireCandle;
    if (!validBar(bar, tfSec) || (c.symbol !== undefined && c.symbol !== symbol) ||
        (c.timeframe !== undefined && c.timeframe !== timeframe)) {
      return { ok: false, message: `Invalid or mismatched ${timeframe} candle data for ${symbol}.` };
    }
    if (bar.time + tfSec > nowSec) continue;
    candles.push(bar);
  }
  candles.sort((a, b) => a.time - b.time);
  if (candles.some((bar, i) => i > 0 && bar.time - candles[i - 1].time !== tfSec)) {
    return { ok: false, message: `Missing or duplicate ${timeframe} candles for ${symbol}.` };
  }
  return { ok: true, candles };
}

export async function fetchDemoCurrentPrice(
  env: Env,
  symbol: string,
  fetcher: typeof fetch = fetch,
  observedAtMs = Date.now(),
  preverified?: { apiKey: string; baseUrl: string },
): Promise<{ ok: true; price: TickwireCurrentPrice } | { ok: false; message: string }> {
  const began = performance.now();
  const verified = preverified
    ? ({ ok: true as const, apiKey: preverified.apiKey, baseUrl: preverified.baseUrl })
    : await verifyPinnedDemoAccount(env, "read", fetcher);
  if (!verified.ok) return { ok: false, message: verified.message };
  const res = await fetchJsonStrict(
    `${verified.baseUrl}/symbols/${encodeURIComponent(symbol)}/current-price`,
    { method: "GET", headers: { "auth-token": verified.apiKey, accept: "application/json" } },
    fetcher,
  );
  if (!res.ok || !res.body || typeof res.body !== "object") {
    return { ok: false, message: `Could not read live bid/ask price for ${symbol}.` };
  }
  const p = res.body as Record<string, unknown>;
  const bid = p.bid;
  const ask = p.ask;
  if (!finitePositive(bid) || !finitePositive(ask) || ask < bid || (p.symbol !== undefined && p.symbol !== symbol)) {
    return { ok: false, message: `Live price quote for ${symbol} is invalid.` };
  }
  const rawTime = p.timeMs ?? p.timestampMs ?? p.time ?? p.timestamp;
  const providerTime = typeof rawTime === "number"
    ? rawTime > 1e12 ? rawTime : rawTime * 1000
    : utcTimeMs(rawTime);
  const receivedAtMs = observedAtMs + Math.max(0, performance.now() - began);
  if (!Number.isFinite(providerTime) || providerTime <= 0 || providerTime > receivedAtMs + 3_000 || receivedAtMs - providerTime > 20_000) {
    return { ok: false, message: `Provider quote time for ${symbol} is missing, stale, or invalid.` };
  }
  return {
    ok: true,
    price: {
      symbol, bid, ask, spreadPrice: Math.max(0, ask - bid),
      timeMs: providerTime,
      lossTickValue: Number(p.lossTickValue) > 0 ? Number(p.lossTickValue) : undefined,
    },
  };
}

function formatBrokerReason(body: Record<string, unknown>): string {
  const parts: string[] = [];
  if (typeof body.numericCode === "number" && Number.isFinite(body.numericCode)) {
    parts.push(`code ${body.numericCode}`);
  }
  if (typeof body.stringCode === "string" && /^[A-Za-z0-9_.-]{1,64}$/.test(body.stringCode)) {
    parts.push(body.stringCode);
  }
  if (typeof body.message === "string" && body.message.trim()) {
    const clean = body.message.replace(/[^A-Za-z0-9 _.,:/()-]/g, "").trim().slice(0, 100);
    if (clean) parts.push(clean);
  }
  return parts.length > 0 ? ` [${parts.join(" · ")}]` : "";
}

function roundToDigits(value: number, digits: number): number {
  const factor = Math.pow(10, digits);
  return Math.round(value * factor) / factor;
}

/**
 * Controlled 1-Trade Broker-Demo Acceptance Test (0.01 / minVolume lot):
 * Verifies real MT5 DEMO open with hard SL → /positions readback →
 * monotonic SL tighten via POSITION_MODIFY → readback → POSITION_CLOSE_ID → readback 0 remaining.
 */
export async function runBrokerDemoAcceptanceTest(
  env: Env,
  pool: pg.Pool,
  actor: string,
  symbol: string,
  fetcher: typeof fetch = fetch,
  delayMs = 800,
  options?: { allowBrokerVerifiedSymbol?: boolean },
): Promise<AcceptanceTestResult> {
  const steps: string[] = [];
  const cfg = readExecutionConfig(env);
  if (!cfg.symbols.includes(symbol) && !options?.allowBrokerVerifiedSymbol) {
    return {
      ok: false,
      steps,
      errorCode: "SYMBOL_NOT_ALLOWED",
      message: `Symbol ${symbol} is not in CB_TICKWIRE_SYMBOLS (${cfg.symbols.join(", ")}).`,
    };
  }

  const verified = await verifyPinnedDemoAccount(env, "trade", fetcher);
  if (!verified.ok) {
    return { ok: false, steps, errorCode: verified.errorCode, message: verified.message };
  }
  steps.push(`Verified MT5 DEMO account (${verified.account.broker}) ${verified.account.login} (${verified.account.server}).`);

  const before = await reconcileDemoAccount(env, fetcher);
  if (!before.ok) {
    return { ok: false, steps, errorCode: before.errorCode, message: before.message };
  }
  if (before.positions.some((p) => p.symbol === symbol)) {
    return {
      ok: false,
      steps,
      errorCode: "EXISTING_POSITION_PRESENT",
      message: `Close existing ${symbol} demo position(s) in MT5 first so acceptance starts from a clean slate.`,
    };
  }

  const [specRes, candleRes, priceRes] = await Promise.all([
    fetchDemoSymbolSpec(env, symbol, fetcher),
    fetchDemoCandles(env, symbol, "1m", 20, fetcher),
    fetchDemoCurrentPrice(env, symbol, fetcher),
  ]);
  if (!specRes.ok) return { ok: false, steps, errorCode: "SPEC_UNAVAILABLE", message: specRes.message };
  if (!candleRes.ok || candleRes.candles.length < 3) {
    return { ok: false, steps, errorCode: "CANDLES_UNAVAILABLE", message: "Could not read recent M1 candles for acceptance SL sizing." };
  }

  const spec = specRes.spec;
  const lastCandle = candleRes.candles[candleRes.candles.length - 1];
  const liveBid = priceRes.ok ? priceRes.price.bid : lastCandle.close;
  const liveSpread = priceRes.ok ? priceRes.price.spreadPrice : spec.point * 80;
  const avgRange =
    candleRes.candles.slice(-10).reduce((acc, c) => acc + Math.max(c.high - c.low, spec.point * 20), 0) /
    Math.min(10, candleRes.candles.length);
  const minStopDist = Math.max(
    liveSpread * 6,
    avgRange * 2.5,
    spec.point * Math.max(spec.stopsLevel + 300, 600),
  );
  const initialSl = roundToDigits(liveBid - minStopDist, spec.digits);
  const volume = spec.minVolume;
  const epoch = randomUUID().slice(0, 12);

  // 1. Reserve & submit 0.01-lot demo BUY with hard SL
  const openKey = `cb-accept-open-${epoch}`;
  const openPayload = {
    actionType: "ORDER_TYPE_BUY",
    symbol,
    volume,
    stopLoss: initialSl,
    comment: "CB DEMO ACCEPT",
  };
  const openDecision = await reserveTickwireIntent(pool, openKey, hashTradeIntent(openPayload), {
    allowDuringKillSwitch: true,
    env,
  });
  if (openDecision !== "RESERVED") {
    return { ok: false, steps, errorCode: "INTENT_BLOCKED", message: `Open intent could not be reserved (${openDecision}).` };
  }

  const openRes = await fetchJsonStrict(
    `${verified.baseUrl}/trade`,
    {
      method: "POST",
      headers: {
        "auth-token": verified.apiKey,
        "content-type": "application/json",
        accept: "application/json",
        "Idempotency-Key": openKey,
      },
      body: JSON.stringify(openPayload),
    },
    fetcher,
  );
  const openDisp = classifyTickwireHttp(openRes.status, openRes.body);
  const openBody = (openRes.body && typeof openRes.body === "object" ? openRes.body : {}) as Record<string, unknown>;
  const rawOrderId =
    openBody.positionId !== undefined
      ? String(openBody.positionId)
      : openBody.orderId !== undefined
        ? String(openBody.orderId)
        : undefined;
  await finalizeTickwireIntent(pool, openKey, openDisp, rawOrderId ?? null, env);

  if (!openRes.ok || openDisp !== "ACKNOWLEDGED") {
    const brokerDetail = formatBrokerReason(openBody);
    if (openDisp === "UNKNOWN" || openDisp === "PARTIAL") {
      await updateTickwireSession(pool, actor, () => ({ unknownReconcileRequired: true, lastReason: `Acceptance open returned UNKNOWN${brokerDetail}.` }), env);
    }
    return {
      ok: false,
      steps,
      errorCode: `ACCEPT_OPEN_${openDisp}`,
      message: `Demo acceptance open did not confirm (${openDisp}, HTTP ${openRes.status || "network"})${brokerDetail}.`,
    };
  }
  steps.push(`Submitted ${volume} lot ${symbol} BUY with hard SL ${initialSl}.`);

  // 2. Independent /positions readback to verify fill + SL
  let filledPos: TickwirePosition | undefined;
  for (let attempt = 0; attempt < 5; attempt++) {
    if (delayMs > 0) await new Promise((r) => setTimeout(r, delayMs));
    const check = await reconcileDemoAccount(env, fetcher);
    if (check.ok) {
      filledPos =
        check.positions.find((p) => rawOrderId && p.id === rawOrderId) ||
        check.positions.find((p) => p.symbol === symbol);
      if (filledPos) break;
    }
  }
  if (!filledPos || filledPos.stopLoss === null) {
    await updateTickwireSession(
      pool,
      actor,
      () => ({ unknownReconcileRequired: true, lastReason: "Acceptance position or stopLoss could not be read back from /positions." }),
      env,
    );
    return {
      ok: false,
      steps,
      errorCode: "ACCEPT_READBACK_FAILED",
      message: "Broker /positions readback did not confirm the filled position with a hard stop loss. Check MT5.",
    };
  }
  await finalizeTickwireIntent(pool, openKey, "CONFIRMED", filledPos.id, env);
  steps.push(`Read back filled position #${filledPos.id} on MT5 Demo (SL=${filledPos.stopLoss}).`);

  // 3. Tighten SL monotonically via POSITION_MODIFY and verify readback
  const tightenedSl = roundToDigits(
    filledPos.stopLoss + Math.max(spec.point * 10, (filledPos.openPrice - filledPos.stopLoss) * 0.1),
    spec.digits,
  );
  const modKey = `cb-accept-sl-${epoch}`;
  const modPayload = {
    actionType: "POSITION_MODIFY",
    positionId: filledPos.id,
    stopLoss: tightenedSl,
  };
  await reserveTickwireIntent(pool, modKey, hashTradeIntent(modPayload), { allowDuringKillSwitch: true, env });
  const modRes = await fetchJsonStrict(
    `${verified.baseUrl}/trade`,
    {
      method: "POST",
      headers: {
        "auth-token": verified.apiKey,
        "content-type": "application/json",
        accept: "application/json",
        "Idempotency-Key": modKey,
      },
      body: JSON.stringify(modPayload),
    },
    fetcher,
  );
  const modDisp = classifyTickwireHttp(modRes.status, modRes.body);
  await finalizeTickwireIntent(pool, modKey, modDisp === "ACKNOWLEDGED" ? "CONFIRMED" : modDisp, filledPos.id, env);
  if (!modRes.ok || modDisp !== "ACKNOWLEDGED") {
    steps.push(`SL tighten to ${tightenedSl} returned ${modDisp}; proceeding immediately to close test position.`);
  } else {
    steps.push(`Tightened SL via POSITION_MODIFY to ${tightenedSl}.`);
  }

  // 4. Close the exact test position via POSITION_CLOSE_ID and verify 0 remaining
  const closeKey = `cb-accept-close-${epoch}`;
  const closePayload = {
    actionType: "POSITION_CLOSE_ID",
    positionId: filledPos.id,
  };
  await reserveTickwireIntent(pool, closeKey, hashTradeIntent(closePayload), { allowDuringKillSwitch: true, env });
  const closeRes = await fetchJsonStrict(
    `${verified.baseUrl}/trade`,
    {
      method: "POST",
      headers: {
        "auth-token": verified.apiKey,
        "content-type": "application/json",
        accept: "application/json",
        "Idempotency-Key": closeKey,
      },
      body: JSON.stringify(closePayload),
    },
    fetcher,
  );
  const closeDisp = classifyTickwireHttp(closeRes.status, closeRes.body);
  await finalizeTickwireIntent(pool, closeKey, closeDisp, filledPos.id, env);

  let closedVerified = false;
  for (let attempt = 0; attempt < 5; attempt++) {
    if (delayMs > 0) await new Promise((r) => setTimeout(r, delayMs));
    const after = await reconcileDemoAccount(env, fetcher);
    if (after.ok && !after.positions.some((p) => p.id === filledPos!.id)) {
      closedVerified = true;
      break;
    }
  }

  if (!closedVerified) {
    await updateTickwireSession(
      pool,
      actor,
      () => ({ unknownReconcileRequired: true, lastReason: `Acceptance position #${filledPos!.id} still visible after close.` }),
      env,
    );
    return {
      ok: false,
      steps,
      positionId: filledPos.id,
      errorCode: "ACCEPT_CLOSE_UNVERIFIED",
      message: `Test position #${filledPos.id} did not confirm closed on /positions readback. Close it in MT5.`,
    };
  }
  await finalizeTickwireIntent(pool, closeKey, "CONFIRMED", filledPos.id, env);
  steps.push(`Verified position #${filledPos.id} closed on MT5 Demo (0 remaining test exposure).`);

  if (!modRes.ok || modDisp !== "ACKNOWLEDGED") {
    return {
      ok: false,
      steps,
      positionId: filledPos.id,
      errorCode: "ACCEPT_SL_MODIFY_FAILED",
      message: `Open and close passed, but SL modification returned ${modDisp}. Acceptance not recorded yet.`,
    };
  }

  const nowIso = new Date().toISOString();
  const summary = `Passed 1-trade MT5 Demo acceptance (${volume} ${symbol}, pos #${filledPos.id}: open + SL modify + close verified).`;
  await updateTickwireSession(
    pool,
    actor,
    () => ({
      brokerDemoAcceptedAt: nowIso,
      brokerDemoAcceptanceSummary: summary,
      lastReconciledAt: nowIso,
      lastReason: summary,
    }),
    env,
  );
  await recordTickwireEvent(pool, actor, "owner", "ACCEPTANCE_PASSED", summary, undefined, env);

  return { ok: true, steps, positionId: filledPos.id, message: summary };
}

export async function submitDemoOrder(
  env: Env,
  req: DemoOrderRequest,
  fetcher: typeof fetch = fetch,
): Promise<DemoOrderOutcome> {
  const isStopOrder = req.orderType === "STOP" && Number.isFinite(req.openPrice) && (req.openPrice ?? 0) > 0;
  const payload = {
    actionType: isStopOrder
      ? req.side === "BUY"
        ? "ORDER_TYPE_BUY_STOP"
        : "ORDER_TYPE_SELL_STOP"
      : req.side === "BUY"
        ? "ORDER_TYPE_BUY"
        : "ORDER_TYPE_SELL",
    symbol: req.symbol,
    volume: req.volume,
    ...(isStopOrder ? { openPrice: req.openPrice } : {}),
    stopLoss: req.stopLoss,
    ...(req.takeProfit ? { takeProfit: req.takeProfit } : {}),
    comment: (req.comment || "COYN BOOSTER 1.0").slice(0, 31),
  };
  const requestHash = hashTradeIntent(payload);

  if (!req.accepted) {
    return {
      ok: false,
      status: "REJECTED",
      idempotencyKey: req.idempotencyKey,
      requestHash,
      errorCode: "EXECUTOR_NOT_ACCEPTED",
      message: "Persistent demo execution has not passed readiness and broker acceptance. No order sent.",
      unknownReconcileRequired: false,
    };
  }

  const hook = evaluatePreTradeHook(req.preTrade);
  if (hook.decision !== "allow") {
    return {
      ok: false,
      status: "REJECTED",
      idempotencyKey: req.idempotencyKey,
      requestHash,
      errorCode: hook.code,
      message: hook.reason,
      unknownReconcileRequired: false,
    };
  }

  const verified = await verifyPinnedDemoAccount(env, "trade", fetcher);
  if (!verified.ok) {
    return {
      ok: false,
      status: "REJECTED",
      idempotencyKey: req.idempotencyKey,
      requestHash,
      errorCode: verified.errorCode,
      message: verified.message,
      unknownReconcileRequired: false,
    };
  }

  const res = await fetchJsonStrict(
    `${verified.baseUrl}/trade`,
    {
      method: "POST",
      headers: {
        "auth-token": verified.apiKey,
        "content-type": "application/json",
        accept: "application/json",
        "Idempotency-Key": req.idempotencyKey,
      },
      body: JSON.stringify(payload),
    },
    fetcher,
  );

  if (!res.ok) {
    const isUnknown = classifyTickwireHttp(res.status, res.body) !== "REJECTED";
    return {
      ok: false,
      status: isUnknown ? "UNKNOWN" : "REJECTED",
      idempotencyKey: req.idempotencyKey,
      requestHash,
      errorCode: isUnknown ? "ORDER_OUTCOME_UNKNOWN" : "ORDER_REJECTED",
      message: isUnknown
        ? "Order outcome is unknown. Reconcile open positions before retrying."
        : `Tickwire rejected the order (HTTP ${res.status}).`,
      unknownReconcileRequired: isUnknown,
    };
  }

  const body = (res.body && typeof res.body === "object" ? res.body : {}) as Record<string, unknown>;
  const disposition = classifyTickwireHttp(res.status, body);
  if (disposition === "UNKNOWN" || disposition === "PARTIAL") {
    return {
      ok: false,
      status: disposition,
      idempotencyKey: req.idempotencyKey,
      requestHash,
      errorCode: "PROVIDER_RETURNED_UNKNOWN",
      message: "Tickwire returned an unknown order outcome. Reconcile open positions before retrying.",
      unknownReconcileRequired: true,
    };
  }

  const brokerOrderId =
    body.positionId !== undefined
      ? String(body.positionId)
      : body.orderId !== undefined
        ? String(body.orderId)
        : undefined;

  return {
    ok: disposition === "ACKNOWLEDGED",
    status: disposition,
    idempotencyKey: req.idempotencyKey,
    requestHash,
    brokerOrderId,
    message:
      disposition === "REJECTED"
        ? "Broker rejected the request. No fill confirmed."
        : `Demo order acknowledged (${req.side} ${req.volume} ${req.symbol}, SL=${req.stopLoss}).`,
    unknownReconcileRequired: false,
  };
}

export async function modifyDemoPositionStopLoss(
  env: Env,
  positionId: string,
  idempotencyKey: string,
  trailInput: TwoStageTrailInput,
  takeProfit?: number | null,
  fetcher: typeof fetch = fetch,
  accepted = false,
): Promise<{ ok: boolean; modified: boolean; nextStopLoss: number; stage: string; message: string }> {
  if (!accepted) {
    return {
      ok: false,
      modified: false,
      nextStopLoss: trailInput.currentStopLoss,
      stage: "INITIAL",
      message: "Persistent demo executor and stop-readback path have not passed acceptance. No modification sent.",
    };
  }
  const trail = evaluateTwoStageTrail(trailInput);
  if (!trail.moved) {
    return {
      ok: true,
      modified: false,
      nextStopLoss: trail.nextStopLoss,
      stage: trail.stage,
      message: trail.reason,
    };
  }

  const verified = await verifyPinnedDemoAccount(env, "trade", fetcher);
  if (!verified.ok) {
    return {
      ok: false,
      modified: false,
      nextStopLoss: trailInput.currentStopLoss,
      stage: trail.stage,
      message: verified.message,
    };
  }

  const res = await fetchJsonStrict(
    `${verified.baseUrl}/trade`,
    {
      method: "POST",
      headers: {
        "auth-token": verified.apiKey,
        "content-type": "application/json",
        accept: "application/json",
        "Idempotency-Key": idempotencyKey,
      },
      body: JSON.stringify({
        actionType: "POSITION_MODIFY",
        positionId,
        stopLoss: trail.nextStopLoss,
        ...(takeProfit ? { takeProfit } : {}),
      }),
    },
    fetcher,
  );

  if (!res.ok || classifyTickwireHttp(res.status, res.body) !== "ACKNOWLEDGED") {
    return {
      ok: false,
      modified: false,
      nextStopLoss: trailInput.currentStopLoss,
      stage: trail.stage,
      message: `Stop loss update failed (HTTP ${res.status || "network"}).`,
    };
  }

  return {
    ok: true,
    modified: true,
    nextStopLoss: trail.nextStopLoss,
    stage: trail.stage,
    message: `${trail.reason} Updated SL to ${trail.nextStopLoss}.`,
  };
}

export async function modifyDemoPositionStopLossTo(
  env: Env,
  positionId: string,
  idempotencyKey: string,
  stopLoss: number,
  takeProfit: number | null,
  fetcher: typeof fetch = fetch,
  accepted = false,
): Promise<{ ok: boolean; status: "ACKNOWLEDGED" | "REJECTED" | "PARTIAL" | "UNKNOWN"; message: string }> {
  if (!accepted) return { ok: false, status: "REJECTED", message: "Demo execution acceptance is not active. No stop modification was sent." };
  if (!positionId || !Number.isFinite(stopLoss) || stopLoss <= 0) {
    return { ok: false, status: "REJECTED", message: "Invalid position or stop price. No modification was sent." };
  }
  const verified = await verifyPinnedDemoAccount(env, "trade", fetcher);
  if (!verified.ok) return { ok: false, status: "REJECTED", message: verified.message };
  const res = await fetchJsonStrict(
    `${verified.baseUrl}/trade`,
    {
      method: "POST",
      headers: {
        "auth-token": verified.apiKey,
        "content-type": "application/json",
        accept: "application/json",
        "Idempotency-Key": idempotencyKey,
      },
      body: JSON.stringify({
        actionType: "POSITION_MODIFY",
        positionId,
        stopLoss,
        ...(takeProfit !== null && Number.isFinite(takeProfit) && takeProfit > 0 ? { takeProfit } : {}),
      }),
    },
    fetcher,
  );
  const status = classifyTickwireHttp(res.status, res.body);
  const providerReason = res.body && typeof res.body === "object" && !Array.isArray(res.body)
    ? formatBrokerReason(res.body as Record<string, unknown>)
    : "";
  return {
    ok: res.ok && status === "ACKNOWLEDGED",
    status,
    message: status === "ACKNOWLEDGED"
      ? `Updated #${positionId} stop to ${stopLoss}; fixed take-profit was retained.`
      : `Stop modification returned ${status}${providerReason}; existing protection was not assumed to change.`,
  };
}

/** Closes and reconciles one exact-symbol basket; positions from other symbols are never submitted. */
export async function closeDemoSymbolBasket(
  env: Env,
  symbol: string,
  idempotencyKey: string,
  fetcher: typeof fetch = fetch,
  accepted = false,
): Promise<FlattenDemoResult> {
  if (!accepted) {
    return { ok: false, closedCount: 0, failedCount: 0, unknownCount: 1, remainingCount: 0, message: "Demo acceptance is not active. No symbol basket close was sent." };
  }
  const target = symbol.trim();
  if (!target) return { ok: false, closedCount: 0, failedCount: 1, unknownCount: 0, remainingCount: 0, message: "A symbol is required for a scoped basket close." };
  const verified = await verifyPinnedDemoAccount(env, "trade", fetcher);
  if (!verified.ok) return { ok: false, closedCount: 0, failedCount: 0, unknownCount: 1, remainingCount: 0, message: verified.message };

  const positionsRes = await fetchJsonStrict(`${verified.baseUrl}/positions`, {
    method: "GET", headers: { "auth-token": verified.apiKey, accept: "application/json" },
  }, fetcher);
  if (!positionsRes.ok || !Array.isArray(positionsRes.body)) {
    return { ok: false, closedCount: 0, failedCount: 0, unknownCount: 1, remainingCount: 0, message: "Could not read positions before the scoped close." };
  }
  if (positionsRes.body.some((raw) => !raw || typeof raw !== "object" || typeof (raw as Record<string, unknown>).symbol !== "string" || typeof (raw as Record<string, unknown>).id !== "string")) {
    return { ok: false, closedCount: 0, failedCount: 0, unknownCount: 1, remainingCount: 0, message: "Position symbols could not be verified; no basket close was sent." };
  }
  const ordersRes = await fetchJsonStrict(`${verified.baseUrl}/orders`, {
    method: "GET", headers: { "auth-token": verified.apiKey, accept: "application/json" },
  }, fetcher);
  if (!ordersRes.ok || !Array.isArray(ordersRes.body)) {
    return { ok: false, closedCount: 0, failedCount: 0, unknownCount: 1, remainingCount: 0, message: "Could not verify pending orders before the scoped basket close." };
  }
  if (ordersRes.body.some((raw) => !raw || typeof raw !== "object" || typeof (raw as Record<string, unknown>).symbol !== "string" || typeof (raw as Record<string, unknown>).id !== "string")) {
    return { ok: false, closedCount: 0, failedCount: 0, unknownCount: 1, remainingCount: 0, message: "Pending-order symbols could not be verified; no basket close was sent." };
  }
  const targetOrders = ordersRes.body
    .map((raw) => raw as Record<string, unknown>)
    .filter((order) => order.symbol === target);
  const targets = positionsRes.body
    .map((raw) => raw as Record<string, unknown>)
    .filter((position) => position.symbol === target);
  let closedCount = 0;
  let failedCount = 0;
  let unknownCount = 0;
  for (const order of targetOrders) {
    const res = await fetchJsonStrict(`${verified.baseUrl}/trade`, {
      method: "POST",
      headers: {
        "auth-token": verified.apiKey,
        "content-type": "application/json",
        accept: "application/json",
        "Idempotency-Key": `${idempotencyKey}-cancel-${String(order.id)}`.slice(0, 255),
      },
      body: JSON.stringify({ actionType: "ORDER_CANCEL", orderId: String(order.id) }),
    }, fetcher);
    const status = classifyTickwireHttp(res.status, res.body);
    if (status === "PARTIAL" || status === "UNKNOWN") unknownCount += 1;
    else if (!(res.ok && status === "ACKNOWLEDGED")) failedCount += 1;
  }
  for (const position of targets) {
    const res = await fetchJsonStrict(`${verified.baseUrl}/trade`, {
      method: "POST",
      headers: {
        "auth-token": verified.apiKey,
        "content-type": "application/json",
        accept: "application/json",
        "Idempotency-Key": `${idempotencyKey}-${String(position.id)}`.slice(0, 255),
      },
      body: JSON.stringify({ actionType: "POSITION_CLOSE_ID", positionId: String(position.id) }),
    }, fetcher);
    const status = classifyTickwireHttp(res.status, res.body);
    if (res.ok && status === "ACKNOWLEDGED") closedCount += 1;
    else if (status === "PARTIAL" || status === "UNKNOWN") unknownCount += 1;
    else failedCount += 1;
  }

  const after = await fetchJsonStrict(`${verified.baseUrl}/positions`, {
    method: "GET", headers: { "auth-token": verified.apiKey, accept: "application/json" },
  }, fetcher);
  if (!after.ok || !Array.isArray(after.body)) {
    return { ok: false, closedCount, failedCount, unknownCount: unknownCount + 1, remainingCount: 0, message: `Could not verify ${target} basket closure after submitting ${targets.length} close request(s).` };
  }
  if (after.body.some((raw) => !raw || typeof raw !== "object" || typeof (raw as Record<string, unknown>).symbol !== "string")) {
    return { ok: false, closedCount, failedCount, unknownCount: unknownCount + 1, remainingCount: 0, message: `${target} basket readback contained an unverifiable position.` };
  }
  const remainingPositions = after.body.filter((raw) => (raw as Record<string, unknown>).symbol === target).length;
  const afterOrders = await fetchJsonStrict(`${verified.baseUrl}/orders`, {
    method: "GET", headers: { "auth-token": verified.apiKey, accept: "application/json" },
  }, fetcher);
  if (!afterOrders.ok || !Array.isArray(afterOrders.body) ||
      afterOrders.body.some((raw) => !raw || typeof raw !== "object" || typeof (raw as Record<string, unknown>).symbol !== "string")) {
    return { ok: false, closedCount, failedCount, unknownCount: unknownCount + 1, remainingCount: remainingPositions, message: `${target} position closure was read back, but pending-order status could not be verified.` };
  }
  const remainingOrders = afterOrders.body.filter((raw) => (raw as Record<string, unknown>).symbol === target).length;
  const remainingCount = remainingPositions + remainingOrders;
  const ok = remainingCount === 0;
  return {
    ok,
    closedCount,
    failedCount: ok ? 0 : failedCount + (failedCount === 0 && unknownCount === 0 ? remainingCount : 0),
    unknownCount: ok ? 0 : unknownCount,
    remainingCount,
    message: ok
      ? `Verified ${target} basket closed and its pending orders cancelled (${closedCount} position close(s) acknowledged); other symbols were not submitted.`
      : `${target} basket close is incomplete: ${remainingPositions} position(s) and ${remainingOrders} pending order(s) remain after readback.`,
  };
}

export async function cancelPendingDemoOrder(
  env: Env,
  orderId: string,
  idempotencyKey: string,
  fetcher: typeof fetch = fetch,
): Promise<{ ok: boolean; message: string }> {
  const verified = await verifyPinnedDemoAccount(env, "trade", fetcher);
  if (!verified.ok) return { ok: false, message: verified.message };
  const res = await fetchJsonStrict(
    `${verified.baseUrl}/trade`,
    {
      method: "POST",
      headers: {
        "auth-token": verified.apiKey,
        "content-type": "application/json",
        "idempotency-key": idempotencyKey,
        accept: "application/json",
      },
      body: JSON.stringify({
        actionType: "ORDER_CANCEL",
        orderId,
      }),
    },
    fetcher,
  );
  const disposition = classifyTickwireHttp(res.status, res.body);
  return {
    ok: res.ok && disposition === "ACKNOWLEDGED",
    message: disposition === "ACKNOWLEDGED" ? `Cancelled pending order #${orderId}.` : `Cancel returned ${disposition}.`,
  };
}

export async function attachSlTpToPosition(
  env: Env,
  positionId: string,
  stopLoss: number,
  takeProfit: number | null,
  idempotencyKey: string,
  fetcher: typeof fetch = fetch,
): Promise<{ ok: boolean; message: string }> {
  const verified = await verifyPinnedDemoAccount(env, "trade", fetcher);
  if (!verified.ok) return { ok: false, message: verified.message };
  const res = await fetchJsonStrict(
    `${verified.baseUrl}/trade`,
    {
      method: "POST",
      headers: {
        "auth-token": verified.apiKey,
        "content-type": "application/json",
        "idempotency-key": idempotencyKey,
        accept: "application/json",
      },
      body: JSON.stringify({
        actionType: "POSITION_MODIFY",
        positionId,
        stopLoss,
        ...(takeProfit !== null && Number.isFinite(takeProfit) && takeProfit > 0 ? { takeProfit } : {}),
      }),
    },
    fetcher,
  );
  const disposition = classifyTickwireHttp(res.status, res.body);
  return {
    ok: res.ok && disposition === "ACKNOWLEDGED",
    message: disposition === "ACKNOWLEDGED" ? `Updated #${positionId} SL=${stopLoss}${takeProfit ? ` TP=${takeProfit}` : ""}.` : `Modify returned ${disposition}.`,
  };
}

export async function closeSingleDemoPosition(
  env: Env,
  positionId: string,
  idempotencyKey: string,
  fetcher: typeof fetch = fetch,
): Promise<{ ok: boolean; message: string }> {
  const verified = await verifyPinnedDemoAccount(env, "trade", fetcher);
  if (!verified.ok) return { ok: false, message: verified.message };
  const res = await fetchJsonStrict(
    `${verified.baseUrl}/trade`,
    {
      method: "POST",
      headers: {
        "auth-token": verified.apiKey,
        "content-type": "application/json",
        "idempotency-key": idempotencyKey,
        accept: "application/json",
      },
      body: JSON.stringify({
        actionType: "POSITION_CLOSE_ID",
        positionId,
      }),
    },
    fetcher,
  );
  const disposition = classifyTickwireHttp(res.status, res.body);
  return {
    ok: res.ok && disposition === "ACKNOWLEDGED",
    message: disposition === "ACKNOWLEDGED" ? `Closed #${positionId}.` : `Close returned ${disposition}.`,
  };
}

export async function flattenAllDemoPositions(
  env: Env,
  killSwitchEpoch: string,
  fetcher: typeof fetch = fetch,
  accepted = false,
  verifyDelayMs = 600,
): Promise<FlattenDemoResult> {
  if (!accepted) {
    return {
      ok: false,
      closedCount: 0,
      failedCount: 0,
      unknownCount: 1,
      remainingCount: 0,
      message:
        "Remote flatten is not enabled until broker-demo acceptance passes. No broker close was sent. Manage existing positions in MT5.",
    };
  }

  const verified = await verifyPinnedDemoAccount(env, "trade", fetcher);
  if (!verified.ok) {
    return {
      ok: false,
      closedCount: 0,
      failedCount: 0,
      unknownCount: 1,
      remainingCount: 0,
      message: verified.message,
    };
  }

  const posRes = await fetchJsonStrict(
    `${verified.baseUrl}/positions`,
    { method: "GET", headers: { "auth-token": verified.apiKey, accept: "application/json" } },
    fetcher,
  );
  if (!posRes.ok || !Array.isArray(posRes.body)) {
    return {
      ok: false,
      closedCount: 0,
      failedCount: 0,
      unknownCount: 1,
      remainingCount: 0,
      message: "Kill switch engaged locally, but Tickwire open positions could not be fetched. Reconcile immediately.",
    };
  }

  const openIds = posRes.body
    .filter((raw): raw is Record<string, unknown> => !!raw && typeof raw === "object" && "id" in raw)
    .map((raw) => String(raw.id));

  if (openIds.length === 0) {
    return {
      ok: true,
      closedCount: 0,
      failedCount: 0,
      unknownCount: 0,
      remainingCount: 0,
      message: "Kill switch engaged. Verified 0 open demo positions.",
    };
  }

  let failedCount = 0;
  let unknownCount = 0;
  for (const positionId of openIds) {
    const key = `cb-flatten-${killSwitchEpoch}-${positionId}`;
    const closeRes = await fetchJsonStrict(
      `${verified.baseUrl}/trade`,
      {
        method: "POST",
        headers: {
          "auth-token": verified.apiKey,
          "content-type": "application/json",
          accept: "application/json",
          "Idempotency-Key": key,
        },
        body: JSON.stringify({
          actionType: "POSITION_CLOSE_ID",
          positionId,
        }),
      },
      fetcher,
    );
    const disposition = classifyTickwireHttp(closeRes.status, closeRes.body);
    if (disposition === "REJECTED") failedCount += 1;
    else if (disposition === "UNKNOWN" || disposition === "PARTIAL") unknownCount += 1;
  }

  // Independently read back /positions to verify actual closure
  if (verifyDelayMs > 0) await new Promise((r) => setTimeout(r, verifyDelayMs));
  const after = await fetchJsonStrict(
    `${verified.baseUrl}/positions`,
    { method: "GET", headers: { "auth-token": verified.apiKey, accept: "application/json" } },
    fetcher,
  );
  if (!after.ok || !Array.isArray(after.body)) {
    return {
      ok: false,
      closedCount: 0,
      failedCount,
      unknownCount: Math.max(1, unknownCount),
      remainingCount: openIds.length,
      message: "Close requests were sent, but post-flatten /positions readback failed. Verify in MT5.",
    };
  }

  const remainingCount = after.body.length;
  const closedCount = Math.max(0, openIds.length - remainingCount);
  const ok = remainingCount === 0 && failedCount === 0 && unknownCount === 0;
  return {
    ok,
    closedCount,
    failedCount,
    unknownCount,
    remainingCount,
    message: ok
      ? `Kill switch engaged and verified: closed ${closedCount} demo position(s), 0 remaining.`
      : `Kill switch engaged: ${closedCount} closed, ${remainingCount} remaining, ${failedCount} rejected, ${unknownCount} unknown. Check MT5.`,
  };
}

/** Higher-timeframe candles for top-down analysis. Lenient (weekend/session gaps allowed); callers must fail soft. */
export async function fetchHtfCandles(
  env: Env,
  symbol: string,
  timeframe: "30m" | "1h" | "4h" | "1d" | "1w",
  limit = 60,
  fetcher: typeof fetch = fetch,
): Promise<{ ok: true; candles: TickwireCandle[] } | { ok: false; message: string }> {
  const verified = await verifyPinnedDemoAccount(env, "read", fetcher);
  if (!verified.ok) return { ok: false, message: verified.message };
  const tfSec = { "30m": 1800, "1h": 3600, "4h": 14400, "1d": 86400, "1w": 604800 }[timeframe];
  const res = await fetchJsonStrict(
    `${verified.baseUrl}/historical-market-data/symbols/${encodeURIComponent(symbol)}/timeframes/${timeframe}/candles?limit=${Math.max(10, Math.min(300, limit))}`,
    { method: "GET", headers: { "auth-token": verified.apiKey, accept: "application/json" } },
    fetcher,
  );
  if (!res.ok || !Array.isArray(res.body)) return { ok: false, message: `Could not read ${timeframe} candles for ${symbol}.` };
  const nowSec = Math.floor(Date.now() / 1000);
  const candles: TickwireCandle[] = [];
  for (const raw of res.body) {
    if (!raw || typeof raw !== "object") continue;
    const c = raw as Record<string, unknown>;
    const tMs = typeof c.time === "number" ? c.time * 1000 : utcTimeMs(c.time);
    const bar = { time: tMs / 1000, open: c.open, high: c.high, low: c.low, close: c.close } as TickwireCandle;
    if (![bar.time, bar.open, bar.high, bar.low, bar.close].every((n) => typeof n === "number" && Number.isFinite(n))) continue;
    if (bar.time + tfSec > nowSec) continue;
    candles.push(bar);
  }
  candles.sort((a, b) => a.time - b.time);
  return candles.length >= 10 ? { ok: true, candles } : { ok: false, message: `Not enough ${timeframe} candles for ${symbol}.` };
}
