import {
  createProfitVaultState,
  evaluateProfitVault,
  evaluateTwoStageTrail,
  type ProfitVaultConfig,
  type ProfitVaultState,
  type TrailStage,
  type VaultEvaluation,
} from "./profit-vault";
import {
  evaluateMarketRegime,
  type RegimeDecision,
} from "./regime-gatekeeper";
import {
  evaluatePreTradeHook,
  RISK_MODE_POLICIES,
  type PreTradeHookResult,
  type RiskMode,
} from "./pre-trade-hook";

export type SandboxScenario =
  | "NORMAL_RANGE"
  | "BREAKOUT_SPIKE"
  | "SPREAD_SPIKE_PAUSE"
  | "PROFIT_FLOOR_TEST"
  | "DAILY_DRAWDOWN_TEST";

export interface SandboxPosition {
  id: string;
  symbol: string;
  side: "BUY" | "SELL";
  lotSize: number;
  entryPrice: number;
  currentPrice: number;
  initialStopLoss: number;
  stopLoss: number;
  takeProfit: number;
  trailStage: TrailStage;
  floatingPnl: number;
  openedAtTick: number;
}

export interface SandboxLogEntry {
  id: string;
  tick: number;
  timestampIso: string;
  kind: "ENTRY" | "TRAIL" | "CLOSE" | "BASKET_CLOSE" | "VAULT" | "GATE" | "SYSTEM";
  message: string;
}

export interface SandboxEngineState {
  running: boolean;
  killSwitchActive: boolean;
  symbol: string;
  riskMode: RiskMode;
  scenario: SandboxScenario;
  tickCount: number;
  timestampMs: number;
  price: number;
  spreadPoints: number;
  atr: number;
  adx: number;
  baseLotSize: number;
  vaultConfig: ProfitVaultConfig;
  vault: ProfitVaultState;
  lastVaultEval: VaultEvaluation;
  lastRegime: RegimeDecision;
  lastPreTrade: PreTradeHookResult;
  positions: SandboxPosition[];
  closedTrades: number;
  winningTrades: number;
  logs: SandboxLogEntry[];
}

interface SymbolSpec {
  startPrice: number;
  pointSize: number;
  dollarPerPointPerLot: number;
  baseAtr: number;
  normalSpreadPoints: number;
  maxSpreadPoints: number;
}

export const SANDBOX_SYMBOL_SPECS: Record<string, SymbolSpec> = {
  XAUUSD: {
    startPrice: 3592.5,
    pointSize: 0.01,
    dollarPerPointPerLot: 1.0, // 0.01 lot -> $0.01 per $0.01 move ($1 per $1 move)
    baseAtr: 1.8,
    normalSpreadPoints: 22,
    maxSpreadPoints: 45,
  },
  BTCUSD: {
    startPrice: 94250.0,
    pointSize: 1.0,
    dollarPerPointPerLot: 1.0,
    baseAtr: 120.0,
    normalSpreadPoints: 28,
    maxSpreadPoints: 60,
  },
  EURUSD: {
    startPrice: 1.085,
    pointSize: 0.0001,
    dollarPerPointPerLot: 10.0,
    baseAtr: 0.0012,
    normalSpreadPoints: 10,
    maxSpreadPoints: 25,
  },
  NAS100: {
    startPrice: 21420.0,
    pointSize: 0.1,
    dollarPerPointPerLot: 1.0,
    baseAtr: 28.0,
    normalSpreadPoints: 18,
    maxSpreadPoints: 40,
  },
};

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

function roundPrice(v: number, pointSize: number): number {
  const decimals = pointSize < 0.001 ? 5 : pointSize < 0.1 ? 2 : 1;
  const factor = 10 ** decimals;
  return Math.round(v * factor) / factor;
}

function getSpec(symbol: string): SymbolSpec {
  return SANDBOX_SYMBOL_SPECS[symbol] ?? SANDBOX_SYMBOL_SPECS.XAUUSD;
}

function positionPnl(pos: SandboxPosition, price: number, spec: SymbolSpec): number {
  const delta = pos.side === "BUY" ? price - pos.entryPrice : pos.entryPrice - price;
  const points = delta / spec.pointSize;
  return round2(points * spec.dollarPerPointPerLot * pos.lotSize);
}

function appendLog(
  logs: SandboxLogEntry[],
  tick: number,
  timestampMs: number,
  kind: SandboxLogEntry["kind"],
  message: string,
): SandboxLogEntry[] {
  const entry: SandboxLogEntry = {
    id: `${tick}-${logs.length}-${kind}`,
    tick,
    timestampIso: new Date(timestampMs).toISOString(),
    kind,
    message,
  };
  return [entry, ...logs].slice(0, 60);
}

export function createSandboxState(options?: {
  symbol?: string;
  startingBalance?: number;
  riskMode?: RiskMode;
  scenario?: SandboxScenario;
  profitLockRatio?: number;
  dailyMaxDrawdownPct?: number;
  timestampMs?: number;
}): SandboxEngineState {
  const symbol = options?.symbol ?? "XAUUSD";
  const spec = getSpec(symbol);
  const startingBalance = options?.startingBalance ?? 1000;
  const riskMode: RiskMode = options?.riskMode ?? "LOW_RISK";
  const scenario: SandboxScenario = options?.scenario ?? "BREAKOUT_SPIKE";
  // Default to 13:00 UTC (15:00 SAST — London-New York overlap)
  const timestampMs = options?.timestampMs ?? Date.UTC(2026, 11, 23, 13, 0, 0);
  const vaultConfig: ProfitVaultConfig = {
    profitLockRatio: options?.profitLockRatio ?? 0.6,
    dailyMaxDrawdownPct: options?.dailyMaxDrawdownPct ?? 0.03,
  };
  const vault = createProfitVaultState(startingBalance, vaultConfig);
  const lastVaultEval = evaluateProfitVault(vault, startingBalance, 0, timestampMs, vaultConfig);
  const lastRegime = evaluateMarketRegime({
    spreadPoints: spec.normalSpreadPoints,
    maxSpreadPoints: spec.maxSpreadPoints,
    atr: spec.baseAtr,
    baselineAtr: spec.baseAtr,
    adx: scenario === "NORMAL_RANGE" ? 18 : 31,
    timestampUtcMs: timestampMs,
    enforceSessionWindow: true,
  });

  return {
    running: false,
    killSwitchActive: false,
    symbol,
    riskMode,
    scenario,
    tickCount: 0,
    timestampMs,
    price: spec.startPrice,
    spreadPoints: spec.normalSpreadPoints,
    atr: spec.baseAtr,
    adx: scenario === "NORMAL_RANGE" ? 18 : 31,
    baseLotSize: 0.02,
    vaultConfig,
    vault,
    lastVaultEval,
    lastRegime,
    lastPreTrade: {
      decision: "hold",
      code: "BOT_STOPPED",
      reason: "Press Start Bot to run the deterministic sandbox engine.",
    },
    positions: [],
    closedTrades: 0,
    winningTrades: 0,
    logs: [
      {
        id: "init-0",
        tick: 0,
        timestampIso: new Date(timestampMs).toISOString(),
        kind: "SYSTEM",
        message: `Sandbox ready on ${symbol} ($${startingBalance.toFixed(2)}). No broker orders are sent.`,
      },
    ],
  };
}

export function flattenAllSandboxPositions(
  state: SandboxEngineState,
  reason: string,
  activateKillSwitch = false,
): SandboxEngineState {
  const spec = getSpec(state.symbol);
  let closedBalance = state.vault.closedBalance;
  let closedTrades = state.closedTrades;
  let winningTrades = state.winningTrades;
  let totalRealized = 0;

  for (const pos of state.positions) {
    const pnl = positionPnl(pos, state.price, spec);
    totalRealized += pnl;
    closedBalance = round2(closedBalance + pnl);
    closedTrades += 1;
    if (pnl > 0) winningTrades += 1;
  }

  const lastVaultEval = evaluateProfitVault(
    state.vault,
    closedBalance,
    0,
    state.timestampMs,
    state.vaultConfig,
  );

  const logs = appendLog(
    state.logs,
    state.tickCount,
    state.timestampMs,
    activateKillSwitch ? "VAULT" : "CLOSE",
    state.positions.length > 0
      ? `Flattened ${state.positions.length} position(s) (${totalRealized >= 0 ? "+" : ""}$${totalRealized.toFixed(2)}) — ${reason}`
      : `Flatten All triggered — ${reason}`,
  );

  return {
    ...state,
    running: false,
    killSwitchActive: activateKillSwitch ? true : state.killSwitchActive,
    positions: [],
    closedTrades,
    winningTrades,
    vault: lastVaultEval.state,
    lastVaultEval,
    logs,
  };
}

/**
 * Advances the deterministic sandbox engine by one tick (1 second).
 * Exercises Regime Gatekeeper -> Profit Vault -> Two-Stage Trailing -> Basket Close -> Pre-Trade Hook.
 */
export function stepSandboxEngine(prev: SandboxEngineState): SandboxEngineState {
  const spec = getSpec(prev.symbol);
  const tick = prev.tickCount + 1;
  const timestampMs = prev.timestampMs + 1000;
  let logs = prev.logs;

  // Deterministic scenario price/spread/volatility generator
  let deltaAtr = 0;
  let spreadPoints = spec.normalSpreadPoints;
  let atr = spec.baseAtr;
  let adx = 29;

  if (prev.scenario === "NORMAL_RANGE") {
    adx = 18;
    deltaAtr = Math.sin(tick * 0.7) * 0.35;
  } else if (prev.scenario === "BREAKOUT_SPIKE") {
    adx = 34;
    // Strong impulse up, brief pullback to exercise Stage 1 + Stage 2 trailing, then continuation
    const phase = tick % 14;
    deltaAtr = phase < 7 ? 0.38 : phase < 10 ? -0.22 : 0.3;
  } else if (prev.scenario === "SPREAD_SPIKE_PAUSE") {
    adx = 30;
    spreadPoints = tick % 6 < 4 ? spec.maxSpreadPoints + 25 : spec.normalSpreadPoints;
    atr = tick % 6 < 4 ? spec.baseAtr * 3.1 : spec.baseAtr;
    deltaAtr = (tick % 2 === 0 ? 1 : -1) * 0.45;
  } else if (prev.scenario === "PROFIT_FLOOR_TEST") {
    adx = 33;
    // Rally first to lock a High-Water Mark peak, then sharp reversal to test Protected Profit Floor trigger
    deltaAtr = tick <= 12 ? 0.55 : -0.65;
  } else if (prev.scenario === "DAILY_DRAWDOWN_TEST") {
    adx = 31;
    // Steady adverse drop against long entries to trigger Daily Max Drawdown Kill-Switch
    deltaAtr = -0.85;
  }

  const nextPrice = roundPrice(Math.max(spec.pointSize * 10, prev.price + deltaAtr * spec.baseAtr), spec.pointSize);
  const spreadPrice = spreadPoints * spec.pointSize;

  // 1. Update open positions, run Two-Stage Trailing Protection, and check SL/TP hits
  let closedBalance = prev.vault.closedBalance;
  let closedTrades = prev.closedTrades;
  let winningTrades = prev.winningTrades;
  const surviving: SandboxPosition[] = [];

  for (const pos of prev.positions) {
    const updatedPos: SandboxPosition = {
      ...pos,
      currentPrice: nextPrice,
      floatingPnl: positionPnl(pos, nextPrice, spec),
    };

    const trail = evaluateTwoStageTrail({
      side: updatedPos.side,
      entryPrice: updatedPos.entryPrice,
      currentPrice: nextPrice,
      currentStopLoss: updatedPos.stopLoss,
      spreadPrice,
      atrPrice: atr,
      breakevenBufferPrice: atr * 0.25,
      breakevenLockOffsetPrice: spec.pointSize * 5,
      trailActivationPrice: atr * 0.9,
      atrTrailMultiplier: 0.55,
      minTrailDistancePrice: Math.max(spreadPrice * 1.5, atr * 0.35),
    });

    if (trail.moved) {
      updatedPos.stopLoss = trail.nextStopLoss;
      updatedPos.trailStage = trail.stage;
      logs = appendLog(
        logs,
        tick,
        timestampMs,
        "TRAIL",
        `${updatedPos.id} ${trail.stage === "BREAKEVEN_LOCK" ? "Stage 1 Breakeven" : "Stage 2 Dynamic Trail"} → SL ${updatedPos.stopLoss}`,
      );
    }

    const hitSl =
      updatedPos.side === "BUY" ? nextPrice <= updatedPos.stopLoss : nextPrice >= updatedPos.stopLoss;
    const hitTp =
      updatedPos.side === "BUY" ? nextPrice >= updatedPos.takeProfit : nextPrice <= updatedPos.takeProfit;

    if (hitSl || hitTp) {
      const exitPrice = hitSl ? updatedPos.stopLoss : updatedPos.takeProfit;
      const realized = positionPnl(updatedPos, exitPrice, spec);
      closedBalance = round2(closedBalance + realized);
      closedTrades += 1;
      if (realized > 0) winningTrades += 1;
      logs = appendLog(
        logs,
        tick,
        timestampMs,
        "CLOSE",
        `${updatedPos.id} closed by ${hitTp ? "TP" : updatedPos.trailStage !== "INITIAL" ? "Trailing SL" : "Initial SL"} (${realized >= 0 ? "+" : ""}$${realized.toFixed(2)})`,
      );
    } else {
      surviving.push(updatedPos);
    }
  }

  // 2. High-Risk Rapid Basket profit take OR hard per-basket max loss stop-out
  let positions = surviving;
  const policy = RISK_MODE_POLICIES[prev.riskMode];
  const basketPnl = round2(positions.reduce((sum, p) => sum + p.floatingPnl, 0));

  if (prev.riskMode === "HIGH_RISK_BASKET" && positions.length >= 2) {
    const rapidTargetUsd = round2(Math.max(2.5, prev.vault.startingBalance * 0.0045));
    const maxBasketLossUsd = round2(prev.vault.startingBalance * policy.maxBasketLossPct);

    if (basketPnl >= rapidTargetUsd) {
      closedBalance = round2(closedBalance + basketPnl);
      closedTrades += positions.length;
      winningTrades += positions.length;
      logs = appendLog(
        logs,
        tick,
        timestampMs,
        "BASKET_CLOSE",
        `Rapid basket close (${positions.length} legs) locked +$${basketPnl.toFixed(2)}`,
      );
      positions = [];
    } else if (basketPnl <= -maxBasketLossUsd) {
      closedBalance = round2(closedBalance + basketPnl);
      closedTrades += positions.length;
      logs = appendLog(
        logs,
        tick,
        timestampMs,
        "VAULT",
        `Hard basket equity stop-out flattened ${positions.length} legs ($${basketPnl.toFixed(2)})`,
      );
      positions = [];
    }
  }

  // 3. Hard-coded Profit Vault check (High-Water Mark floor + Daily Max Drawdown kill-switch)
  const floatingPnl = round2(positions.reduce((sum, p) => sum + p.floatingPnl, 0));
  const vaultEval = evaluateProfitVault(
    prev.vault,
    closedBalance,
    floatingPnl,
    timestampMs,
    prev.vaultConfig,
  );

  let running = prev.running;
  let killSwitchActive = prev.killSwitchActive;

  if (vaultEval.action === "FLATTEN_AND_STOP" || vaultEval.action === "FLATTEN_AND_LOCK_DAY") {
    if (positions.length > 0) {
      closedBalance = round2(closedBalance + floatingPnl);
      closedTrades += positions.length;
      positions = [];
    }
    running = false;
    killSwitchActive = true;
    const afterFlatten = evaluateProfitVault(
      vaultEval.state,
      closedBalance,
      0,
      timestampMs,
      prev.vaultConfig,
    );
    logs = appendLog(
      logs,
      tick,
      timestampMs,
      "VAULT",
      vaultEval.reason === "PROFIT_FLOOR_HIT"
        ? `Protected Profit Floor ($${afterFlatten.state.protectedProfitFloor.toFixed(2)}) hit — auto-flattened and stopped.`
        : `Daily Max Drawdown limit hit — auto-flattened and locked until ${afterFlatten.state.dailyLockedUntilUtcDay}.`,
    );
    return {
      ...prev,
      running,
      killSwitchActive,
      tickCount: tick,
      timestampMs,
      price: nextPrice,
      spreadPoints,
      atr,
      adx,
      positions,
      closedTrades,
      winningTrades,
      vault: afterFlatten.state,
      lastVaultEval: afterFlatten,
      logs,
    };
  }

  // 4. Regime Gatekeeper
  const regime = evaluateMarketRegime({
    spreadPoints,
    maxSpreadPoints: spec.maxSpreadPoints,
    atr,
    baselineAtr: spec.baseAtr,
    adx,
    timestampUtcMs: timestampMs,
    enforceSessionWindow: true,
  });

  // 5. Fail-Closed Pre-Trade Hook + Entry Execution
  let lastPreTrade = prev.lastPreTrade;

  if (running && !killSwitchActive) {
    const side: "BUY" | "SELL" =
      regime.recommendedStrategy === "MEAN_REVERSION_SWEEP" && deltaAtr > 0 ? "SELL" : "BUY";
    const slDistance = Math.max(atr * 1.1, spreadPrice * 2);
    const tpDistance =
      prev.riskMode === "HIGH_RISK_BASKET" ? slDistance * 1.6 : slDistance * 1.8;
    const proposedSl = roundPrice(
      side === "BUY" ? nextPrice - slDistance : nextPrice + slDistance,
      spec.pointSize,
    );
    const proposedTp = roundPrice(
      side === "BUY" ? nextPrice + tpDistance : nextPrice - tpDistance,
      spec.pointSize,
    );

    const requestedLot =
      prev.riskMode === "HIGH_RISK_BASKET"
        ? round2(Math.min(prev.baseLotSize * 1.25, prev.baseLotSize * (1 + positions.length * 0.08)))
        : prev.baseLotSize;

    const estimatedRiskUsd = round2((slDistance / spec.pointSize) * spec.dollarPerPointPerLot * requestedLot);
    const currentBasketFloatingLossUsd = Math.max(0, -floatingPnl);

    lastPreTrade = evaluatePreTradeHook({
      riskMode: prev.riskMode,
      vault: vaultEval,
      regime,
      openPositionCount: positions.length,
      baseLotSize: prev.baseLotSize,
      requestedLotSize: requestedLot,
      proposedStopLossPrice: proposedSl,
      entryPrice: nextPrice,
      side,
      estimatedTradeRiskUsd: estimatedRiskUsd,
      currentBasketFloatingLossUsd,
      killSwitchActive,
    });

    const entryCadence = prev.riskMode === "HIGH_RISK_BASKET" ? 2 : 4;
    if (lastPreTrade.decision === "allow" && tick % entryCadence === 1) {
      const posId = `${prev.symbol}-${tick}`;
      positions = [
        ...positions,
        {
          id: posId,
          symbol: prev.symbol,
          side,
          lotSize: requestedLot,
          entryPrice: nextPrice,
          currentPrice: nextPrice,
          initialStopLoss: proposedSl,
          stopLoss: proposedSl,
          takeProfit: proposedTp,
          trailStage: "INITIAL",
          floatingPnl: 0,
          openedAtTick: tick,
        },
      ];
      logs = appendLog(
        logs,
        tick,
        timestampMs,
        "ENTRY",
        `${posId} ${side} ${requestedLot.toFixed(2)} @ ${nextPrice} (SL ${proposedSl}, TP ${proposedTp}) [${regime.recommendedStrategy}]`,
      );
    } else if (lastPreTrade.decision !== "allow" && prev.lastPreTrade.code !== lastPreTrade.code) {
      logs = appendLog(
        logs,
        tick,
        timestampMs,
        "GATE",
        `Pre-Trade ${lastPreTrade.decision.toUpperCase()}: ${lastPreTrade.reason}`,
      );
    }
  }

  return {
    ...prev,
    running,
    killSwitchActive,
    tickCount: tick,
    timestampMs,
    price: nextPrice,
    spreadPoints,
    atr,
    adx,
    positions,
    closedTrades,
    winningTrades,
    vault: vaultEval.state,
    lastVaultEval: vaultEval,
    lastRegime: regime,
    lastPreTrade,
    logs,
  };
}
