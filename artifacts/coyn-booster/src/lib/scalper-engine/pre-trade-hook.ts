import type { VaultEvaluation } from "./profit-vault";
/** Deterministic pre-entry gate state (spread/session/risk filter), not a strategy decision. */
export interface PreTradeRegimeState {
  allowNewEntries: boolean;
  regime: string;
  reason: string;
  engineLabel: string;
}

export type RiskMode = "LOW_RISK" | "HIGH_RISK_BASKET";
export type PreTradeDecision = "allow" | "deny" | "hold";

export interface RiskModePolicy {
  mode: RiskMode;
  label: string;
  maxConcurrentPositions: number;
  maxRiskPerTradePct: number;
  maxLotMultiplier: number;
  maxBasketLossPct: number;
  requireHardInitialStopLoss: true;
  allowBasketStacking: boolean;
}

export const RISK_MODE_POLICIES: Record<RiskMode, RiskModePolicy> = {
  LOW_RISK: {
    mode: "LOW_RISK",
    label: "Low-Risk Mode",
    maxConcurrentPositions: 2,
    maxRiskPerTradePct: 0.005, // 0.50% max per trade
    maxLotMultiplier: 1.0, // No lot stacking or martingale
    maxBasketLossPct: 0.01,
    requireHardInitialStopLoss: true,
    allowBasketStacking: false,
  },
  HIGH_RISK_BASKET: {
    mode: "HIGH_RISK_BASKET",
    label: "High-Risk Controlled Rapid Basket",
    maxConcurrentPositions: 6, // Hard cap on simultaneous stacked legs
    maxRiskPerTradePct: 0.01,
    maxLotMultiplier: 1.5, // Hard cap — no unbounded martingale
    maxBasketLossPct: 0.02, // Hard per-basket equity stop-out before broker stop-out
    requireHardInitialStopLoss: true,
    allowBasketStacking: true,
  },
};

export interface PreTradeCheckInput {
  riskMode: RiskMode;
  vault: VaultEvaluation;
  regime: PreTradeRegimeState;
  openPositionCount: number;
  baseLotSize: number;
  requestedLotSize: number;
  proposedStopLossPrice: number | null | undefined;
  entryPrice: number;
  side: "BUY" | "SELL";
  estimatedTradeRiskUsd: number;
  currentBasketFloatingLossUsd: number;
  killSwitchActive: boolean;
  /** Admin order limit. Infinity when the limit is OFF. Defaults to the risk-mode cap. */
  maxOpenPositions?: number;
  /** Optional Admin testing override for max open positions (up to 200) when local restrictions are OFF. */
  maxPositionsOverride?: number;
  /** When true, skips local per-trade/basket risk percentage caps while keeping mandatory Stop Loss and broker rules. */
  bypassLotRiskCaps?: boolean;
  /** Optional Admin policy per-trade stop-loss risk cap (fraction of equity). */
  maxRiskPerTradePctOverride?: number;
  /** Optional Admin policy basket floating-loss cap (fraction of equity). */
  maxBasketLossPctOverride?: number;
}

export interface PreTradeHookResult {
  decision: PreTradeDecision;
  code: string;
  reason: string;
}

/**
 * Fail-closed Pre-Trade Hook.
 * Any missing value, vault breach, kill switch, regime pause, or risk-rail violation
 * blocks the trade with an explicit `deny` or `hold` code.
 */
export function evaluatePreTradeHook(input: PreTradeCheckInput): PreTradeHookResult {
  const policy = RISK_MODE_POLICIES[input.riskMode];
  if (!policy) {
    return { decision: "deny", code: "UNKNOWN_RISK_MODE", reason: "Unrecognized risk mode (fail-closed)." };
  }

  if (input.killSwitchActive) {
    return { decision: "deny", code: "KILL_SWITCH_ACTIVE", reason: "Emergency kill switch is active." };
  }

  if (input.vault.action !== "CONTINUE") {
    return {
      decision: "deny",
      code: input.vault.reason,
      reason: `Profit Vault blocked new entries (${input.vault.reason}).`,
    };
  }

  if (!input.regime.allowNewEntries) {
    return {
      decision: "hold",
      code: input.regime.regime,
      reason: input.regime.reason,
    };
  }

  if (
    !Number.isFinite(input.entryPrice) ||
    input.entryPrice <= 0 ||
    !Number.isFinite(input.requestedLotSize) ||
    input.requestedLotSize <= 0 ||
    !Number.isFinite(input.baseLotSize) ||
    input.baseLotSize <= 0
  ) {
    return { decision: "deny", code: "INVALID_ORDER_PARAMETERS", reason: "Entry price or lot size is invalid." };
  }

  // Mandatory hard initial Stop Loss on every trade (both modes).
  if (
    input.proposedStopLossPrice === null ||
    input.proposedStopLossPrice === undefined ||
    !Number.isFinite(input.proposedStopLossPrice) ||
    input.proposedStopLossPrice <= 0
  ) {
    return {
      decision: "deny",
      code: "MISSING_INITIAL_STOP_LOSS",
      reason: "Every order requires a hard initial Stop Loss.",
    };
  }

  const slValidDirection =
    input.side === "BUY"
      ? input.proposedStopLossPrice < input.entryPrice
      : input.proposedStopLossPrice > input.entryPrice;
  if (!slValidDirection) {
    return {
      decision: "deny",
      code: "INVALID_STOP_LOSS_SIDE",
      reason: `Stop Loss must protect against adverse movement for ${input.side}.`,
    };
  }

  const maxPositions =
    typeof input.maxPositionsOverride === "number" &&
    Number.isFinite(input.maxPositionsOverride) &&
    input.maxPositionsOverride > 0
      ? Math.min(200, Math.floor(input.maxPositionsOverride))
      : Math.min(input.maxOpenPositions ?? policy.maxConcurrentPositions, policy.maxConcurrentPositions);
  if (input.openPositionCount >= maxPositions) {
    return {
      decision: "hold",
      code: "MAX_POSITIONS_REACHED",
      reason: `Open orders are capped at ${maxPositions}.`,
    };
  }

  if (!policy.allowBasketStacking && input.openPositionCount > 0 && input.requestedLotSize > input.baseLotSize) {
    return {
      decision: "deny",
      code: "STACKING_FORBIDDEN",
      reason: "Low-Risk Mode forbids lot stacking or martingale sizing.",
    };
  }

  const lotMultiplier = input.requestedLotSize / input.baseLotSize;
  if (lotMultiplier > policy.maxLotMultiplier + 1e-8) {
    return {
      decision: "deny",
      code: "LOT_MULTIPLIER_EXCEEDED",
      reason: `Requested lot multiplier ${lotMultiplier.toFixed(2)}x exceeds ${policy.maxLotMultiplier}x hard cap.`,
    };
  }

  if (!input.bypassLotRiskCaps) {
    const equity = Math.max(1, input.vault.floatingEquity);
    const effectiveMaxTradeRiskPct =
      typeof input.maxRiskPerTradePctOverride === "number" &&
      Number.isFinite(input.maxRiskPerTradePctOverride) &&
      input.maxRiskPerTradePctOverride > 0
        ? input.maxRiskPerTradePctOverride
        : policy.maxRiskPerTradePct;
    const maxTradeRiskUsd = equity * effectiveMaxTradeRiskPct;
    if (!Number.isFinite(input.estimatedTradeRiskUsd) || input.estimatedTradeRiskUsd < 0 || input.estimatedTradeRiskUsd > maxTradeRiskUsd + 0.01) {
      return {
        decision: "deny",
        code: "PER_TRADE_RISK_EXCEEDED",
        reason: `Estimated trade risk ($${input.estimatedTradeRiskUsd.toFixed(2)}) exceeds ${policy.label} limit ($${maxTradeRiskUsd.toFixed(2)}).`,
      };
    }

    const effectiveMaxBasketLossPct =
      typeof input.maxBasketLossPctOverride === "number" &&
      Number.isFinite(input.maxBasketLossPctOverride) &&
      input.maxBasketLossPctOverride > 0
        ? input.maxBasketLossPctOverride
        : policy.maxBasketLossPct;
    const maxBasketLossUsd = equity * effectiveMaxBasketLossPct;
    if (!Number.isFinite(input.currentBasketFloatingLossUsd) || input.currentBasketFloatingLossUsd < 0 || input.currentBasketFloatingLossUsd >= maxBasketLossUsd) {
      return {
        decision: "deny",
        code: "BASKET_MAX_LOSS_REACHED",
        reason: `Open basket loss ($${input.currentBasketFloatingLossUsd.toFixed(2)}) hit hard cap ($${maxBasketLossUsd.toFixed(2)}).`,
      };
    }
  }

  return {
    decision: "allow",
    code: "PRETRADE_ALLOW",
    reason: `Approved under ${policy.label} (${input.regime.engineLabel}).`,
  };
}
