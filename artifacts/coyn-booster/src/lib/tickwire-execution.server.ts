import { createHash } from "node:crypto";
import { classifyTickwireHttp } from "./tickwire-results.server";
import {
  evaluateTwoStageTrail,
  type TwoStageTrailInput,
} from "./scalper-engine/profit-vault";
import {
  evaluatePreTradeHook,
  type PreTradeCheckInput,
} from "./scalper-engine/pre-trade-hook";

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
}

export interface TickwireExecutionConfigStatus {
  readOnlyKeyConfigured: boolean;
  tradingKeyConfigured: boolean;
  webhookSecretConfigured: boolean;
  accountBindingConfigured: boolean;
  demoOnly: true;
  symbols: string[];
  autonomousExecutionReady: false;
  blockers: string[];
}

export interface DemoOrderRequest {
  idempotencyKey: string;
  symbol: string;
  side: "BUY" | "SELL";
  volume: number;
  stopLoss: number;
  takeProfit?: number;
  comment?: string;
  preTrade: PreTradeCheckInput;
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
  message: string;
}

export interface ReconcileDemoResult {
  ok: boolean;
  account: TickwireAccountSnapshot | null;
  positions: TickwirePosition[];
  pendingOrderCount: number;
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

export function getTickwireExecutionConfigStatus(env: Env): TickwireExecutionConfigStatus {
  const cfg = readExecutionConfig(env);
  return {
    readOnlyKeyConfigured: /^tw_ro_[A-Za-z0-9_-]+$/.test(cfg.readKey),
    tradingKeyConfigured: /^tw_live_[A-Za-z0-9_-]+$/.test(cfg.tradingKey),
    webhookSecretConfigured: Boolean(cfg.webhookSecret),
    accountBindingConfigured: Boolean(
      cfg.accountId && cfg.expectedLogin && cfg.expectedServer && cfg.symbols.length > 0,
    ),
    demoOnly: true,
    symbols: cfg.symbols,
    autonomousExecutionReady: false,
    blockers: [
      "The persistent Tickwire strategy worker is not connected or accepted yet.",
      "Account-level executor ownership must be confirmed before replacing Windows execution.",
      "Broker-demo entry, stop readback, close, restart, and unknown-outcome acceptance remain unverified.",
    ],
  };
}

function accountBaseUrl(accountId: string): string {
  return `https://api.tickwire.io/users/current/accounts/${encodeURIComponent(accountId)}`;
}

export function hashTradeIntent(payload: Record<string, unknown>): string {
  return createHash("sha256").update(JSON.stringify(payload), "utf8").digest("hex");
}

function isPinnedExnessDemo(
  info: Record<string, unknown> | null,
  expectedLogin: string,
  expectedServer: string,
): boolean {
  return (
    !!info &&
    typeof info === "object" &&
    info.platform === "mt5" &&
    info.type === "ACCOUNT_TRADE_MODE_DEMO" &&
    String(info.login) === expectedLogin &&
    info.server === expectedServer &&
    typeof info.broker === "string" &&
    info.broker.toLowerCase().includes("exness")
  );
}

async function fetchJsonStrict(
  url: string,
  init: RequestInit,
  fetcher: typeof fetch,
): Promise<{ ok: true; status: number; body: unknown; networkError: false } | { ok: false; status: number; networkError: boolean; body: unknown }> {
  try {
    const response = await fetcher(url, {
      ...init,
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      return { ok: false, status: response.status, networkError: false, body: await response.json().catch(() => null) };
    }
    const body = await response.json().catch(() => null);
    return { ok: true, status: response.status, body, networkError: false };
  } catch {
    return { ok: false, status: 0, networkError: true, body: null };
  }
}

/**
 * Verifies the pinned Exness MT5 DEMO account before any read or write action.
 * Never permits real-money accounts.
 */
export async function verifyPinnedDemoAccount(
  env: Env,
  keyMode: "read" | "trade",
  fetcher: typeof fetch = fetch,
): Promise<{ ok: true; account: TickwireAccountSnapshot; apiKey: string; baseUrl: string } | { ok: false; errorCode: string; message: string }> {
  const cfg = readExecutionConfig(env);
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(cfg.accountId) ||
      !/^[0-9]{1,20}$/.test(cfg.expectedLogin) ||
      !cfg.expectedServer || cfg.expectedServer.length > 128 || /[\u0000-\u001f]/.test(cfg.expectedServer)) {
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
  if ((keyMode === "trade" && !/^tw_live_[A-Za-z0-9_-]+$/.test(apiKey)) ||
      (keyMode === "read" && !/^tw_ro_[A-Za-z0-9_-]+$/.test(apiKey))) {
    return {
      ok: false,
      errorCode: "READ_ONLY_KEY_CANNOT_TRADE",
      message: "Read-only keys (tw_ro_) cannot submit or close orders. Add a demo trading key in TICKWIRE_TRADING_API_KEY.",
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
    return {
      ok: false,
      errorCode: res.networkError ? "TICKWIRE_UNREACHABLE" : "ACCOUNT_INFO_REJECTED",
      message: "Tickwire did not confirm the configured demo account.",
    };
  }

  const info = res.body as Record<string, unknown>;
  if (!isPinnedExnessDemo(info, cfg.expectedLogin, cfg.expectedServer)) {
    return {
      ok: false,
      errorCode: "DEMO_IDENTITY_MISMATCH",
      message: "Blocked: only the pinned Exness MT5 DEMO account is authorized. Real accounts are forbidden.",
    };
  }
  const fields = ["balance", "equity", "margin", "freeMargin"] as const;
  if (!fields.every(field => typeof info[field] === "number" && Number.isFinite(info[field])) ||
      typeof info.currency !== "string" || !/^[A-Z]{3,6}$/.test(info.currency)) {
    return { ok: false, errorCode: "INVALID_ACCOUNT_METRICS", message: "Tickwire account financial data is incomplete. No action is authorized." };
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
      currency: typeof info.currency === "string" ? info.currency : "USD",
      balance: Number(info.balance) || 0,
      equity: Number(info.equity) || 0,
      margin: Number(info.margin) || 0,
      freeMargin: Number(info.freeMargin) || 0,
    },
  };
}

/**
 * Reconciles account balance/equity, open positions, and pending orders from Tickwire.
 * Uses read-only key when available so reconciliation works even without a trading key.
 */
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
      message: "Could not confirm both open positions and pending orders from Tickwire. Existing uncertainty stays locked.",
    };
  }

  if (posRes.body.some((item: unknown) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return true;
    const p = item as Record<string, unknown>;
    return typeof p.id !== "string" || !p.id || typeof p.symbol !== "string" || !p.symbol ||
      !["POSITION_TYPE_BUY", "POSITION_TYPE_SELL"].includes(String(p.type)) ||
      !["volume", "openPrice", "currentPrice", "profit"].every(k => typeof p[k] === "number" && Number.isFinite(p[k])) ||
      Number(p.volume) <= 0 || Number(p.openPrice) <= 0 || Number(p.currentPrice) <= 0;
  })) return { ok: false, account: verified.account, positions: [], pendingOrderCount: 0, errorCode: "INVALID_EXPOSURE", message: "Tickwire returned incomplete position data. No execution is authorized." };
  const positions: TickwirePosition[] = posRes.body
    .filter((item): item is Record<string, unknown> => !!item && typeof item === "object")
    .map((item) => ({
      id: String(item.id ?? ""),
      symbol: String(item.symbol ?? ""),
      type: String(item.type ?? ""),
      volume: Number(item.volume) || 0,
      openPrice: Number(item.openPrice) || 0,
      currentPrice: Number(item.currentPrice) || 0,
      stopLoss: typeof item.stopLoss === "number" ? item.stopLoss : null,
      takeProfit: typeof item.takeProfit === "number" ? item.takeProfit : null,
      profit: Number(item.profit) || 0,
    }));

  const pendingOrderCount = ordRes.body.length;

  return {
    ok: true,
    account: verified.account,
    positions,
    pendingOrderCount,
    message: `Reconciled Exness demo account: ${positions.length} open position(s), ${pendingOrderCount} pending order(s).`,
  };
}

/**
 * Submits one idempotent, fail-closed DEMO order via Tickwire.
 * - Enforces evaluatePreTradeHook BEFORE any network call.
 * - Verifies pinned Exness MT5 DEMO identity before sending.
 * - Sends `Idempotency-Key` header on POST /trade.
 * - Marks timeouts, 5xx, or "unknown" provider responses as UNKNOWN (requiring reconciliation before any retry).
 */
export async function submitDemoOrder(
  env: Env,
  req: DemoOrderRequest,
  fetcher: typeof fetch = fetch,
): Promise<DemoOrderOutcome> {
  const payload = {
    actionType: req.side === "BUY" ? "ORDER_TYPE_BUY" : "ORDER_TYPE_SELL",
    symbol: req.symbol,
    volume: req.volume,
    stopLoss: req.stopLoss,
    ...(req.takeProfit ? { takeProfit: req.takeProfit } : {}),
    comment: (req.comment || "COYN BOOSTER DEMO").slice(0, 31),
  };
  const requestHash = hashTradeIntent(payload);
  // This increment has no accepted always-on strategy worker or account lease.
  // Adding a trading key must NEVER turn an incomplete prototype into an executor.
  // Remove this gate only with a reviewed single-owner dispatcher and broker evidence.
  if (!getTickwireExecutionConfigStatus(env).autonomousExecutionReady) {
    return {
      ok: false, status: "REJECTED", idempotencyKey: req.idempotencyKey, requestHash,
      errorCode: "EXECUTOR_NOT_ACCEPTED",
      message: "Persistent demo execution has not passed readiness and broker acceptance. No order sent.",
      unknownReconcileRequired: false,
    };
  }

  // 1. Fail-closed Pre-Trade Hook BEFORE any network call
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

  // 2. Verify pinned Exness MT5 DEMO account with separate trading key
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

  // 3. Submit idempotent order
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
    // Network errors or 5xx mean the broker outcome is UNKNOWN — never resend with a new key!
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
    body.orderId !== undefined
      ? String(body.orderId)
      : body.positionId !== undefined
        ? String(body.positionId)
        : undefined;

  return {
    ok: disposition === "ACKNOWLEDGED",
    status: disposition,
    idempotencyKey: req.idempotencyKey,
    requestHash,
    brokerOrderId,
    message: disposition === "REJECTED" ? "Broker rejected the request. No fill confirmed." : "Provider acknowledged the request. Broker fill and stop protection still require independent readback.",
    unknownReconcileRequired: false,
  };
}

/**
 * Applies Two-Stage Trailing Protection to an open demo position via Tickwire POSITION_MODIFY.
 * Only sends a network request when the stop loss strictly tightens.
 */
export async function modifyDemoPositionStopLoss(
  env: Env,
  positionId: string,
  idempotencyKey: string,
  trailInput: TwoStageTrailInput,
  takeProfit?: number | null,
  fetcher: typeof fetch = fetch,
): Promise<{ ok: boolean; modified: boolean; nextStopLoss: number; stage: string; message: string }> {
  if (!getTickwireExecutionConfigStatus(env).autonomousExecutionReady) {
    return { ok: false, modified: false, nextStopLoss: trailInput.currentStopLoss,
      stage: "INITIAL", message: "Persistent demo executor and stop-readback path have not passed acceptance. No modification sent." };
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

/**
 * Emergency Flatten All / Per-Account Kill Switch:
 * Closes every open position on the pinned Exness MT5 DEMO account with deterministic Idempotency-Keys.
 */
export async function flattenAllDemoPositions(
  env: Env,
  killSwitchEpoch: string,
  fetcher: typeof fetch = fetch,
): Promise<FlattenDemoResult> {
  if (!getTickwireExecutionConfigStatus(env).autonomousExecutionReady) {
    return { ok: false, closedCount: 0, failedCount: 0, unknownCount: 1,
      message: "Remote flatten is not implemented as an accepted account-owned execution path. No broker close was sent. Manage existing positions in MT5." };
  }
  const verified = await verifyPinnedDemoAccount(env, "trade", fetcher);
  if (!verified.ok) {
    return {
      ok: false,
      closedCount: 0,
      failedCount: 0,
      unknownCount: 0,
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
      message: "Kill switch engaged locally, but Tickwire open positions could not be fetched. Reconcile immediately.",
    };
  }

  let closedCount = 0;
  let failedCount = 0;
  let unknownCount = 0;

  for (const raw of posRes.body) {
    if (!raw || typeof raw !== "object" || !("id" in raw)) continue;
    const positionId = String((raw as Record<string, unknown>).id);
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
    if (disposition === "ACKNOWLEDGED" || disposition === "PARTIAL" || disposition === "UNKNOWN") {
      // A close acknowledgement is not independent proof the position is gone.
      unknownCount += 1;
    } else {
      failedCount += 1;
    }
  }

  return {
    ok: failedCount === 0 && unknownCount === 0,
    closedCount,
    failedCount,
    unknownCount,
    message:
      closedCount === 0 && failedCount === 0 && unknownCount === 0
        ? "Kill switch engaged. No open demo positions were present."
        : `Kill switch engaged: ${closedCount} closed, ${failedCount} failed, ${unknownCount} unknown.`,
  };
}
