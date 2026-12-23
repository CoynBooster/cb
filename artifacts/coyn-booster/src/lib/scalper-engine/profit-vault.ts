export interface ProfitVaultConfig {
  /** Fraction of realized net peak profit above startingBalance locked as untouchable floor (0.50 - 0.70). */
  profitLockRatio: number;
  /** Maximum combined closed + floating loss as a fraction of startingBalance before locking until next UTC day. */
  dailyMaxDrawdownPct: number;
}

export interface ProfitVaultState {
  startingBalance: number;
  closedBalance: number;
  highWaterMarkBalance: number;
  protectedProfitFloor: number;
  dailyLossFloor: number;
  dailyLockedUntilUtcDay: string | null;
  vaultTriggeredReason: "PROFIT_FLOOR_HIT" | "DAILY_DRAWDOWN_LIMIT" | null;
}

export interface VaultEvaluation {
  action: "CONTINUE" | "FLATTEN_AND_STOP" | "FLATTEN_AND_LOCK_DAY";
  reason: "OK" | "PROFIT_FLOOR_HIT" | "DAILY_DRAWDOWN_LIMIT" | "DAILY_LOCK_ACTIVE";
  state: ProfitVaultState;
  floatingEquity: number;
  lockedProfitAmount: number;
  headroomAboveFloor: number;
}

export type TrailStage = "INITIAL" | "BREAKEVEN_LOCK" | "DYNAMIC_TRAIL";

export interface TwoStageTrailInput {
  side: "BUY" | "SELL";
  entryPrice: number;
  currentPrice: number;
  currentStopLoss: number;
  spreadPrice: number;
  atrPrice: number;
  /** Extra buffer past spread before Stage 1 breakeven lock triggers. */
  breakevenBufferPrice: number;
  /** Small positive lock beyond entry price once Stage 1 triggers. */
  breakevenLockOffsetPrice: number;
  /** Favorable price move required to enter Stage 2 dynamic trail. */
  trailActivationPrice: number;
  /** ATR multiplier for Stage 2 trailing distance. */
  atrTrailMultiplier: number;
  /** Minimum step/distance for Stage 2 trail so 1-second noise does not stop out early. */
  minTrailDistancePrice: number;
}

export interface TwoStageTrailResult {
  stage: TrailStage;
  nextStopLoss: number;
  moved: boolean;
  reason: string;
}

export const DEFAULT_PROFIT_VAULT_CONFIG: ProfitVaultConfig = {
  profitLockRatio: 0.6,
  dailyMaxDrawdownPct: 0.03,
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

function roundPrice(value: number): number {
  return Math.round(value * 100000) / 100000;
}

export function utcDayKey(timestampMs: number): string {
  return new Date(timestampMs).toISOString().slice(0, 10);
}

export function normalizeVaultConfig(config?: Partial<ProfitVaultConfig>): ProfitVaultConfig {
  const ratio = Number.isFinite(config?.profitLockRatio)
    ? clamp(config!.profitLockRatio!, 0.5, 0.7)
    : DEFAULT_PROFIT_VAULT_CONFIG.profitLockRatio;
  const dailyMaxDrawdownPct = Number.isFinite(config?.dailyMaxDrawdownPct)
    ? clamp(config!.dailyMaxDrawdownPct!, 0.005, 0.2)
    : DEFAULT_PROFIT_VAULT_CONFIG.dailyMaxDrawdownPct;
  return { profitLockRatio: ratio, dailyMaxDrawdownPct };
}

export function createProfitVaultState(
  startingBalance: number,
  config?: Partial<ProfitVaultConfig>,
): ProfitVaultState {
  const safeStart = Math.max(1, roundMoney(startingBalance));
  const cfg = normalizeVaultConfig(config);
  return {
    startingBalance: safeStart,
    closedBalance: safeStart,
    highWaterMarkBalance: safeStart,
    protectedProfitFloor: safeStart,
    dailyLossFloor: roundMoney(safeStart * (1 - cfg.dailyMaxDrawdownPct)),
    dailyLockedUntilUtcDay: null,
    vaultTriggeredReason: null,
  };
}

/**
 * Hard-coded Profit Vault evaluation. Cannot be overridden by strategy signals.
 * Updates High-Water Mark on new closed-balance peaks and enforces both the
 * untouchable Protected Profit Floor and the Daily Max Drawdown kill-switch.
 */
export function evaluateProfitVault(
  prev: ProfitVaultState,
  closedBalance: number,
  floatingPnl: number,
  timestampMs: number,
  rawConfig?: Partial<ProfitVaultConfig>,
): VaultEvaluation {
  const cfg = normalizeVaultConfig(rawConfig);
  const today = utcDayKey(timestampMs);
  const safeClosed = roundMoney(closedBalance);
  const floatingEquity = roundMoney(safeClosed + floatingPnl);

  const highWaterMarkBalance = Math.max(prev.highWaterMarkBalance, safeClosed);
  const realizedPeakProfit = Math.max(0, highWaterMarkBalance - prev.startingBalance);
  const lockedProfitAmount = roundMoney(realizedPeakProfit * cfg.profitLockRatio);
  const protectedProfitFloor = roundMoney(prev.startingBalance + lockedProfitAmount);
  const dailyLossFloor = roundMoney(prev.startingBalance * (1 - cfg.dailyMaxDrawdownPct));

  const nextState: ProfitVaultState = {
    ...prev,
    closedBalance: safeClosed,
    highWaterMarkBalance,
    protectedProfitFloor,
    dailyLossFloor,
  };

  if (prev.dailyLockedUntilUtcDay && today < prev.dailyLockedUntilUtcDay) {
    return {
      action: "FLATTEN_AND_LOCK_DAY",
      reason: "DAILY_LOCK_ACTIVE",
      state: nextState,
      floatingEquity,
      lockedProfitAmount,
      headroomAboveFloor: roundMoney(floatingEquity - protectedProfitFloor),
    };
  }

  // Clear expired lock on a new UTC trading day.
  if (prev.dailyLockedUntilUtcDay && today >= prev.dailyLockedUntilUtcDay) {
    nextState.dailyLockedUntilUtcDay = null;
    nextState.vaultTriggeredReason = null;
  }

  if (floatingEquity <= dailyLossFloor) {
    const nextDayMs = Date.UTC(
      new Date(timestampMs).getUTCFullYear(),
      new Date(timestampMs).getUTCMonth(),
      new Date(timestampMs).getUTCDate() + 1,
    );
    nextState.dailyLockedUntilUtcDay = utcDayKey(nextDayMs);
    nextState.vaultTriggeredReason = "DAILY_DRAWDOWN_LIMIT";
    return {
      action: "FLATTEN_AND_LOCK_DAY",
      reason: "DAILY_DRAWDOWN_LIMIT",
      state: nextState,
      floatingEquity,
      lockedProfitAmount,
      headroomAboveFloor: roundMoney(floatingEquity - protectedProfitFloor),
    };
  }

  if (lockedProfitAmount > 0 && floatingEquity <= protectedProfitFloor) {
    nextState.vaultTriggeredReason = "PROFIT_FLOOR_HIT";
    return {
      action: "FLATTEN_AND_STOP",
      reason: "PROFIT_FLOOR_HIT",
      state: nextState,
      floatingEquity,
      lockedProfitAmount,
      headroomAboveFloor: roundMoney(floatingEquity - protectedProfitFloor),
    };
  }

  return {
    action: "CONTINUE",
    reason: "OK",
    state: nextState,
    floatingEquity,
    lockedProfitAmount,
    headroomAboveFloor: roundMoney(floatingEquity - protectedProfitFloor),
  };
}

/**
 * Two-Stage Trailing Protection:
 * - Stage 1 (Breakeven Lock): once move clears spread + buffer, moves hard SL to breakeven + lock offset.
 * - Stage 2 (Dynamic Trail): once move clears trailActivationPrice, trails behind price by max(ATR * mult, minStep).
 * Strictly monotonic: never loosens an existing stop loss.
 */
export function evaluateTwoStageTrail(input: TwoStageTrailInput): TwoStageTrailResult {
  const favorableMove =
    input.side === "BUY"
      ? input.currentPrice - input.entryPrice
      : input.entryPrice - input.currentPrice;

  const currentSl = roundPrice(input.currentStopLoss);

  if (!Number.isFinite(favorableMove) || favorableMove <= 0) {
    return {
      stage: "INITIAL",
      nextStopLoss: currentSl,
      moved: false,
      reason: "Price has not moved into profit.",
    };
  }

  const stage1Threshold = Math.max(0, input.spreadPrice) + Math.max(0, input.breakevenBufferPrice);
  const stage2Threshold = Math.max(stage1Threshold, input.trailActivationPrice);

  let stage: TrailStage = "INITIAL";
  let candidateSl = currentSl;
  let reason = "Initial hard stop active.";

  if (favorableMove >= stage2Threshold) {
    stage = "DYNAMIC_TRAIL";
    const trailDistance = Math.max(
      Math.max(0, input.atrPrice) * Math.max(0.25, input.atrTrailMultiplier),
      Math.max(0, input.minTrailDistancePrice),
    );
    candidateSl =
      input.side === "BUY"
        ? roundPrice(input.currentPrice - trailDistance)
        : roundPrice(input.currentPrice + trailDistance);
    // Guarantee Stage 2 never sits worse than Stage 1 breakeven floor.
    const breakevenFloor =
      input.side === "BUY"
        ? roundPrice(input.entryPrice + Math.max(0, input.breakevenLockOffsetPrice))
        : roundPrice(input.entryPrice - Math.max(0, input.breakevenLockOffsetPrice));
    candidateSl =
      input.side === "BUY"
        ? Math.max(candidateSl, breakevenFloor)
        : Math.min(candidateSl, breakevenFloor);
    reason = "Stage 2 dynamic ATR/step trail active.";
  } else if (favorableMove >= stage1Threshold) {
    stage = "BREAKEVEN_LOCK";
    candidateSl =
      input.side === "BUY"
        ? roundPrice(input.entryPrice + Math.max(0, input.breakevenLockOffsetPrice))
        : roundPrice(input.entryPrice - Math.max(0, input.breakevenLockOffsetPrice));
    reason = "Stage 1 breakeven lock cleared spread + buffer.";
  }

  // Strictly monotonic tightening: BUY SL only moves UP; SELL SL only moves DOWN.
  const nextStopLoss =
    input.side === "BUY" ? Math.max(currentSl, candidateSl) : Math.min(currentSl, candidateSl);
  const moved =
    input.side === "BUY" ? nextStopLoss > currentSl + 1e-8 : nextStopLoss < currentSl - 1e-8;

  return {
    stage,
    nextStopLoss: roundPrice(nextStopLoss),
    moved,
    reason: moved ? reason : `${reason} Existing stop is already tighter or unchanged.`,
  };
}
