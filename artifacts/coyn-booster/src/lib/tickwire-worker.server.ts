import { randomUUID } from "node:crypto";
import type pg from "pg";
import {
  fetchDemoCandles,
  fetchDemoCurrentPrice,
  fetchDemoSymbolSpec,
  flattenAllDemoPositions,
  getTickwireExecutionConfigStatus,
  hashTradeIntent,
  modifyDemoPositionStopLoss,
  reconcileDemoAccount,
  submitDemoOrder,
  type TickwireCandle,
} from "./tickwire-execution.server";
import {
  acquireOrRenewTickwireLease,
  finalizeTickwireIntent,
  getTickwireSession,
  recordTickwireEvent,
  releaseTickwireLease,
  reserveTickwireIntent,
  TICKWIRE_LEDGER_DDL,
  updateTickwireSession,
} from "./tickwire-ledger.server";
import {
  evaluateProfitVault,
  type ProfitVaultState,
} from "./scalper-engine/profit-vault";
import { evaluateMarketRegime } from "./scalper-engine/regime-gatekeeper";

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
let shutdownHooked = false;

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

export interface SignalDecision {
  side: "BUY" | "SELL";
  setupType: "SR_RETEST" | "COMPLETED_REVERSAL";
  reason: string;
}

/**
 * Deterministic M1 Structure Strategy (Support/Resistance Retest & Completed Reversal):
 * - Never chases mid-air spikes or enters out of nowhere.
 * - Requires price to interact with a real 15-bar Support/Resistance zone and complete
 *   either a Break-and-Retest rejection or a 2-bar Completed Reversal candle.
 * - Re-entries (`isReEntry = true`) strictly enforce completed S/R retest or reversal confirmation.
 */
export function evaluateDeterministicM1Signal(
  candles: TickwireCandle[],
  mode: "TREND_BREAKOUT" | "RANGE_MEAN_REVERSION",
  options: { isReEntry?: boolean; atr?: number } = {},
): SignalDecision | null {
  if (candles.length < 18) return null;
  const last = candles[candles.length - 1];
  const prev = candles[candles.length - 2];
  const structureWindow = candles.slice(-17, -2); // 15 closed bars prior to the last 2
  const resistance = Math.max(...structureWindow.map((c) => c.high));
  const support = Math.min(...structureWindow.map((c) => c.low));
  const atr = options.atr && options.atr > 0 ? options.atr : Math.max(computeAtr(candles, 14), 1e-6);
  const zoneTol = atr * 0.35;
  const tag = options.isReEntry ? "Re-entry" : "Entry";

  const bullishClose = last.close > last.open;
  const bearishClose = last.close < last.open;
  const bullishEngulfOrBreak = bullishClose && last.close > Math.max(prev.open, prev.close);
  const bearishEngulfOrBreak = bearishClose && last.close < Math.min(prev.open, prev.close);

  // 1. Break-and-Retest of Support/Resistance (Trend Continuation / Re-entry on Pullback)
  if (mode === "TREND_BREAKOUT") {
    // Bullish break above resistance, then retest of resistance-turned-support, then confirmed bullish close
    const brokeAboveResistance = prev.high > resistance || last.close > resistance;
    const retestedResistanceAsSupport =
      (last.low <= resistance + zoneTol && last.low >= resistance - zoneTol * 1.5) ||
      (prev.low <= resistance + zoneTol && prev.low >= resistance - zoneTol * 1.5);
    if (brokeAboveResistance && retestedResistanceAsSupport && bullishEngulfOrBreak && last.close > resistance) {
      return {
        side: "BUY",
        setupType: "SR_RETEST",
        reason: `${tag}: confirmed S/R retest above ${resistance.toFixed(2)} with bullish completion.`,
      };
    }

    // Bearish break below support, then retest of support-turned-resistance, then confirmed bearish close
    const brokeBelowSupport = prev.low < support || last.close < support;
    const retestedSupportAsResistance =
      (last.high >= support - zoneTol && last.high <= support + zoneTol * 1.5) ||
      (prev.high >= support - zoneTol && prev.high <= support + zoneTol * 1.5);
    if (brokeBelowSupport && retestedSupportAsResistance && bearishEngulfOrBreak && last.close < support) {
      return {
        side: "SELL",
        setupType: "SR_RETEST",
        reason: `${tag}: confirmed S/R retest below ${support.toFixed(2)} with bearish completion.`,
      };
    }
  }

  // 2. Completed Reversal at Support / Resistance (allowed in both Range and as Trend Reversal Re-entry)
  const tappedSupport = Math.min(prev.low, last.low) <= support + zoneTol;
  const completedBullishReversal =
    tappedSupport &&
    prev.close <= prev.open && // prior bar finished downward into support
    bullishEngulfOrBreak && // current closed bar completed the reversal upward
    last.close > support;
  if (completedBullishReversal) {
    return {
      side: "BUY",
      setupType: "COMPLETED_REVERSAL",
      reason: `${tag}: completed bullish reversal off support (${support.toFixed(2)}).`,
    };
  }

  const tappedResistance = Math.max(prev.high, last.high) >= resistance - zoneTol;
  const completedBearishReversal =
    tappedResistance &&
    prev.close >= prev.open && // prior bar finished upward into resistance
    bearishEngulfOrBreak && // current closed bar completed the reversal downward
    last.close < resistance;
  if (completedBearishReversal) {
    return {
      side: "SELL",
      setupType: "COMPLETED_REVERSAL",
      reason: `${tag}: completed bearish reversal off resistance (${resistance.toFixed(2)}).`,
    };
  }

  return null;
}

/**
 * Executes ONE deterministic, single-owner cycle of the Tickwire demo strategy worker.
 * Safe to invoke from the 15s Render interval or directly from unit tests with mock fetch/DB.
 */
export async function runTickwireWorkerCycle(
  pool: pg.Pool,
  env: Record<string, string | undefined> = process.env,
  workerId = PROCESS_WORKER_ID,
  fetcher: typeof fetch = fetch,
  nowMs = Date.now(),
): Promise<WorkerCycleResult> {
  const session = await getTickwireSession(pool, "worker", env);
  const cfg = getTickwireExecutionConfigStatus(env, session);

  if (!session.running || !cfg.autonomousExecutionReady || !session.windowsWorkerStoppedAck) {
    await releaseTickwireLease(pool, workerId, env).catch(() => {});
    return { status: "IDLE", summary: "Worker idle (session not armed or prerequisites unmet)." };
  }

  const leaseOwned = await acquireOrRenewTickwireLease(pool, workerId, 45_000, undefined, env);
  if (!leaseOwned) {
    return { status: "LEASE_HELD", summary: "Another Render worker instance currently holds the single-owner lease." };
  }

  // 1. Reconcile live Exness MT5 DEMO account, positions, and pending orders
  const reconciled = await reconcileDemoAccount(env, fetcher);
  if (!reconciled.ok || !reconciled.account) {
    const summary = `Reconciliation failed (${reconciled.errorCode ?? "ERR"}): ${reconciled.message}`;
    await acquireOrRenewTickwireLease(pool, workerId, 45_000, summary, env).catch(() => {});
    return { status: "RECONCILE_FAILED", summary };
  }

  const acct = reconciled.account;
  const startingBalance = session.startingBalance > 0 ? session.startingBalance : acct.balance;
  const floatingPnl = acct.equity - acct.balance;
  const realizedPnl = acct.balance - startingBalance;
  const sessionNetPnl = acct.equity - startingBalance;

  // 1b. Session Profit Target (auto-flattens and stops when reached)
  if (session.profitTargetUsd > 0 && sessionNetPnl >= session.profitTargetUsd) {
    const flatten = await flattenAllDemoPositions(env, `target-${Math.floor(nowMs / 1000)}`, fetcher, true);
    const reason = `Session profit target hit (+$${sessionNetPnl.toFixed(2)} >= $${session.profitTargetUsd.toFixed(2)}). ${flatten.message}`;
    await updateTickwireSession(
      pool,
      "worker",
      () => ({
        running: false,
        startingBalance,
        lastCycleAt: new Date(nowMs).toISOString(),
        lastSignalSummary: reason,
        lastReason: reason,
      }),
      env,
    );
    await recordTickwireEvent(pool, null, "worker", "TARGET_HIT", reason, undefined, env);
    await releaseTickwireLease(pool, workerId, env).catch(() => {});
    return { status: "VAULT_FLATTENED", summary: reason };
  }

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

  // 2. Profit Vault & Daily Drawdown Kill-Switch enforcement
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

  // 3. Fetch closed M1 candles, symbol specification, and live bid/ask price
  const [candleRes, specRes, priceRes] = await Promise.all([
    fetchDemoCandles(env, session.symbol, "1m", 50, fetcher),
    fetchDemoSymbolSpec(env, session.symbol, fetcher),
    fetchDemoCurrentPrice(env, session.symbol, fetcher),
  ]);
  if (!candleRes.ok || !specRes.ok || candleRes.candles.length < 18) {
    const summary = `Market data unavailable for ${session.symbol}; holding without new orders.`;
    await acquireOrRenewTickwireLease(pool, workerId, 45_000, summary, env).catch(() => {});
    return { status: "NO_SIGNAL", summary };
  }

  const candles = candleRes.candles;
  const spec = specRes.spec;
  const atr = Math.max(computeAtr(candles, 14), spec.point * 20);
  const baselineAtr = Math.max(computeAtr(candles.slice(0, -5), 14) || atr, spec.point * 10);
  const adx = computeTrendStrengthAdxProxy(candles, 14);
  const spreadPrice = priceRes.ok ? priceRes.price.spreadPrice : spec.point * 60;
  const spreadPoints = Math.round(spreadPrice / spec.point);

  // 4. Two-Stage Trailing Protection on any open position for session.symbol
  for (const pos of reconciled.positions) {
    if (pos.symbol !== session.symbol || pos.stopLoss === null) continue;
    const side = pos.type === "POSITION_TYPE_BUY" ? "BUY" : "SELL";
    const modKey = `cb-trail-${pos.id}-${Math.floor(nowMs / 15000)}`;
    const trailRes = await modifyDemoPositionStopLoss(
      env,
      pos.id,
      modKey,
      {
        side,
        entryPrice: pos.openPrice,
        currentPrice: pos.currentPrice,
        currentStopLoss: pos.stopLoss,
        spreadPrice,
        atrPrice: atr,
        breakevenBufferPrice: Math.max(atr * 0.4, spec.point * 20),
        breakevenLockOffsetPrice: spec.point * 5,
        trailActivationPrice: Math.max(atr * 0.8, spec.point * 40),
        atrTrailMultiplier: 0.65,
        minTrailDistancePrice: Math.max(atr * 0.35, spec.point * Math.max(spec.stopsLevel + 10, 25)),
      },
      pos.takeProfit,
      fetcher,
      true,
    );
    if (trailRes.modified) {
      await recordTickwireEvent(pool, null, "worker", "TRAIL_SL_UPDATED", `#${pos.id}: ${trailRes.message}`, undefined, env);
    }
  }

  // 5. Regime Gatekeeper (enforce BabyPips sessions or 24h mode, live spread, ATR spike)
  const maxSpreadPoints = session.symbol.startsWith("BTC") ? 400 : 120;
  const regime = evaluateMarketRegime({
    spreadPoints,
    maxSpreadPoints,
    atr,
    baselineAtr,
    adx,
    timestampUtcMs: nowMs,
    enforceSessionWindow: true,
    trade24Hours: Boolean(session.trade24Hours),
    enabledBabyPipsSessions: Array.isArray(session.enabledSessions)
      ? session.enabledSessions
      : ["LONDON", "NEW_YORK"],
  });

  if (!regime.allowNewEntries) {
    const summary = `Regime Gatekeeper paused (${regime.reason}). Equity ${acct.currency} ${acct.equity.toFixed(2)}, realized ${realizedPnl >= 0 ? "+" : ""}${realizedPnl.toFixed(2)}.`;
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
    await acquireOrRenewTickwireLease(pool, workerId, 45_000, summary, env).catch(() => {});
    return { status: "REGIME_PAUSED", summary };
  }

  // 6. Deterministic M1 S/R Retest or Completed Reversal signal on latest closed bar
  const signalMode =
    regime.regime === "BREAKOUT_MOMENTUM" ? "TREND_BREAKOUT" : "RANGE_MEAN_REVERSION";
  const isReEntry = reconciled.positions.some((p) => p.symbol === session.symbol);
  const signal = evaluateDeterministicM1Signal(candles, signalMode, { isReEntry, atr });
  const latestBar = candles[candles.length - 1];

  if (!signal) {
    const summary = `Scanned ${session.symbol} (${regime.regime}, ADX~${adx.toFixed(0)}, ATR ${atr.toFixed(spec.digits)}): no entry trigger on closed bar.`;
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
    await acquireOrRenewTickwireLease(pool, workerId, 45_000, summary, env).catch(() => {});
    return { status: "NO_SIGNAL", summary };
  }

  // 7. Compute hard SL from live bid/ask + broker-spec-aligned volume (no artificial 0.05 cap), reserve intent BEFORE sending
  const slDist = Math.max(spreadPrice * 5, atr * 1.8, spec.point * Math.max(spec.stopsLevel + 200, 500));
  const entryPrice = priceRes.ok
    ? signal.side === "BUY"
      ? priceRes.price.ask
      : priceRes.price.bid
    : latestBar.close;
  const stopLoss = roundToDigits(signal.side === "BUY" ? entryPrice - slDist : entryPrice + slDist, spec.digits);
  const requestedLot = Math.max(spec.minVolume, Math.min(spec.maxVolume, session.maxLotSize || spec.minVolume));
  const volume = Math.max(
    spec.minVolume,
    Math.round(requestedLot / spec.volumeStep) * spec.volumeStep,
  );
  const roundedVolume = Math.round(volume * 100) / 100;
  const idempotencyKey = `cb-entry-${session.symbol}-${latestBar.time}-${signal.side}`;
  const orderPayload = {
    actionType: signal.side === "BUY" ? "ORDER_TYPE_BUY" : "ORDER_TYPE_SELL",
    symbol: session.symbol,
    volume: roundedVolume,
    stopLoss,
    comment: "COYN BOOSTER DEMO",
  };

  const decision = await reserveTickwireIntent(pool, idempotencyKey, hashTradeIntent(orderPayload), { env });
  if (decision !== "RESERVED") {
    const summary = `Skipped duplicate/blocked bar intent (${decision}) on ${session.symbol}.`;
    await acquireOrRenewTickwireLease(pool, workerId, 45_000, summary, env).catch(() => {});
    return { status: "ORDER_BLOCKED", summary };
  }

  const basketFloatingLossUsd = reconciled.positions.reduce((acc, p) => acc + (p.profit < 0 ? Math.abs(p.profit) : 0), 0);
  const outcome = await submitDemoOrder(
    env,
    {
      idempotencyKey,
      symbol: session.symbol,
      side: signal.side,
      volume: roundedVolume,
      stopLoss,
      comment: "COYN BOOSTER DEMO",
      accepted: true,
      preTrade: {
        riskMode: session.riskMode,
        vault: vaultEval,
        regime,
        openPositionCount: reconciled.positions.length,
        baseLotSize: roundedVolume,
        requestedLotSize: roundedVolume,
        proposedStopLossPrice: stopLoss,
        entryPrice,
        side: signal.side,
        estimatedTradeRiskUsd: Math.max(0.01, acct.balance * 0.004),
        currentBasketFloatingLossUsd: basketFloatingLossUsd,
        killSwitchActive: session.killSwitchActive,
      },
    },
    fetcher,
  );

  await finalizeTickwireIntent(pool, idempotencyKey, outcome.status, outcome.brokerOrderId ?? null, env);
  const summary = `${signal.reason} ${outcome.message}`;

  await updateTickwireSession(
    pool,
    "worker",
    () => ({
      startingBalance,
      highWaterMark: vaultEval.state.highWaterMarkBalance,
      protectedProfitFloor: vaultEval.state.protectedProfitFloor,
      unknownReconcileRequired: outcome.unknownReconcileRequired ? true : undefined,
      running: outcome.unknownReconcileRequired ? false : true,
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
  await acquireOrRenewTickwireLease(pool, workerId, 45_000, summary, env).catch(() => {});

  return {
    status: outcome.ok ? "ORDER_SUBMITTED" : "ORDER_BLOCKED",
    summary,
  };
}

/**
 * Starts the in-process 15-second Tickwire worker loop on the always-on Render Node server.
 * Safe to call multiple times (singleton per process).
 */
export function ensureTickwireWorkerLoop(
  pool: pg.Pool,
  env: Record<string, string | undefined> = process.env,
): void {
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
      .then(() => runTickwireWorkerCycle(pool, env, PROCESS_WORKER_ID))
      .catch(() => {
        // Never crash the Render web server on transient Tickwire/DB errors
      })
      .finally(() => {
        cycleInFlight = false;
      });
  }, 15_000);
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
