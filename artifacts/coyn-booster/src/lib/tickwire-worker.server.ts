import { randomUUID } from "node:crypto";
import type pg from "pg";
import { tickwireSelected } from "./fxapis-readiness.server";
import {
  attachSlTpToPosition,
  cancelPendingDemoOrder,
  closeDemoSymbolBasket,
  closeSingleDemoPosition,
  calculateUsdLockStop,
  fetchClosedSessionResult,
  fetchDemoCandles,
  fetchHtfCandles,
  fetchDemoCurrentPrice,
  fetchDemoSymbolSpec,
  flattenAllDemoPositions,
  getTickwireExecutionConfigStatus,
  hashTradeIntent,
  modifyDemoPositionStopLoss,
  modifyDemoPositionStopLossTo,
  reconcileDemoAccount,
  submitDemoOrder,
  type TickwireCandle,
  type ReconcileDemoResult,
} from "./tickwire-execution.server";
import {
  acquireOrRenewTickwireLease,
  finalizeTickwireIntent,
  getTickwireSession,
  recordTargetCertificate,
  recordTickwireEvent,
  releaseTickwireLease,
  reserveTickwireIntent,
  tickwireAccountRef,
  TICKWIRE_LEDGER_DDL,
  updateTickwireSession,
  type TickwireSessionRow,
} from "./tickwire-ledger.server";
import {
  evaluateProfitVault,
  type ProfitVaultState,
} from "./scalper-engine/profit-vault";
import { RISK_MODE_POLICIES, type PreTradeRegimeState } from "./scalper-engine/pre-trade-hook";
import { buildTopDownContext, type ContextTimeframe, type TopDownContext } from "./market-indicators";
import { runAiBrainDecision, type AiBrainCoordinatorResult } from "./ai-brain.server";
import { loadAiBrainState, recordAiBrainUsage } from "./ai-brain-store.server";
import { isRobotPositionComment } from "./bot-workspace";
import { computeSpreadSessionGate } from "./entry-gates";
import {
  DEFAULT_TRADE_POLICY,
  effectiveOrderLimit,
  effectiveRiskLimitAmount,
  entrySpreadLimitPoints,
  getTradePolicy,
  type TradePolicy,
} from "./execution-mode.server";
import { resolveTickwireEnv, tickwireAccountBindingConflict } from "./tickwire-accounts.server";
import { getTickwireStream, type StreamTimeframe } from "./tickwire-stream.server";
import { brokerLotProblem, computeAutoLot, estimateStopRiskAmount } from "./normalize-broker-lot";

export interface WorkerCycleResult {
  status:
    | "IDLE"
    | "LEASE_HELD"
    | "RECONCILE_FAILED"
    | "VAULT_FLATTENED"
    | "REGIME_PAUSED"
    | "NO_SIGNAL"
    | "ORDER_SUBMITTED"
    | "ORDER_BLOCKED";
  summary: string;
}

const PROCESS_WORKER_ID = `cb-render-${process.pid}-${randomUUID().slice(0, 8)}`;

let loopTimer: ReturnType<typeof setInterval> | null = null;
let cycleInFlight = false;
let cycleRunning = false;
let shutdownHooked = false;
const verifiedLossTickValueCache = new Map<string, { value: number; atMs: number }>();
const VERIFIED_TICK_VALUE_TTL_MS = 5 * 60_000;

function readCachedLossTickValue(accountRef: string, symbol: string, nowMs: number): number | null {
  const entry = verifiedLossTickValueCache.get(`${accountRef}:${symbol}`);
  if (!entry) return null;
  if (nowMs - entry.atMs > VERIFIED_TICK_VALUE_TTL_MS || nowMs < entry.atMs - 5_000) return null;
  return entry.value;
}

function rememberLossTickValue(accountRef: string, symbol: string, value: number | undefined, nowMs: number): void {
  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    verifiedLossTickValueCache.set(`${accountRef}:${symbol}`, { value, atMs: nowMs });
  }
}

/**
 * Lot-scaled quick scalp profit capture target in USD for Fast Market Mode (hft_tick).
 * Scales proportionally with lot size so small lots bank fast ($0.80 at 0.01) and larger lots
 * capture scaled dollar profits ($4.00 at 0.10, $40.00 at 1.00) without waiting forever for a distant TP.
 */
export function quickScalpProfitTargetUsd(volume: number): number {
  const safeVol = Number.isFinite(volume) && volume > 0 ? volume : 0.01;
  return Math.max(0.8, Number((safeVol * 40).toFixed(2)));
}

export function getProcessWorkerId(): string {
  return PROCESS_WORKER_ID;
}

function computeAtr(candles: TickwireCandle[], period = 14): number {
  if (candles.length < 2) return 0;
  const start = Math.max(1, candles.length - period);
  let sum = 0;
  let count = 0;
  for (let i = start; i < candles.length; i++) {
    const c = candles[i];
    const prevClose = candles[i - 1].close;
    const tr = Math.max(c.high - c.low, Math.abs(c.high - prevClose), Math.abs(c.low - prevClose));
    sum += tr;
    count += 1;
  }
  return count > 0 ? sum / count : 0;
}

function computeTrendStrengthAdxProxy(candles: TickwireCandle[], period = 14): number {
  if (candles.length < period + 1) return 15;
  const slice = candles.slice(-period);
  const netMove = Math.abs(slice[slice.length - 1].close - slice[0].open);
  const totalPath = slice.reduce((acc, c) => acc + Math.max(c.high - c.low, 1e-9), 0);
  if (totalPath <= 0) return 10;
  // Scaled 0..60 efficiency proxy for deterministic regime routing
  return Math.min(60, Math.max(5, (netMove / totalPath) * 80));
}

function roundToDigits(value: number, digits: number): number {
  const factor = Math.pow(10, digits);
  return Math.round(value * factor) / factor;
}

function computeEma(values: number[], period: number): number {
  if (values.length === 0) return 0;
  const k = 2 / (period + 1);
  let ema = values[0];
  for (let i = 1; i < values.length; i++) {
    ema = values[i] * k + ema * (1 - k);
  }
  return ema;
}

/** Smallest stop-loss distance the robot will place: wide enough for spread, M1 noise and broker stop rules. */
export function minimumStopDistance(spreadPrice: number, atr: number, spec: { point: number; stopsLevel: number }): number {
  return Math.max(spreadPrice * 5, atr * 2.0, spec.point * Math.max(spec.stopsLevel + 250, 550));
}

/**
 * Risk budget for ONE order: the remaining basket budget shared across the planned orders, never more
 * than the risk mode's per-trade cap. The pre-trade check enforces the same cap, so a lot sized here is
 * never rejected there for being too big.
 */
export function perOrderRiskBudget(remainingBasketBudget: number, tickets: number, equity: number, maxRiskPerTradePct: number): number {
  const perTradeCap = Math.max(1, equity) * maxRiskPerTradePct;
  const shared = remainingBasketBudget / Math.max(1, Math.floor(tickets));
  return Math.max(0, Math.min(shared, perTradeCap));
}

export interface SignalDecision {
  side: "BUY" | "SELL";
  setupType: "AI_BRAIN";
  score: number;
  reason: string;
}

export function buildMarketEntryOrder(
  symbol: string,
  side: "BUY" | "SELL",
  volume: number,
  stopLoss: number,
  takeProfit: number,
) {
  return {
    actionType: side === "BUY" ? "ORDER_TYPE_BUY" as const : "ORDER_TYPE_SELL" as const,
    orderType: "MARKET" as const,
    symbol,
    volume,
    stopLoss,
    takeProfit,
    comment: "COYN BOOSTER 1.0",
  };
}

/** Daily loss pause limit in USD derived from session or percent policy. */
export function dailyLossLimitAmount(
  session: { dailyLossLimitUsd?: number },
  switches: { dailyLossLimitPercent: number },
  dayStartBalance: number,
): number {
  const usd = Number(session.dailyLossLimitUsd);
  if (Number.isFinite(usd) && usd > 0) return usd;
  if (!Number.isFinite(dayStartBalance) || dayStartBalance <= 0) return 0;
  const pct = Math.min(20, Math.max(0.5, Number(switches.dailyLossLimitPercent) || 3));
  return Number((dayStartBalance * pct / 100).toFixed(2));
}

/**
 * Executes ONE single-owner cycle of the Tickwire demo AI execution worker.
 * Safe to invoke from the 15s Render interval or directly from unit tests with mock fetch/DB.
 */
export async function runTickwireWorkerCycle(
  ...args: Parameters<typeof runSingleTickwireCycle>
): Promise<WorkerCycleResult> {
  if (!tickwireSelected(args[1] ?? process.env) || !tickwireSelected(process.env)) {
    return { status: "IDLE", summary: "Tickwire worker disabled by the selected provider." };
  }
  // The timer and the Start button share one worker id, so the DB lease alone cannot separate them.
  if (cycleRunning) return { status: "LEASE_HELD", summary: "A cycle is already running." };
  cycleRunning = true;
  try {
    return await runSingleTickwireCycle(...args);
  } finally {
    cycleRunning = false;
  }
}

async function runSingleTickwireCycle(
  pool: pg.Pool,
  env: Record<string, string | undefined> = process.env,
  workerId = PROCESS_WORKER_ID,
  fetcher: typeof fetch = fetch,
  nowMs = Date.now(),
): Promise<WorkerCycleResult> {
  const latestEnv = await resolveTickwireEnv(pool, process.env).catch(() => null);
  if (!latestEnv) {
    await releaseTickwireLease(pool, workerId, env).catch(() => {});
    return { status: "IDLE", summary: "Worker stopped: selected account binding could not be read." };
  }
  if (
    tickwireAccountBindingConflict(process.env, latestEnv) ||
    latestEnv.TICKWIRE_ACCOUNT_ID !== env.TICKWIRE_ACCOUNT_ID ||
    latestEnv.CB_TICKWIRE_EXPECTED_LOGIN !== env.CB_TICKWIRE_EXPECTED_LOGIN ||
    latestEnv.CB_TICKWIRE_EXPECTED_SERVER !== env.CB_TICKWIRE_EXPECTED_SERVER
  ) {
    await releaseTickwireLease(pool, workerId, env).catch(() => {});
    return { status: "IDLE", summary: "Worker stopped: account binding changed. Synchronize the account before restarting." };
  }
  const session = await getTickwireSession(pool, "worker", env);
  const cfg = getTickwireExecutionConfigStatus(env, session);

  const bindingConflict = tickwireAccountBindingConflict(process.env, env);
  if (bindingConflict) {
    await releaseTickwireLease(pool, workerId, env).catch(() => {});
    return {
      status: "IDLE",
      summary: "Worker stopped: server-configured and resolved Tickwire accounts do not match. Synchronize the account binding before restarting.",
    };
  }

  if (!session.running || !cfg.autonomousExecutionReady) {
    await releaseTickwireLease(pool, workerId, env).catch(() => {});
    return { status: "IDLE", summary: "Worker idle (session not armed or prerequisites unmet)." };
  }

  const leaseOwned = await acquireOrRenewTickwireLease(pool, workerId, 120_000, undefined, env);
  if (!leaseOwned) {
    return { status: "LEASE_HELD", summary: "Another Render worker instance currently holds the single-owner lease." };
  }

  // 1. Reconcile pinned MT5 DEMO account, positions, and pending orders
  const reconciled = await reconcileDemoAccount(env, fetcher);
  if (!reconciled.ok || !reconciled.account) {
    const summary = `Reconciliation failed (${reconciled.errorCode ?? "ERR"}): ${reconciled.message}`;
    await acquireOrRenewTickwireLease(pool, workerId, 120_000, summary, env).catch(() => {});
    return { status: "RECONCILE_FAILED", summary };
  }

  const acct = reconciled.account;
  // Read shared owner policy every cycle so a saved Admin change reaches running sessions.
  // If the policy table is temporarily unavailable, use strict defaults (gates ON, one order).
  let tradePolicy = DEFAULT_TRADE_POLICY;
  try {
    tradePolicy = await getTradePolicy(pool);
  } catch {
    // Fail closed: without the Admin switches, manage open trades but open nothing new.
    tradePolicy = { ...DEFAULT_TRADE_POLICY, switches: { ...DEFAULT_TRADE_POLICY.switches, newEntries: false } };
  }
  const switches = tradePolicy.switches;
  let entryPolicyBlockReason = "";
  if (acct.currency.trim().toUpperCase() !== "USD") {
    entryPolicyBlockReason = `The shared USD break-even policy requires a USD account; this account reports ${acct.currency}.`;
  }
  const restrictionsEnabled = switches.lotSizeLimit === true || session.restrictRiskCaps === true;
  const configuredOrderLimit = effectiveOrderLimit(tradePolicy);
  const activeRiskMode = configuredOrderLimit > 1 || !restrictionsEnabled ? "HIGH_RISK_BASKET" : session.riskMode;
  const globalOrderLimit = restrictionsEnabled
    ? Math.min(configuredOrderLimit, RISK_MODE_POLICIES[activeRiskMode].maxConcurrentPositions)
    : tradePolicy.orderLimitEnabled
      ? Math.max(1, Math.min(200, Math.round(tradePolicy.maxOrders)))
      : 200;
  const riskBaseEquity = session.startingBalance > 0 ? session.startingBalance : acct.equity;
  const configuredMaxRisk = effectiveRiskLimitAmount(tradePolicy, riskBaseEquity) ?? Number.POSITIVE_INFINITY;
  const hardBasketRisk = Math.max(1, acct.equity) * RISK_MODE_POLICIES[activeRiskMode].maxBasketLossPct;
  const activeBasketLossLimit = restrictionsEnabled
    ? Math.min(
        tradePolicy.riskLimitEnabled ? configuredMaxRisk : Number.POSITIVE_INFINITY,
        hardBasketRisk,
      )
    : Number.POSITIVE_INFINITY;
  const startingBalance = session.startingBalance > 0 ? session.startingBalance : acct.balance;
  const floatingPnl = acct.equity - acct.balance;
  const realizedPnl = acct.balance - startingBalance;
  const sessionNetPnl = acct.equity - startingBalance;

  // 1b. Session Profit Target. A certificate needs a complete close AND broker closed-trade history.
  if (session.profitTargetUsd > 0 && session.startingBalance > 0 && session.sessionStartedAt) {
    const balanceSuggests = acct.balance - startingBalance >= session.profitTargetUsd;
    const equitySuggests = switches.closeOnEquityTarget && sessionNetPnl >= session.profitTargetUsd;
    let due = equitySuggests;
    if (!due && balanceSuggests) {
      const closed = await fetchClosedSessionResult(env, session.sessionStartedAt, nowMs, fetcher);
      due = closed !== null && closed.netProfit >= session.profitTargetUsd;
    }
    if (due) {
      return closeForTarget(pool, env, workerId, session, reconciled, fetcher, nowMs);
    }
  }

  // 1b-2. Admin basket targets are symbol-scoped and only use verified USD account P&L.
  const configuredBasketTargets = Object.entries(tradePolicy.basketCloseTargets).filter(([, target]) => target > 0);
  if (configuredBasketTargets.length > 0 && acct.currency.trim().toUpperCase() !== "USD") {
    entryPolicyBlockReason ||= `Per-symbol basket targets are USD; cannot compare them against ${acct.currency} account P&L.`;
  }
  for (const [symbol, targetUsd] of configuredBasketTargets) {
    const symbolPositions = reconciled.positions.filter((position) => position.symbol === symbol);
    const symbolOpenProfit = symbolPositions.reduce((sum, position) => sum + position.profit, 0);
    if (acct.currency.trim().toUpperCase() !== "USD" || symbolPositions.length === 0 || symbolOpenProfit < targetUsd) continue;
    const close = await closeDemoSymbolBasket(env, symbol, `basket-${symbol}-${Math.floor(nowMs / 1000)}`, fetcher, true);
    const summary = `${symbol} basket reached USD ${targetUsd.toFixed(2)} (open P&L USD ${symbolOpenProfit.toFixed(2)}). ${close.message}`;
    await recordTickwireEvent(pool, null, "worker", close.ok ? "SYMBOL_BASKET_CLOSED" : "SYMBOL_BASKET_CLOSE_INCOMPLETE", summary, undefined, env);
    await updateTickwireSession(pool, "worker", () => ({
      ...(close.ok ? {} : {
        running: false,
        ...(close.unknownCount > 0 ? { unknownReconcileRequired: true } : {}),
      }),
      lastCycleAt: new Date(nowMs).toISOString(),
      lastSignalSummary: summary,
      lastReason: summary,
    }), env);
    return { status: "VAULT_FLATTENED", summary };
  }

  // 1b-2b. Per-symbol dollar loss limit. Closes only that symbol's trades; the broker stop on each order stays.
  const symbolLossLimit = Number(switches.symbolBasketLossUsd) || 0;
  if (symbolLossLimit > 0 && acct.currency.trim().toUpperCase() === "USD") {
    const symbols = [...new Set(reconciled.positions.map((position) => position.symbol))];
    for (const symbol of symbols) {
      const symbolPositions = reconciled.positions.filter((position) => position.symbol === symbol);
      const symbolOpenProfit = symbolPositions.reduce((sum, position) => sum + position.profit, 0);
      if (symbolOpenProfit > -symbolLossLimit) continue;
      const close = await closeDemoSymbolBasket(env, symbol, `symloss-${symbol}-${Math.floor(nowMs / 1000)}`, fetcher, true);
      const summary = `${symbol} loss limit reached: open loss USD ${Math.abs(symbolOpenProfit).toFixed(2)} (limit USD ${symbolLossLimit.toFixed(2)}). ${close.message} Other symbols were not touched.`;
      await recordTickwireEvent(pool, null, "worker", close.ok ? "SYMBOL_LOSS_LIMIT_CLOSED" : "SYMBOL_LOSS_LIMIT_CLOSE_INCOMPLETE", summary.slice(0, 400), undefined, env);
      await updateTickwireSession(pool, "worker", () => ({
        ...(close.ok ? {} : {
          running: false,
          ...(close.unknownCount > 0 ? { unknownReconcileRequired: true } : {}),
        }),
        lastCycleAt: new Date(nowMs).toISOString(),
        lastSignalSummary: summary,
        lastReason: summary,
      }), env);
      return { status: "VAULT_FLATTENED", summary };
    }
  } else if (symbolLossLimit > 0 && reconciled.positions.length > 0) {
    entryPolicyBlockReason ||= `The per-symbol loss limit is in USD; cannot compare it against ${acct.currency} account P&L.`;
  }

  // 1b-3. USD break-even lock. Missing conversion/spec data never loosens the old stop.
  const positionQuoteCache = new Map<string, Awaited<ReturnType<typeof fetchDemoCurrentPrice>>>();
  const positionSpecCache = new Map<string, Awaited<ReturnType<typeof fetchDemoSymbolSpec>>>();
  for (const pos of reconciled.positions) {
    if (acct.currency.trim().toUpperCase() !== "USD") break;
    if (pos.profit < tradePolicy.breakEvenTriggerUsd) continue;
    let priceResult = positionQuoteCache.get(pos.symbol);
    if (!priceResult) {
      priceResult = await fetchDemoCurrentPrice(env, pos.symbol, fetcher, nowMs);
      positionQuoteCache.set(pos.symbol, priceResult);
    }
    let specResult = positionSpecCache.get(pos.symbol);
    if (!specResult) {
      specResult = await fetchDemoSymbolSpec(env, pos.symbol, fetcher);
      positionSpecCache.set(pos.symbol, specResult);
    }
    const side = pos.type === "POSITION_TYPE_BUY" ? "BUY" : "SELL";
    if (!priceResult.ok || !specResult.ok) {
      const reason = !priceResult.ok ? priceResult.message : !specResult.ok ? specResult.message : "Broker conversion data is unavailable.";
      entryPolicyBlockReason ||= `${pos.symbol} #${pos.id}: USD break-even is waiting for verified broker data (${reason}).`;
      await recordTickwireEvent(pool, null, "worker", "USD_BREAK_EVEN_UNAVAILABLE", entryPolicyBlockReason.slice(0, 400), undefined, env);
      continue;
    }
    const calculation = calculateUsdLockStop({
      side,
      accountCurrency: acct.currency,
      openPrice: pos.openPrice,
      currentStopLoss: pos.stopLoss,
      bid: priceResult.price.bid,
      ask: priceResult.price.ask,
      volume: pos.volume,
      profitUsd: pos.profit,
      triggerUsd: tradePolicy.breakEvenTriggerUsd,
      lockUsd: tradePolicy.breakEvenLockUsd,
      tickSize: specResult.spec.tickSize,
      lossTickValue: priceResult.price.lossTickValue,
      digits: specResult.spec.digits,
      point: specResult.spec.point,
      stopsLevel: specResult.spec.stopsLevel,
      stopsLevelVerified: specResult.spec.stopsLevelVerified,
    });
    if (!calculation.ok) {
      entryPolicyBlockReason ||= `${pos.symbol} #${pos.id}: ${calculation.reason}`;
      await recordTickwireEvent(pool, null, "worker", "USD_BREAK_EVEN_UNAVAILABLE", entryPolicyBlockReason.slice(0, 400), undefined, env);
      continue;
    }
    if (!calculation.updateRequired) continue;
    const modified = await modifyDemoPositionStopLossTo(
      env,
      pos.id,
      `cb-usd-be-${pos.id}-${Math.floor(nowMs / 10000)}`,
      calculation.stopLoss,
      pos.takeProfit,
      fetcher,
      true,
    );
    if (modified.ok) {
      await recordTickwireEvent(
        pool, null, "worker", "USD_BREAK_EVEN_UPDATED",
        `${pos.symbol} #${pos.id}: USD ${pos.profit.toFixed(2)} reached the USD ${tradePolicy.breakEvenTriggerUsd.toFixed(2)} trigger. ${calculation.reason} ${modified.message}`,
        undefined, env,
      );
    } else {
      const summary = `${pos.symbol} #${pos.id}: ${modified.message}`;
      await recordTickwireEvent(pool, null, "worker", `USD_BREAK_EVEN_${modified.status}`, summary, undefined, env);
      if (modified.status === "UNKNOWN" || modified.status === "PARTIAL") {
        await updateTickwireSession(pool, "worker", () => ({
          running: false,
          unknownReconcileRequired: true,
          lastCycleAt: new Date(nowMs).toISOString(),
          lastSignalSummary: summary,
          lastReason: summary,
        }), env);
        return { status: "ORDER_BLOCKED", summary };
      }
      entryPolicyBlockReason ||= summary;
    }
  }

  // 1c. Auto-Guard Margin Protection: only active when Admin local restrictions are ON.
  // When restrictions are OFF, never auto-close losing trades early; let the broker SL handle losses.
  const marginLevelPct = acct.margin > 0 ? (acct.equity / acct.margin) * 100 : Infinity;
  const floatingDrawdownPct = acct.balance > 0 ? Math.max(0, (acct.balance - acct.equity) / acct.balance) : 0;
  if (
    restrictionsEnabled &&
    switches.marginGuard &&
    reconciled.positions.length > 0 &&
    acct.margin > 0 &&
    (acct.freeMargin < acct.equity * 0.08 || marginLevelPct < 55) &&
    floatingDrawdownPct >= 0.25
  ) {
    const worstPos = [...reconciled.positions].sort((a, b) => a.profit - b.profit)[0];
    if (worstPos && worstPos.profit < 0) {
      const closed = await closeSingleDemoPosition(
        env,
        worstPos.id,
        `autoguard-${worstPos.id}-${Math.floor(nowMs / 10000)}`,
        fetcher,
      );
      const agMsg = `Auto-Guard protected margin (${marginLevelPct.toFixed(0)}% level): closed #${worstPos.id} (${worstPos.symbol}, ${worstPos.profit.toFixed(2)}). ${closed.message}`;
      await recordTickwireEvent(pool, null, "worker", "AUTO_GUARD_PROTECT", agMsg, undefined, env);
      await updateTickwireSession(
        pool,
        "worker",
        () => ({ lastCycleAt: new Date(nowMs).toISOString(), lastSignalSummary: agMsg }),
        env,
      );
      await acquireOrRenewTickwireLease(pool, workerId, 120_000, agMsg, env).catch(() => {});
      return { status: "NO_SIGNAL", summary: agMsg };
    }
  }

  // 1d. Auto-Expire stale pending BUY STOP / SELL STOP orders (> 60s) & cancel any pending order opposing an open position
  for (const pending of reconciled.pendingOrders || []) {
    const isBuyPending = pending.type.includes("BUY");
    const isSellPending = pending.type.includes("SELL");
    const ageMs = pending.timeMs > 0 ? nowMs - pending.timeMs : 0;
    const opposesOpen = reconciled.positions.some(
      (pos) =>
        pos.symbol === pending.symbol &&
        ((pos.type === "POSITION_TYPE_BUY" && isSellPending) ||
          (pos.type === "POSITION_TYPE_SELL" && isBuyPending)),
    );
    if ((switches.oneDirection && opposesOpen) || !switches.newEntries || ageMs >= 60_000) {
      await cancelPendingDemoOrder(
        env,
        pending.id,
        `cb-cancel-${pending.id}-${Math.floor(nowMs / 10000)}`,
        fetcher,
      ).catch(() => {});
    }
  }

  // 1e. Per-basket loss cap and cooldown. Realized losses do not lock entries for the rest of the UTC day.
  const utcDayNow = new Date(nowMs).toISOString().slice(0, 10);
  const currentDayLossUsd = session.dailyLossUtcDay === utcDayNow ? Number(session.dailyRealizedLossUsd || 0) : 0;
  const basketLossNowUsd = reconciled.positions.reduce((acc, p) => acc + (p.profit < 0 ? Math.abs(p.profit) : 0), 0);

  if (reconciled.positions.length > 0 && basketLossNowUsd >= activeBasketLossLimit) {
    const flatten = await flattenAllDemoPositions(env, `capclose-${Math.floor(nowMs / 1000)}`, fetcher, true);
    const nextDayLoss = Number((currentDayLossUsd + basketLossNowUsd).toFixed(2));
    const cooldownMins = Math.max(1, Math.min(120, Number(session.cooldownMinutes || 5)));
    const cooldownUntilIso = switches.cooldown ? new Date(nowMs + cooldownMins * 60_000).toISOString() : null;
    const capLabel = tradePolicy.riskLimitEnabled && configuredMaxRisk <= hardBasketRisk
      ? "Admin risk budget"
      : "hard risk-mode basket limit";
    const capMsg = `${capLabel} reached (-${acct.currency} ${basketLossNowUsd.toFixed(2)} >= ${activeBasketLossLimit.toFixed(2)}). Closed losing basket (${flatten.message}). ${switches.cooldown ? `Cooling down for ${cooldownMins}m before resuming.` : "Cooldown is OFF."}`;
    await updateTickwireSession(
      pool,
      "worker",
      () => ({
        running: true,
        dailyRealizedLossUsd: nextDayLoss,
        dailyLossUtcDay: utcDayNow,
        dailyLockedUntilUtcDay: null,
        cooldownUntil: cooldownUntilIso,
        cooldownReason: capMsg,
        lastCycleAt: new Date(nowMs).toISOString(),
        lastSignalSummary: capMsg,
        lastReason: capMsg,
      }),
      env,
    );
    await recordTickwireEvent(pool, null, "worker", "BASKET_CAP_CLOSED", capMsg, undefined, env);
    await acquireOrRenewTickwireLease(pool, workerId, 120_000, capMsg, env).catch(() => {});
    return { status: "NO_SIGNAL", summary: capMsg };
  }

  // 1f. Daily loss pause. Measures today's loss from the day's opening balance.
  // When local restrictions are OFF, never auto-close open trades on floating drawdown — only check realized closed losses.
  const nextUtcDay = new Date(Date.UTC(
    new Date(nowMs).getUTCFullYear(), new Date(nowMs).getUTCMonth(), new Date(nowMs).getUTCDate() + 1,
  )).toISOString().slice(0, 10);
  const dayStartBalance = session.dayStartUtcDay === utcDayNow && Number(session.dayStartBalance) > 0
    ? Number(session.dayStartBalance)
    : acct.balance;
  if (session.dayStartUtcDay !== utcDayNow) {
    await updateTickwireSession(pool, "worker", () => ({
      dayStartUtcDay: utcDayNow,
      dayStartBalance,
      dailyLossPausedUntilUtcDay: null,
    }), env);
  }
  const dailyLossLimit = dailyLossLimitAmount(session, switches, dayStartBalance);
  const todayLoss = Math.max(0, Number((dayStartBalance - acct.equity).toFixed(2)));
  const closedTodayLoss = Math.max(0, Number((dayStartBalance - acct.balance).toFixed(2)));
  const dailyLossHit = restrictionsEnabled
    ? todayLoss >= dailyLossLimit
    : closedTodayLoss >= dailyLossLimit;
  const pausedUntil = session.dailyLossPausedUntilUtcDay ?? null;
  if (switches.dailyLossLock && pausedUntil && utcDayNow < pausedUntil) {
    entryPolicyBlockReason ||= `Daily loss limit reached earlier today. New trades resume at 00:00 UTC on ${pausedUntil}. Open-trade protection keeps running.`;
  } else if (switches.dailyLossLock && dailyLossLimit > 0 && dailyLossHit) {
    const flatten = reconciled.positions.length > 0
      ? await flattenAllDemoPositions(env, `dailyloss-${Math.floor(nowMs / 1000)}`, fetcher, true)
      : null;
    const closedText = flatten ? ` ${flatten.message}` : " No trades were open.";
    const summary = `Daily loss limit reached: down ${acct.currency} ${todayLoss.toFixed(2)} today (limit ${acct.currency} ${dailyLossLimit.toFixed(2)}).${closedText} New trades paused until 00:00 UTC on ${nextUtcDay}; the robot stays on and resumes by itself.`;
    await updateTickwireSession(pool, "worker", () => ({
      dailyLossPausedUntilUtcDay: nextUtcDay,
      ...(flatten && !flatten.ok ? {
        running: false,
        ...(flatten.unknownCount > 0 ? { unknownReconcileRequired: true } : {}),
      } : {}),
      lastCycleAt: new Date(nowMs).toISOString(),
      lastSignalSummary: summary,
      lastReason: summary,
    }), env);
    await recordTickwireEvent(
      pool, null, "worker", flatten && !flatten.ok ? "DAILY_LOSS_CLOSE_INCOMPLETE" : "DAILY_LOSS_PAUSE",
      summary.slice(0, 400), undefined, env,
    );
    await acquireOrRenewTickwireLease(pool, workerId, 120_000, summary, env).catch(() => {});
    return { status: "NO_SIGNAL", summary };
  }

  // Active post-loss cooldown check (resumes automatically once timer expires)
  const cooldownUntilMs = session.cooldownUntil ? Date.parse(session.cooldownUntil) : NaN;
  if (switches.cooldown && Number.isFinite(cooldownUntilMs) && nowMs < cooldownUntilMs) {
    const secsLeft = Math.max(1, Math.ceil((cooldownUntilMs - nowMs) / 1000));
    const mins = Math.floor(secsLeft / 60);
    const secs = secsLeft % 60;
    const summary = `Cooldown active (${mins}m ${String(secs).padStart(2, "0")}s left): ${session.cooldownReason || "Pausing after loss cap."}`;
    await updateTickwireSession(
      pool,
      "worker",
      () => ({ lastCycleAt: new Date(nowMs).toISOString(), lastSignalSummary: summary }),
      env,
    );
    await acquireOrRenewTickwireLease(pool, workerId, 120_000, summary, env).catch(() => {});
    return { status: "NO_SIGNAL", summary };
  }

  // Profit Vault: when local restrictions are OFF, never auto-close open trades at a loss; let broker SL handle losses.
  const vaultState: ProfitVaultState = {
    startingBalance,
    closedBalance: acct.balance,
    highWaterMarkBalance: Math.max(startingBalance, session.highWaterMark || startingBalance),
    protectedProfitFloor: session.protectedProfitFloor || 0,
    dailyLossFloor: Math.max(0, startingBalance * (1 - session.dailyMaxDrawdownPct)),
    dailyLockedUntilUtcDay: session.dailyLockedUntilUtcDay,
    vaultTriggeredReason: null,
  };
  const vaultEval = evaluateProfitVault(vaultState, acct.balance, floatingPnl, nowMs, {
    profitLockRatio: session.profitLockRatio,
    dailyMaxDrawdownPct: session.dailyMaxDrawdownPct,
  });

  // 2. Profit Vault & Daily Drawdown Kill-Switch enforcement (each has an Admin switch)
  const vaultSwitchedOff =
    (!restrictionsEnabled && (vaultEval.reason === "DAILY_DRAWDOWN_LIMIT" || vaultEval.reason === "DAILY_LOCK_ACTIVE" || floatingPnl <= 0)) ||
    (vaultEval.reason === "PROFIT_FLOOR_HIT" && !switches.profitLock) ||
    ((vaultEval.reason === "DAILY_DRAWDOWN_LIMIT" || vaultEval.reason === "DAILY_LOCK_ACTIVE") && !switches.dailyDrawdownStop);
  if (vaultSwitchedOff) {
    vaultEval.action = "CONTINUE";
    vaultEval.reason = "OK";
    vaultEval.state.dailyLockedUntilUtcDay = null;
  }
  if (vaultEval.action !== "CONTINUE") {
    const flatten = await flattenAllDemoPositions(env, `vault-${Math.floor(nowMs / 1000)}`, fetcher, true);
    const reason = `Profit Vault triggered (${vaultEval.reason}). ${flatten.message}`;
    await updateTickwireSession(
      pool,
      "worker",
      () => ({
        running: false,
        killSwitchActive: true,
        unknownReconcileRequired: !flatten.ok,
        startingBalance,
        highWaterMark: vaultEval.state.highWaterMarkBalance,
        protectedProfitFloor: vaultEval.state.protectedProfitFloor,
        dailyLockedUntilUtcDay: vaultEval.state.dailyLockedUntilUtcDay,
        lastCycleAt: new Date(nowMs).toISOString(),
        lastSignalSummary: reason,
        lastReason: reason,
      }),
      env,
    );
    await recordTickwireEvent(pool, null, "worker", "PROFIT_VAULT_TRIGGER", reason, undefined, env);
    await releaseTickwireLease(pool, workerId, env).catch(() => {});
    return { status: "VAULT_FLATTENED", summary: reason };
  }

  // 3. Read the owner-only execution preference; shared order limits are loaded above.
  let executionMode: "standard_scalping" | "hft_tick" = "standard_scalping";
  try {
    const modeRes = await pool.query("SELECT mode FROM public.cb_owner_execution_modes ORDER BY updated_at DESC LIMIT 1");
    if (modeRes.rows[0]?.mode === "hft_tick") executionMode = "hft_tick";
  } catch {
    // Default safely when tables are absent in unit tests
  }

  // 3b. Fast Market Mode (hft_tick) lot-scaled profit capture: close winning scalps quickly instead of waiting for distant TP.
  if (executionMode === "hft_tick" && acct.currency.trim().toUpperCase() === "USD" && reconciled.positions.length > 0) {
    const closedScalps: string[] = [];
    for (const pos of reconciled.positions) {
      const targetUsd = quickScalpProfitTargetUsd(pos.volume);
      if (pos.profit < targetUsd) continue;
      const closed = await closeSingleDemoPosition(
        env,
        pos.id,
        `cb-fastscalp-${pos.id}-${Math.floor(nowMs / 10000)}`,
        fetcher,
      );
      if (closed.ok) {
        const msg = `${pos.symbol} #${pos.id} (${pos.volume} lot) banked +USD ${pos.profit.toFixed(2)} (quick scalp target USD ${targetUsd.toFixed(2)}).`;
        closedScalps.push(msg);
        await recordTickwireEvent(pool, null, "worker", "FAST_SCALP_PROFIT_CLOSED", msg, undefined, env);
      }
    }
    if (closedScalps.length > 0) {
      const summary = `Fast scalp closed ${closedScalps.length} winner(s): ${closedScalps.join(" ")}`;
      await updateTickwireSession(
        pool,
        "worker",
        () => ({
          startingBalance,
          highWaterMark: vaultEval.state.highWaterMarkBalance,
          protectedProfitFloor: vaultEval.state.protectedProfitFloor,
          lastCycleAt: new Date(nowMs).toISOString(),
          lastSignalSummary: summary,
        }),
        env,
      );
      await acquireOrRenewTickwireLease(pool, workerId, 120_000, summary, env).catch(() => {});
      return { status: "NO_SIGNAL", summary };
    }
  }

  // Only scan ENABLED pairs from pairConfig (or pairLots/watchlist fallback)
  const enabledConfigKeys = session.pairConfig
    ? Object.entries(session.pairConfig)
        .filter(([, cfg]) => cfg && cfg.enabled !== false)
        .map(([k]) => k)
    : [];
  const pairLotKeys = enabledConfigKeys.length > 0 ? enabledConfigKeys : Object.keys(session.pairLots || {});
  const scanSymbols = Array.from(
    new Set(
      [...pairLotKeys, ...(enabledConfigKeys.length === 0 ? [session.symbol, ...(Array.isArray(session.watchlist) ? session.watchlist : [])] : [])]
        .filter((s): s is string => typeof s === "string" && /^[A-Za-z0-9._\-\s]{2,32}$/.test(s.trim()))
        .map((s) => s.trim()),
    ),
  );
  if (scanSymbols.length === 0) scanSymbols.push(session.symbol || "XAUUSD");

  type CandidateScan = {
    symbol: string;
    candles: TickwireCandle[];
    m5Candles: TickwireCandle[];
    m15Candles: TickwireCandle[];
    spec: { minVolume: number; maxVolume: number; volumeStep: number; digits: number; point: number; stopsLevel: number; stopsLevelVerified: boolean; tickSize?: number };
    atr: number;
    adx: number;
    spreadPrice: number;
    spreadPoints: number;
    priceOk: boolean;
    bid: number;
    ask: number;
    quoteTimeMs: number;
    quoteSource: "STREAM" | "REST";
    lossTickValue: number | null;
    regime: PreTradeRegimeState;
    signal: SignalDecision | null;
    aiDecision: AiBrainCoordinatorResult | null;
    zoneInvalidationPrice: number | null;
    entryPolicyReady: boolean;
    entryPolicyBlock: string | null;
    trendBlock: string | null;
    topDown: TopDownContext | null;
  };

  const aiBrainState = await loadAiBrainState(pool).catch(() => null);

  // Scan all enabled pairs in PARALLEL for fast multi-pair reaction
  const scanResults = await Promise.all(
    scanSymbols.map(async (sym): Promise<CandidateScan | null> => {
      const [candleRes, m5Res, m15Res, specRes, priceRes, valuationPriceRes] = await Promise.all([
        streamedCandles(env, sym, "1m", 50, fetcher),
        streamedCandles(env, sym, "5m", 50, fetcher),
        streamedCandles(env, sym, "15m", 40, fetcher),
        fetchDemoSymbolSpec(env, sym, fetcher),
        streamedPrice(env, sym, fetcher, nowMs),
        fetchDemoCurrentPrice(env, sym, fetcher, nowMs),
      ]);
      if (!candleRes.ok || !specRes.ok || candleRes.candles.length < 18) return null;
      // Full top-down: W1/D1/H4/H1/M30 (cached, fail-soft) + live M15/M5/M1
      const htfCandles = await getHtfCandlesCached(env, sym, fetcher, nowMs);
      const topDown = buildTopDownContext({
        ...htfCandles,
        "15m": m15Res.ok ? m15Res.candles : undefined,
        "5m": m5Res.ok ? m5Res.candles : undefined,
        "1m": candleRes.candles,
      });

    const candles = candleRes.candles;
    const spec = specRes.spec;
    const atr = Math.max(computeAtr(candles, 14), spec.point * 20);
    const baselineAtr = Math.max(computeAtr(candles.slice(0, -5), 14) || atr, spec.point * 10);
    const adx = computeTrendStrengthAdxProxy(candles, 14);
    const spreadPrice = priceRes.ok ? priceRes.price.spreadPrice : spec.point * 60;
    const spreadPoints = Math.round(spreadPrice / spec.point);
    const accountRefKey = tickwireAccountRef(env);
    if (valuationPriceRes.ok) {
      rememberLossTickValue(accountRefKey, sym, valuationPriceRes.price.lossTickValue, nowMs);
    }
    const freshLossTickValue =
      valuationPriceRes.ok &&
      typeof valuationPriceRes.price.lossTickValue === "number" &&
      Number.isFinite(valuationPriceRes.price.lossTickValue) &&
      valuationPriceRes.price.lossTickValue > 0
        ? valuationPriceRes.price.lossTickValue
        : priceRes.ok
          ? readCachedLossTickValue(accountRefKey, sym, nowMs)
          : null;
    const entryPolicyReady =
      acct.currency.trim().toUpperCase() === "USD" &&
      typeof spec.tickSize === "number" && spec.tickSize > 0 &&
      spec.stopsLevelVerified &&
      freshLossTickValue !== null;
    const entryPolicyBlock = entryPolicyReady
      ? null
      : acct.currency.trim().toUpperCase() !== "USD"
        ? `USD break-even is unsupported for ${acct.currency} account currency.`
        : "Verified broker tick value or tick size is unavailable for the USD break-even policy.";

    // 4. Auto-Protect Manual Orders (missing SL/TP) + Account-Currency Profit Trailing
    for (const pos of reconciled.positions) {
      if (pos.symbol !== sym) continue;
      const side = pos.type === "POSITION_TYPE_BUY" ? "BUY" : "SELL";

      // 4a. If a manual or open order has no SL or no TP, automatically attach protective SL & TP
      if (pos.stopLoss === null || pos.stopLoss <= 0 || pos.takeProfit === null || pos.takeProfit <= 0) {
        if (!switches.autoProtectManual) continue;
        const sameSideRef = reconciled.positions.find(
          (p) => p.symbol === sym && p.type === pos.type && p.id !== pos.id && p.stopLoss && p.stopLoss > 0,
        );
        const fallbackSlDist = Math.max(spreadPrice * 5, atr * 2.0, spec.point * Math.max(spec.stopsLevel + 250, 500));
        const nextSl =
          pos.stopLoss && pos.stopLoss > 0
            ? pos.stopLoss
            : sameSideRef?.stopLoss && ((side === "BUY" && sameSideRef.stopLoss < pos.currentPrice) || (side === "SELL" && sameSideRef.stopLoss > pos.currentPrice))
              ? roundToDigits(sameSideRef.stopLoss, spec.digits)
              : roundToDigits(side === "BUY" ? pos.openPrice - fallbackSlDist : pos.openPrice + fallbackSlDist, spec.digits);
        const nextTp =
          pos.takeProfit && pos.takeProfit > 0
            ? pos.takeProfit
            : sameSideRef?.takeProfit && sameSideRef.takeProfit > 0
              ? roundToDigits(sameSideRef.takeProfit, spec.digits)
              : roundToDigits(side === "BUY" ? pos.openPrice + fallbackSlDist * 2.5 : pos.openPrice - fallbackSlDist * 2.5, spec.digits);
        const attachRes = await attachSlTpToPosition(
          env,
          pos.id,
          nextSl,
          nextTp,
          `cb-protect-${pos.id}-${Math.floor(nowMs / 30000)}`,
          fetcher,
        );
        if (attachRes.ok) {
          await recordTickwireEvent(
            pool,
            null,
            "worker",
            "MANUAL_PROTECTED",
            `${sym} #${pos.id}: Protected order with SL ${nextSl} & TP ${nextTp}.`,
            undefined,
            env,
          );
        }
        continue;
      }

      // 4b. Progressive Profit-Securing Trailing Stop (strictly monotonic — SL ONLY moves deeper into profit!):
      // - Tier 1 (+$2 USD or +0.35R): move SL to breakeven + spread buffer (zero-loss lock)
      // - Tier 2 (+$5 USD or +0.65R): lock 50% of the open favorable move
      // - Tier 3 (+$15 USD or +1.2R): lock 70% of the open favorable move (so +$100 floating locks ~$70+)
      const favorableMove = side === "BUY" ? pos.currentPrice - pos.openPrice : pos.openPrice - pos.currentPrice;
      const minBrokerGap = Math.max(spreadPrice * 1.8, spec.point * Math.max(spec.stopsLevel + 20, 40));
      const initialRiskDist = Math.max(Math.abs(pos.openPrice - pos.stopLoss), atr * 1.5, minBrokerGap * 1.5);
      const currentR = favorableMove / Math.max(initialRiskDist, 1e-9);
      const hitTier3 = pos.profit >= 15 || currentR >= 1.2;
      const hitTier2 = pos.profit >= 5 || currentR >= 0.65;
      const hitTier1 = pos.profit >= 2 || currentR >= 0.35;
      if (switches.trailing && pos.profit > 0 && favorableMove > minBrokerGap && hitTier1) {
        let targetSl: number | null = null;
        let trailLabel = "";
        if (hitTier3) {
          const lockDist = Math.max(favorableMove * 0.7, favorableMove - Math.max(atr * 0.8, minBrokerGap));
          const lockedPrice = side === "BUY" ? pos.openPrice + lockDist : pos.openPrice - lockDist;
          targetSl = roundToDigits(
            side === "BUY"
              ? Math.min(pos.currentPrice - minBrokerGap, lockedPrice)
              : Math.max(pos.currentPrice + minBrokerGap, lockedPrice),
            spec.digits,
          );
          trailLabel = `Secured 70% profit (+${acct.currency} ${pos.profit.toFixed(2)}) · SL ${targetSl}`;
        } else if (hitTier2) {
          const lockDist = favorableMove * 0.5;
          const lockedPrice = side === "BUY" ? pos.openPrice + lockDist : pos.openPrice - lockDist;
          targetSl = roundToDigits(
            side === "BUY"
              ? Math.min(pos.currentPrice - minBrokerGap, lockedPrice)
              : Math.max(pos.currentPrice + minBrokerGap, lockedPrice),
            spec.digits,
          );
          trailLabel = `Secured 50% profit (+${acct.currency} ${pos.profit.toFixed(2)}) · SL ${targetSl}`;
        } else {
          const costBuffer = Math.max(spreadPrice * 1.1, spec.point * 15);
          targetSl = roundToDigits(
            side === "BUY" ? pos.openPrice + costBuffer : pos.openPrice - costBuffer,
            spec.digits,
          );
          trailLabel = `Breakeven + costs secured (+${acct.currency} ${pos.profit.toFixed(2)}) · SL ${targetSl}`;
        }

        const improves =
          targetSl !== null &&
          (side === "BUY" ? targetSl > pos.stopLoss + spec.point * 5 : targetSl < pos.stopLoss - spec.point * 5);
        if (improves && targetSl !== null) {
          const trailRes = await attachSlTpToPosition(
            env,
            pos.id,
            targetSl,
            pos.takeProfit,
            `cb-rtrail-${pos.id}-${Math.floor(nowMs / 10000)}`,
            fetcher,
          );
          if (trailRes.ok) {
            await recordTickwireEvent(pool, null, "worker", "TRAIL_SL_UPDATED", `${sym} #${pos.id}: ${trailLabel}`, undefined, env);
          }
        }
      }
    }

    // 5. Deterministic spread/session safety gate + OpenRouter AI Brain decision only.
    // Retired strategy modules and local signal heuristics are never called here.
    const spreadLimit = entrySpreadLimitPoints(tradePolicy, sym, minimumStopDistance(spreadPrice, atr, spec), spec.point);
    const regime = computeSpreadSessionGate({
      spreadPoints,
      spreadLimit,
      spreadFilterEnabled: tradePolicy.spreadFilterEnabled === true,
      nowMs,
      switches,
    });

    let signal: SignalDecision | null = null;
    let aiDecision: AiBrainCoordinatorResult | null = null;
    let trendBlock: string | null = null;
    const openOnSym = reconciled.positions.filter((p) => p.symbol === sym);
    const lockedSide: "BUY" | "SELL" | null =
      openOnSym.length > 0
        ? openOnSym[0].type === "POSITION_TYPE_BUY"
          ? "BUY"
          : "SELL"
        : null;

    if (entryPolicyBlock || entryPolicyBlockReason) {
      trendBlock = entryPolicyBlock || entryPolicyBlockReason;
    } else if (!regime.allowNewEntries) {
      trendBlock = regime.reason;
    } else if (aiBrainState) {
      const midPrice = priceRes.ok ? (priceRes.price.bid + priceRes.price.ask) / 2 : candles[candles.length - 1].close;
      const cacheKey = `${tickwireAccountRef(env)}:${sym}`;
      const cached = aiDecisionCache.get(cacheKey);
      const lastBarTime = candles[candles.length - 1].time;
      const intervalOk = !cached || nowMs - cached.calledAtMs >= AI_MIN_CALL_INTERVAL_MS;
      const materialChange =
        !cached ||
        nowMs >= cached.result.expiresAtMs ||
        Math.abs(midPrice - cached.priceAtCall) >= atr * 0.5 ||
        lastBarTime !== cached.barTime;

      const freshValuation =
        valuationPriceRes.ok &&
        typeof valuationPriceRes.price.timeMs === "number" &&
        nowMs - valuationPriceRes.price.timeMs <= 10_000 &&
        valuationPriceRes.price.timeMs <= nowMs + 3_000;

      if (cached && nowMs < cached.result.expiresAtMs && (!intervalOk || !materialChange)) {
        aiDecision = cached.result;
      } else if (intervalOk && freshValuation) {
        const useM5 = m5Res.ok && m5Res.candles.length >= 5;
        const snapCandles = (useM5 ? m5Res.candles : candles).slice(-60).map((c) => ({
          time: Math.round(c.time),
          open: c.open,
          high: c.high,
          low: c.low,
          close: c.close,
        }));
        const tickSize = typeof spec.tickSize === "number" && spec.tickSize > 0 ? spec.tickSize : spec.point;
        const tickValue =
          typeof spec.contractSize === "number" && spec.contractSize > 0
            ? tickSize * spec.contractSize
            : freshLossTickValue ?? tickSize;
        const vp = valuationPriceRes.ok ? valuationPriceRes.price : null;
        const snapshot = {
          symbol: sym,
          timeframe: useM5 ? ("M5" as const) : ("M1" as const),
          observedAtMs: nowMs,
          quote: {
            bid: vp ? vp.bid : priceRes.ok ? priceRes.price.bid : midPrice,
            ask: vp ? vp.ask : priceRes.ok ? priceRes.price.ask : midPrice,
            spreadPoints,
            timeMs: vp?.timeMs ?? nowMs,
            fresh: Boolean(freshValuation),
          },
          candles: snapCandles,
          contractSpec: {
            digits: spec.digits,
            tickSize: Math.max(tickSize, spec.point),
            tickValue: Math.max(tickValue, 1e-8),
            volumeMin: spec.minVolume,
            volumeMax: spec.maxVolume,
            volumeStep: spec.volumeStep,
          },
          account: {
            currency: acct.currency,
            balance: acct.balance,
            equity: acct.equity,
            freeMargin: acct.freeMargin,
            leverage: typeof acct.leverage === "number" && acct.leverage > 0 ? acct.leverage : 100,
            demoMode: true,
          },
          openPositions: openOnSym.slice(0, 50).map((p) => ({
            symbol: p.symbol,
            side: (p.type === "POSITION_TYPE_BUY" ? "BUY" : "SELL") as "BUY" | "SELL",
            volume: p.volume,
            openPrice: p.openPrice,
            currentPrice: p.currentPrice,
            floatingPnl: p.profit,
            ownedByBot: isRobotPositionComment(p.comment),
          })),
          robotState: "RUNNING_DEMO",
        };
        aiDecision = await runAiBrainDecision({
          snapshot,
          selection: aiBrainState.selection,
          usage: aiBrainState.usage,
          env,
          transport: fetcher,
          nowMs,
        });
        aiDecisionCache.set(cacheKey, { result: aiDecision, priceAtCall: midPrice, calledAtMs: nowMs, barTime: lastBarTime });
        if (aiDecision.attempts.length > 0) {
          await Promise.allSettled(
            aiDecision.attempts.map((att) =>
              recordAiBrainUsage(pool, {
                modelId: att.modelId,
                role: att.role,
                ok: att.ok,
                errorCode: att.errorCode,
                latencyMs: att.latencyMs,
                inputTokens: att.inputTokens,
                outputTokens: att.outputTokens,
                reportedCostUsd: att.reportedCostUsd,
              }),
            ),
          );
        }
      } else if (!freshValuation) {
        trendBlock = "Fresh broker quote required for AI analysis is unavailable or older than 10s.";
      } else {
        trendBlock = "AI decision expired; waiting for the next scheduled AI evaluation window.";
      }

      if (aiDecision) {
        if (
          aiDecision.failureCode === null &&
          (aiDecision.decision === "BUY" || aiDecision.decision === "SELL") &&
          aiDecision.symbol === sym &&
          aiDecision.expiresAtMs > nowMs
        ) {
          signal = {
            side: aiDecision.decision,
            setupType: "AI_BRAIN",
            score: aiDecision.confidence ?? 50,
            reason: `AI ${aiDecision.decision} (${aiDecision.confidence ?? 0}% conf): ${aiDecision.reason.slice(0, 200)}`,
          };
          trendBlock = null;
        } else {
          signal = null;
          trendBlock = aiDecision.reason || "AI decision did not authorize an entry; waiting.";
        }
      }

      // Never hold opposite-direction stacks on the same symbol when one-direction lock is enabled.
      if (switches.oneDirection && signal && lockedSide && signal.side !== lockedSide) {
        signal = null;
        trendBlock = `Existing ${lockedSide} position open on ${sym}; opposite AI direction blocked by one-direction lock.`;
      }
    } else {
      trendBlock = "AI configuration unavailable; holding without new orders.";
    }

      return {
        symbol: sym,
        candles,
        m5Candles: m5Res.ok ? m5Res.candles : [],
        m15Candles: m15Res.ok ? m15Res.candles : [],
        spec,
        atr,
        adx,
        spreadPrice,
        spreadPoints,
        priceOk: priceRes.ok,
        bid: priceRes.ok ? priceRes.price.bid : candles[candles.length - 1].close,
        ask: priceRes.ok ? priceRes.price.ask : candles[candles.length - 1].close,
        quoteTimeMs: priceRes.ok ? priceRes.price.timeMs ?? nowMs : nowMs,
        quoteSource: priceRes.ok ? priceRes.source : "REST",
        lossTickValue: freshLossTickValue,
        regime,
        signal,
        aiDecision,
        zoneInvalidationPrice: null,
        entryPolicyReady,
        entryPolicyBlock,
        trendBlock,
        topDown,
      };
    }),
  );
  const scanned = scanResults.filter((item): item is CandidateScan => item !== null);

  if (scanned.length === 0) {
    const summary = `Market data unavailable for ${scanSymbols.join(", ")}; holding without new orders.`;
    await acquireOrRenewTickwireLease(pool, workerId, 120_000, summary, env).catch(() => {});
    return { status: "NO_SIGNAL", summary };
  }

  const allowedScans = scanned.filter((s) => s.regime.allowNewEntries);
  if (allowedScans.length === 0) {
    const firstPaused = scanned[0];
    const summary = `Regime Gatekeeper paused (${firstPaused.regime.reason}). Equity ${acct.currency} ${acct.equity.toFixed(2)}, realized ${realizedPnl >= 0 ? "+" : ""}${realizedPnl.toFixed(2)}.`;
    await updateTickwireSession(
      pool,
      "worker",
      () => ({
        startingBalance,
        highWaterMark: vaultEval.state.highWaterMarkBalance,
        protectedProfitFloor: vaultEval.state.protectedProfitFloor,
        lastCycleAt: new Date(nowMs).toISOString(),
        lastSignalSummary: summary,
      }),
      env,
    );
    await acquireOrRenewTickwireLease(pool, workerId, 120_000, summary, env).catch(() => {});
    return { status: "REGIME_PAUSED", summary };
  }

  if (!switches.newEntries) {
    const summary = "New trades are switched OFF by Admin. Open trades are still managed.";
    await updateTickwireSession(pool, "worker", () => ({ lastCycleAt: new Date(nowMs).toISOString(), lastSignalSummary: summary }), env);
    await acquireOrRenewTickwireLease(pool, workerId, 120_000, summary, env).catch(() => {});
    return { status: "REGIME_PAUSED", summary };
  }

  // 6. Pick the single highest-scoring A+ setup across all scanned watchlist symbols
  const best = allowedScans
    .filter((s): s is CandidateScan & { signal: SignalDecision } =>
      s.signal !== null && s.entryPolicyReady && !entryPolicyBlockReason,
    )
    .sort((a, b) => b.signal.score - a.signal.score)[0];

  if (!best) {
    const policyBlocked = allowedScans.find((scan) => !scan.entryPolicyReady)?.entryPolicyBlock;
    const trendBlocked = allowedScans.find((scan) => scan.trendBlock)?.trendBlock;
    const modeTag = executionMode === "hft_tick" ? "Fast market" : "Scalping";
    const listSummary = allowedScans
      .map((s) => {
        const c = s.signal;
        const voteTxt = s.signal ? `${s.signal.side} signal` : "AI WAIT";
        return `${s.symbol} (${voteTxt})`;
      })
      .join(" · ");
    const tdTag = allowedScans[0]?.topDown?.perTf.length ? ` | ${allowedScans[0].topDown.line}` : "";
    const summary = policyBlocked
      ? `New entries paused: ${policyBlocked} AI analysis was not requested for the blocked entry.${tdTag}`
      : entryPolicyBlockReason
        ? `New entries paused: ${entryPolicyBlockReason} AI analysis was not requested for the blocked entry.${tdTag}`
        : trendBlocked
          ? `New entries paused: ${trendBlocked}${tdTag}`
          : `Scanning ${listSummary}${tdTag} [${modeTag}, ${Number.isFinite(globalOrderLimit) ? `${globalOrderLimit} max orders` : "no order limit"}]: waiting for a validated AI entry decision.`;
    await updateTickwireSession(
      pool,
      "worker",
      () => ({
        startingBalance,
        highWaterMark: vaultEval.state.highWaterMarkBalance,
        protectedProfitFloor: vaultEval.state.protectedProfitFloor,
        lastCycleAt: new Date(nowMs).toISOString(),
        lastSignalSummary: summary,
      }),
      env,
    );
    await acquireOrRenewTickwireLease(pool, workerId, 120_000, summary, env).catch(() => {});
    return { status: "NO_SIGNAL", summary };
  }

  // 7. Zone-Outside Stop Loss (never inside the zone!) + Automatic Dynamic R:R (1:2, 1:3, 1:4) + Admin-sized basket
  const { symbol: chosenSymbol, spec, atr, adx: chosenAdx, spreadPrice, regime, signal, aiDecision } = best;
  const latestBar = best.candles[best.candles.length - 1];
  const entryPrice = best.priceOk
    ? signal.side === "BUY"
      ? best.ask
      : best.bid
    : latestBar.close;
  const minSlDist = minimumStopDistance(spreadPrice, atr, spec);
  const m5Atr = best.m5Candles.length >= 14 ? Math.max(computeAtr(best.m5Candles, 14), atr * 1.5) : atr * 2.2;
  const structuralMinSl = Math.max(minSlDist, m5Atr * 1.35);
  // Use AI-proposed SL/TP only when on the correct side of price and outside broker minimum distance.
  let slDist = structuralMinSl;
  if (typeof aiDecision?.stopLoss === "number" && Number.isFinite(aiDecision.stopLoss) && aiDecision.stopLoss > 0) {
    const aiSlDist = signal.side === "BUY" ? entryPrice - aiDecision.stopLoss : aiDecision.stopLoss - entryPrice;
    if (aiSlDist >= minSlDist && aiSlDist <= m5Atr * 8) slDist = aiSlDist;
  }
  let tpDist = slDist * 1.5;
  if (typeof aiDecision?.takeProfit === "number" && Number.isFinite(aiDecision.takeProfit) && aiDecision.takeProfit > 0) {
    const aiTpDist = signal.side === "BUY" ? aiDecision.takeProfit - entryPrice : entryPrice - aiDecision.takeProfit;
    if (aiTpDist >= minSlDist && aiTpDist >= slDist) tpDist = aiTpDist;
  }
  const rewardMultiple = slDist > 0 ? Number((tpDist / slDist).toFixed(2)) : 1.5;
  // All validated AI entries execute as immediate market orders (never pending orders).
  const orderOpenPrice = entryPrice;
  const stopLoss = roundToDigits(signal.side === "BUY" ? orderOpenPrice - slDist : orderOpenPrice + slDist, spec.digits);
  const takeProfit = roundToDigits(signal.side === "BUY" ? orderOpenPrice + tpDist : orderOpenPrice - tpDist, spec.digits);
  const actualStopDistance = Math.abs(orderOpenPrice - stopLoss);
  // Re-verify operator did not press Stop while market data was loading
  const preSendSession = await getTickwireSession(pool, "worker", env);
  if (!preSendSession.running) {
    await releaseTickwireLease(pool, workerId, env).catch(() => {});
    return { status: "IDLE", summary: "Stopped by operator before order dispatch." };
  }

  const elevatedVol = switches.volatilitySizing && spreadPrice > atr * 0.35;
  // Open and pending orders both count toward the Admin order limit.
  const openOrders = reconciled.positions.length + reconciled.pendingOrderCount;
  const remainingSlots = globalOrderLimit - openOrders;
  if (remainingSlots <= 0) {
    const summary = `Skipped ${chosenSymbol}: open orders (${openOrders}/${globalOrderLimit}) reached the Admin limit.`;
    await acquireOrRenewTickwireLease(pool, workerId, 120_000, summary, env).catch(() => {});
    return { status: "ORDER_BLOCKED", summary };
  }
  const configuredPairOrders = Math.max(1, Math.min(200, Math.floor(Number(session.pairConfig?.[chosenSymbol]?.orders) || 1)));
  const perSignal = Math.max(
    configuredPairOrders,
    switches.ordersPerSignal || 1,
  );
  // Automatically scale stacked orders down if free margin is tight when local restrictions are ON
  const marginRatio = acct.equity > 0 ? acct.freeMargin / acct.equity : 0;
  const marginSafeTickets = !restrictionsEnabled
    ? perSignal
    : marginRatio < 0.25
      ? 1
      : marginRatio < 0.45
        ? Math.min(2, perSignal)
        : perSignal;
  const targetTickets = Math.max(
    1,
    Math.min(remainingSlots, restrictionsEnabled && elevatedVol ? 1 : marginSafeTickets),
  );
  const allowBasket = globalOrderLimit > 1;
  const riskMode = allowBasket ? "HIGH_RISK_BASKET" : session.riskMode;
  const effectiveBasketCapPct = !restrictionsEnabled
    ? 10
    : !tradePolicy.riskLimitEnabled
      ? 0.5
      : Math.max(RISK_MODE_POLICIES[riskMode].maxBasketLossPct, Math.min(0.5, tradePolicy.riskLimitPercent / 100));
  const effectivePerTradeCapPct = !restrictionsEnabled
    ? 10
    : !tradePolicy.riskLimitEnabled
      ? 0.25
      : Math.max(RISK_MODE_POLICIES[riskMode].maxRiskPerTradePct, Math.min(0.25, tradePolicy.riskLimitPercent / 100));
  const hardBasketRiskBudget = Math.max(1, acct.equity) * effectiveBasketCapPct;
  const activeRiskBudget = !restrictionsEnabled
    ? Number.POSITIVE_INFINITY
    : Math.min(
        tradePolicy.riskLimitEnabled ? configuredMaxRisk : Number.POSITIVE_INFINITY,
        hardBasketRiskBudget,
      );
  const chosenTickSize = spec.tickSize ?? Number.NaN;
  const blockEntry = async (reason: string): Promise<WorkerCycleResult> => {
    const summary = `Entry blocked for ${chosenSymbol}: ${reason}`;
    await updateTickwireSession(pool, "worker", () => ({
      lastCycleAt: new Date(nowMs).toISOString(),
      lastSignalSummary: summary,
      lastReason: summary,
    }), env);
    await acquireOrRenewTickwireLease(pool, workerId, 120_000, summary, env).catch(() => {});
    return { status: "ORDER_BLOCKED", summary };
  };

  if (aiDecision && (aiDecision.symbol !== chosenSymbol || aiDecision.expiresAtMs <= nowMs + 2_000)) {
    return blockEntry("AI decision expired or symbol mismatch before order dispatch; waiting for fresh analysis.");
  }
  if (restrictionsEnabled && reconciled.pendingOrderCount > 0) {
    return blockEntry("pending orders have unverified stop-risk exposure; reconcile or cancel them before adding orders.");
  }
  const hasValidTickValuation =
    best.lossTickValue !== null &&
    Number.isFinite(best.lossTickValue) &&
    best.lossTickValue > 0 &&
    Number.isFinite(chosenTickSize) &&
    chosenTickSize > 0;
  if ((restrictionsEnabled || session.pairConfig?.[chosenSymbol]?.auto) && !hasValidTickValuation) {
    return blockEntry("verified broker tick value and tick size are required to calculate stop-loss risk.");
  }
  const stopTickValue = hasValidTickValuation ? best.lossTickValue! : 1;

  // Measure the risk of every existing position at its broker stop when local restrictions are ON.
  let existingStopRisk = 0;
  if (restrictionsEnabled) {
    const stopRiskSpecs = new Map<string, typeof spec>([[chosenSymbol, spec]]);
    const stopRiskTickValues = new Map<string, number>([[chosenSymbol, stopTickValue]]);
    for (const position of reconciled.positions) {
      if (position.stopLoss === null || !Number.isFinite(position.stopLoss) || position.stopLoss <= 0) {
        return blockEntry(`open position #${position.id} has no verified stop loss; no additional order was sent.`);
      }
      const adverseStopDistance = position.type === "POSITION_TYPE_BUY"
        ? Math.max(0, position.openPrice - position.stopLoss)
        : Math.max(0, position.stopLoss - position.openPrice);
      if (adverseStopDistance <= 0) continue;

      let riskSpec = stopRiskSpecs.get(position.symbol);
      if (!riskSpec) {
        const specResult = await fetchDemoSymbolSpec(env, position.symbol, fetcher);
        if (!specResult.ok || !specResult.spec.tickSize || !Number.isFinite(specResult.spec.tickSize)) {
          return blockEntry(`broker tick size for existing ${position.symbol} exposure is unavailable.`);
        }
        riskSpec = specResult.spec;
        stopRiskSpecs.set(position.symbol, riskSpec);
      }
      let tickValue = stopRiskTickValues.get(position.symbol);
      if (tickValue === undefined) {
        const quoteResult = await fetchDemoCurrentPrice(env, position.symbol, fetcher, nowMs);
        if (!quoteResult.ok || !Number.isFinite(quoteResult.price.lossTickValue) || (quoteResult.price.lossTickValue ?? 0) <= 0) {
          return blockEntry(`broker loss tick value for existing ${position.symbol} exposure is unavailable.`);
        }
        tickValue = quoteResult.price.lossTickValue!;
        stopRiskTickValues.set(position.symbol, tickValue);
      }
      const positionRisk = estimateStopRiskAmount({
        stopDistance: adverseStopDistance,
        tickSize: riskSpec.tickSize!,
        tickValue,
        volumePerOrder: position.volume,
        tickets: 1,
      });
      if (positionRisk === null) {
        return blockEntry(`stop-risk data for existing ${position.symbol} position #${position.id} is invalid.`);
      }
      existingStopRisk += positionRisk;
    }
  }

  const remainingRiskBudget = restrictionsEnabled ? activeRiskBudget - existingStopRisk : Math.max(1, acct.equity) * 0.25;
  if (restrictionsEnabled && (!Number.isFinite(remainingRiskBudget) || remainingRiskBudget <= 0)) {
    return blockEntry(
      `existing positions use the available ${acct.currency} ${activeRiskBudget.toFixed(2)} stop-risk budget; wait for risk to reduce before adding exposure.`,
    );
  }

  // Auto sizing stays conservative (up to 2% per trade), while manual lots honor Admin restrictions toggle.
  const perTradeCapPct = effectivePerTradeCapPct;
  const autoTradeCapPct = Math.min(perTradeCapPct, Math.max(RISK_MODE_POLICIES[riskMode].maxRiskPerTradePct, 0.02));
  const perTradeCapAmount = Math.max(1, acct.equity) * perTradeCapPct;
  const orderRiskBudget = perOrderRiskBudget(remainingRiskBudget, targetTickets, acct.equity, autoTradeCapPct);
  const accountRiskBase = Math.min(acct.balance, acct.equity);
  const sizingRiskPercent = accountRiskBase > 0 ? ((orderRiskBudget * targetTickets) / accountRiskBase) * 100 : Number.NaN;
  let chosenLot = session.pairConfig?.[chosenSymbol]?.lot ?? session.pairLots?.[chosenSymbol] ?? spec.minVolume;
  let sizingNote = "";
  if (session.pairConfig?.[chosenSymbol]?.auto) {
    const auto = computeAutoLot({
      balance: acct.balance,
      equity: acct.equity,
      freeMargin: acct.freeMargin,
      leverage: typeof acct.leverage === "number" && acct.leverage > 0 ? acct.leverage : 100,
      riskPercent: sizingRiskPercent,
      tickets: targetTickets,
      stopDistance: actualStopDistance,
      price: orderOpenPrice,
      tickSize: chosenTickSize,
      tickValue: stopTickValue,
      minVolume: spec.minVolume,
      maxVolume: spec.maxVolume,
      volumeStep: spec.volumeStep,
    });
    sizingNote = ` ${auto.note}`;
    if (auto.lot === null) {
      const minLotRisk = estimateStopRiskAmount({
        stopDistance: actualStopDistance,
        tickSize: chosenTickSize,
        tickValue: stopTickValue,
        volumePerOrder: spec.minVolume,
        tickets: 1,
      });
      const detail = minLotRisk !== null
        ? ` The minimum ${spec.minVolume} lot would risk ${acct.currency} ${minLotRisk.toFixed(2)} at the stop; the per-order limit is ${acct.currency} ${orderRiskBudget.toFixed(2)}.`
        : "";
      return blockEntry(`${auto.note}${detail}`);
    }
    chosenLot = auto.lot;
  }
  const lotProblem = brokerLotProblem(chosenLot, spec.minVolume, spec.maxVolume, spec.volumeStep);
  if (lotProblem) return blockEntry(lotProblem);
  const stepDecimals = Math.min(8, (String(spec.volumeStep).split(".")[1] || "").length);
  const roundedVolume = Number(chosenLot.toFixed(stepDecimals));
  const plannedBasketRisk = hasValidTickValuation
    ? estimateStopRiskAmount({
        stopDistance: actualStopDistance,
        tickSize: chosenTickSize,
        tickValue: stopTickValue,
        volumePerOrder: roundedVolume,
        tickets: targetTickets,
      })
    : 0;
  const perOrderRisk = hasValidTickValuation
    ? estimateStopRiskAmount({
        stopDistance: actualStopDistance,
        tickSize: chosenTickSize,
        tickValue: stopTickValue,
        volumePerOrder: roundedVolume,
        tickets: 1,
      })
    : 0;
  if (restrictionsEnabled && (plannedBasketRisk === null || perOrderRisk === null)) {
    return blockEntry("planned stop-risk calculation failed; no order was sent.");
  }
  const safePerOrderRisk = perOrderRisk ?? 0;
  const safePlannedBasketRisk = plannedBasketRisk ?? 0;
  if (restrictionsEnabled && safePerOrderRisk > perTradeCapAmount + 0.01) {
    return blockEntry(
      `${roundedVolume} lot risks ${acct.currency} ${safePerOrderRisk.toFixed(2)} at the stop loss (${actualStopDistance.toFixed(spec.digits)} away), above the per-trade safety limit of ${acct.currency} ${perTradeCapAmount.toFixed(2)} (${(perTradeCapPct * 100).toFixed(1)}% of equity). Use Auto Lot, a smaller lot, or a larger demo balance.`,
    );
  }
  if (restrictionsEnabled && existingStopRisk + safePlannedBasketRisk > activeRiskBudget + 0.01) {
    return blockEntry(
      `${targetTickets} order(s) at ${roundedVolume} lot would put estimated stop risk at ${acct.currency} ${(existingStopRisk + safePlannedBasketRisk).toFixed(2)}, above the available ${acct.currency} ${activeRiskBudget.toFixed(2)} budget. Lower the fixed lot/order count or use Auto Lot.`,
    );
  }

  const basketFloatingLossUsd = reconciled.positions.reduce((acc, p) => acc + (p.profit < 0 ? Math.abs(p.profit) : 0), 0);
  let submittedCount = 0;
  let lastOutcome: Awaited<ReturnType<typeof submitDemoOrder>> | null = null;

  for (let ticketIdx = 1; ticketIdx <= targetTickets; ticketIdx++) {
    const idempotencyKey =
      ticketIdx === 1
        ? `cb-entry-${chosenSymbol}-${latestBar.time}-${signal.side}`
        : `cb-entry-${chosenSymbol}-${latestBar.time}-${signal.side}-${ticketIdx}`;
    const orderPayload = buildMarketEntryOrder(chosenSymbol, signal.side, roundedVolume, stopLoss, takeProfit);

    if (ticketIdx > 1) {
      // Stay inside the provider's trade rate limit, keep the lease, and obey Stop between orders.
      await new Promise((resolve) => setTimeout(resolve, 150));
      if (!(await getTickwireSession(pool, "worker", env)).running) break;
      if (!(await acquireOrRenewTickwireLease(pool, workerId, 120_000, undefined, env))) break;
    }

    const decision = await reserveTickwireIntent(pool, idempotencyKey, hashTradeIntent(orderPayload), { env });
    if (decision !== "RESERVED") {
      if (ticketIdx === 1) {
        const summary = `Skipped duplicate/blocked bar intent (${decision}) on ${chosenSymbol}.`;
        await acquireOrRenewTickwireLease(pool, workerId, 120_000, summary, env).catch(() => {});
        return { status: "ORDER_BLOCKED", summary };
      }
      break;
    }

    const outcome = await submitDemoOrder(
      env,
      {
        idempotencyKey,
        symbol: chosenSymbol,
        side: signal.side,
        orderType: orderPayload.orderType,
        volume: roundedVolume,
        stopLoss,
        takeProfit,
        comment: "COYN BOOSTER 1.0",
        accepted: true,
        preTrade: {
          riskMode,
          vault: vaultEval,
          regime,
          openPositionCount: openOrders + submittedCount,
          maxOpenPositions: globalOrderLimit,
          ...(restrictionsEnabled ? {} : { maxPositionsOverride: globalOrderLimit, bypassLotRiskCaps: true }),
          maxRiskPerTradePctOverride: effectivePerTradeCapPct,
          maxBasketLossPctOverride: effectiveBasketCapPct,
          baseLotSize: roundedVolume,
          requestedLotSize: roundedVolume,
          proposedStopLossPrice: stopLoss,
          entryPrice: orderOpenPrice,
          side: signal.side,
          estimatedTradeRiskUsd: safePerOrderRisk,
          currentBasketFloatingLossUsd: basketFloatingLossUsd,
          killSwitchActive: session.killSwitchActive,
        },
      },
      fetcher,
    );

    await finalizeTickwireIntent(pool, idempotencyKey, outcome.status, outcome.brokerOrderId ?? null, env);
    lastOutcome = outcome;
    if (outcome.ok) submittedCount += 1;
    if (!outcome.ok || outcome.unknownReconcileRequired) break;
  }

  const outcome = lastOutcome!;
  const basketTag = submittedCount > 1 ? ` [${submittedCount}x basket]` : "";
  const summary = `${chosenSymbol}${basketTag} ${signal.reason} (1:${rewardMultiple} R:R, TP ${takeProfit}, SL ${stopLoss}) ${outcome.message}${sizingNote}`;

  await updateTickwireSession(
    pool,
    "worker",
    () => ({
      startingBalance,
      highWaterMark: vaultEval.state.highWaterMarkBalance,
      protectedProfitFloor: vaultEval.state.protectedProfitFloor,
      unknownReconcileRequired: outcome.unknownReconcileRequired ? true : undefined,
      ...(outcome.unknownReconcileRequired ? { running: false } : {}),
      lastCycleAt: new Date(nowMs).toISOString(),
      lastSignalSummary: summary,
      lastReason: outcome.unknownReconcileRequired ? summary : undefined,
    }),
    env,
  );
  await recordTickwireEvent(
    pool,
    null,
    "worker",
    outcome.ok ? "ORDER_ACKNOWLEDGED" : `ORDER_${outcome.status}`,
    summary,
    undefined,
    env,
  );
  await acquireOrRenewTickwireLease(pool, workerId, 120_000, summary, env).catch(() => {});

  return {
    status: outcome.ok ? "ORDER_SUBMITTED" : "ORDER_BLOCKED",
    summary,
  };
}

const HTF_TTL_MS: Record<"30m" | "1h" | "4h" | "1d" | "1w", number> = {
  "30m": 60_000, "1h": 120_000, "4h": 300_000, "1d": 900_000, "1w": 3_600_000,
};
const htfCache = new Map<string, { at: number; candles: TickwireCandle[] }>();

/** Cached higher-timeframe candles; never blocks the fast cycle for long and fails soft. */
async function getHtfCandlesCached(
  env: Record<string, string | undefined>,
  symbol: string,
  fetcher: typeof fetch,
  nowMs: number,
): Promise<Partial<Record<ContextTimeframe, TickwireCandle[]>>> {
  const out: Partial<Record<ContextTimeframe, TickwireCandle[]>> = {};
  const tfs = ["30m", "1h", "4h", "1d", "1w"] as const;
  await Promise.all(tfs.map(async (tf) => {
    const key = `${env.TICKWIRE_ACCOUNT_ID ?? ""}:${symbol}:${tf}`;
    const hit = htfCache.get(key);
    if (hit && nowMs - hit.at < HTF_TTL_MS[tf]) { out[tf] = hit.candles; return; }
    try {
      const res = await Promise.race([
        fetchHtfCandles(env as never, symbol, tf, 60, fetcher),
        new Promise<null>((r) => setTimeout(() => r(null), 3500)),
      ]);
      if (res && res.ok) {
        htfCache.set(key, { at: nowMs, candles: res.candles });
        out[tf] = res.candles;
      } else {
        // Back off 30s on failure so we do not hammer a missing timeframe each cycle.
        htfCache.set(key, { at: nowMs - HTF_TTL_MS[tf] + 30_000, candles: hit?.candles ?? [] });
        if (hit?.candles.length) out[tf] = hit.candles;
      }
    } catch { if (hit?.candles.length) out[tf] = hit.candles; }
  }));
  return out;
}

/** Live WebSocket data when it is verified fresh; otherwise one REST read, which also seeds the stream history. */
async function streamedCandles(
  env: Record<string, string | undefined>,
  symbol: string,
  timeframe: StreamTimeframe,
  limit: number,
  fetcher: typeof fetch,
) {
  const stream = getTickwireStream(env.TICKWIRE_ACCOUNT_ID);
  const live = stream?.candles(symbol, timeframe, limit);
  if (live && live.length >= Math.min(limit, 18)) return { ok: true as const, candles: live };
  const result = await fetchDemoCandles(env, symbol, timeframe, limit, fetcher);
  if (result.ok) stream?.seed(symbol, timeframe, result.candles);
  return result;
}

async function streamedPrice(
  env: Record<string, string | undefined>,
  symbol: string,
  fetcher: typeof fetch,
  observedAtMs = Date.now(),
) {
  const live = getTickwireStream(env.TICKWIRE_ACCOUNT_ID)?.price(symbol);
  if (live) return { ok: true as const, price: live, source: "STREAM" as const };
  const fetched = await fetchDemoCurrentPrice(env, symbol, fetcher, observedAtMs);
  return fetched.ok ? { ...fetched, source: "REST" as const } : fetched;
}


const AI_MIN_CALL_INTERVAL_MS = 15_000;
const aiDecisionCache = new Map<string, { result: AiBrainCoordinatorResult; priceAtCall: number; calledAtMs: number; barTime: number }>();

async function cancelAllPending(
  env: Record<string, string | undefined>,
  reconciled: ReconcileDemoResult,
  fetcher: typeof fetch,
  nowMs: number,
): Promise<void> {
  for (const pending of reconciled.pendingOrders ?? []) {
    await cancelPendingDemoOrder(env, pending.id, `cb-cancel-${pending.id}-${Math.floor(nowMs / 10000)}`, fetcher).catch(() => {});
  }
}

/** Closes everything for a reached target and certifies only what broker history confirms. */
async function closeForTarget(
  pool: pg.Pool,
  env: Record<string, string | undefined>,
  workerId: string,
  session: TickwireSessionRow,
  before: ReconcileDemoResult,
  fetcher: typeof fetch,
  nowMs: number,
): Promise<WorkerCycleResult> {
  const currency = before.account?.currency || "USD";
  const stop = async (eventType: string, reason: string, unknown = false): Promise<WorkerCycleResult> => {
    await updateTickwireSession(
      pool,
      "worker",
      () => ({
        running: false,
        ...(unknown ? { unknownReconcileRequired: true } : {}),
        lastCycleAt: new Date(nowMs).toISOString(),
        lastSignalSummary: reason,
        lastReason: reason,
      }),
      env,
    );
    await recordTickwireEvent(pool, null, "worker", eventType, reason, undefined, env);
    await releaseTickwireLease(pool, workerId, env).catch(() => {});
    return { status: "VAULT_FLATTENED", summary: reason };
  };

  await cancelAllPending(env, before, fetcher, nowMs);
  const flatten = await flattenAllDemoPositions(env, `target-${Math.floor(nowMs / 1000)}`, fetcher, true);
  const after = await reconcileDemoAccount(env, fetcher);
  if (!flatten.ok || !after.ok || after.positions.length > 0 || after.pendingOrderCount > 0) {
    return stop(
      "TARGET_CLOSE_INCOMPLETE",
      `Target reached but the close was not fully verified. No certificate issued. Check MT5. ${flatten.message}`,
      flatten.unknownCount > 0,
    );
  }

  let closed: Awaited<ReturnType<typeof fetchClosedSessionResult>> = null;
  for (let attempt = 0; attempt < 4; attempt++) {
    if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, 700));
    const result = await fetchClosedSessionResult(env, session.sessionStartedAt!, Date.now(), fetcher);
    if (result && before.positions.every((p) => result.closedPositionIds.includes(p.id))) {
      closed = result;
      break;
    }
  }
  if (!closed) {
    return stop("TARGET_HISTORY_UNVERIFIED", "All trades closed, but broker trade history could not confirm them. No certificate issued.");
  }
  if (closed.netProfit < session.profitTargetUsd) {
    const summary = `All trades closed; verified closed profit ${currency} ${closed.netProfit.toFixed(2)} is still below the target. Continuing.`;
    await updateTickwireSession(pool, "worker", () => ({ lastCycleAt: new Date(nowMs).toISOString(), lastSignalSummary: summary }), env);
    await acquireOrRenewTickwireLease(pool, workerId, 120_000, summary, env).catch(() => {});
    return { status: "NO_SIGNAL", summary };
  }

  const made = `${currency} ${closed.netProfit.toFixed(2)}`;
  try {
    await recordTargetCertificate(
      pool,
      {
        traderName: "Coyn Booster Trader",
        symbol: session.symbol || "XAUUSD",
        currency,
        startingBalance: session.startingBalance,
        endingBalance: Math.round((session.startingBalance + closed.netProfit) * 100) / 100,
        targetAmount: session.profitTargetUsd,
        profitMade: closed.netProfit,
        wins: closed.wins,
        losses: closed.losses,
      },
      env,
    );
  } catch {
    return stop("TARGET_HIT", `Target hit with verified closed profit ${made}, but the certificate could not be saved.`);
  }
  return stop("TARGET_HIT", `Profit target hit: verified closed profit ${made} (target ${currency} ${session.profitTargetUsd.toFixed(2)}).`);
}

/**
 * Starts the in-process 15-second Tickwire worker loop on the always-on Render Node server.
 * Safe to call multiple times (singleton per process).
 */
export function ensureTickwireWorkerLoop(
  pool: pg.Pool,
  env: Record<string, string | undefined> = process.env,
): void {
  if (!tickwireSelected(env) || !tickwireSelected(process.env)) return;
  if (!shutdownHooked) {
    shutdownHooked = true;
    const stopAndRelease = () => {
      if (loopTimer) {
        clearInterval(loopTimer);
        loopTimer = null;
      }
      void releaseTickwireLease(pool, PROCESS_WORKER_ID, env).catch(() => {});
    };
    process.once("SIGTERM", stopAndRelease);
    process.once("SIGINT", stopAndRelease);
  }

  if (loopTimer) return;
  loopTimer = setInterval(() => {
    if (cycleInFlight) return;
    cycleInFlight = true;
    void pool
      .query(TICKWIRE_LEDGER_DDL)
      // Re-read the selected account every cycle so a switch takes effect without a restart.
      .then(async () => runTickwireWorkerCycle(pool, await resolveTickwireEnv(pool, env), PROCESS_WORKER_ID))
      .catch(() => {
        // Never crash the Render web server on transient Tickwire/DB errors
      })
      .finally(() => {
        cycleInFlight = false;
      });
  }, 1_000);
  if (typeof loopTimer.unref === "function") {
    loopTimer.unref();
  }
}

export function stopTickwireWorkerLoop(
  pool: pg.Pool,
  env: Record<string, string | undefined> = process.env,
): void {
  if (loopTimer) {
    clearInterval(loopTimer);
    loopTimer = null;
  }
  void releaseTickwireLease(pool, PROCESS_WORKER_ID, env).catch(() => {});
}
