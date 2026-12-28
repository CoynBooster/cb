import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createProfitVaultState,
  evaluateProfitVault,
  evaluateTwoStageTrail,
} from "../artifacts/coyn-booster/src/lib/scalper-engine/profit-vault";
import { computeSpreadSessionGate } from "../artifacts/coyn-booster/src/lib/entry-gates";
import { evaluatePreTradeHook } from "../artifacts/coyn-booster/src/lib/scalper-engine/pre-trade-hook";

test("Profit Vault locks 60% of High-Water Mark peak profit and triggers auto-flatten on floor breach", () => {
  const now = Date.UTC(2026, 11, 23, 13, 0, 0);
  const initial = createProfitVaultState(1000, { profitLockRatio: 0.6, dailyMaxDrawdownPct: 0.03 });

  // Closed balance rises to $1,100 (+$100 peak profit -> $60 locked -> floor $1,060)
  const peak = evaluateProfitVault(initial, 1100, 10, now, { profitLockRatio: 0.6, dailyMaxDrawdownPct: 0.03 });
  assert.equal(peak.action, "CONTINUE");
  assert.equal(peak.state.highWaterMarkBalance, 1100);
  assert.equal(peak.state.protectedProfitFloor, 1060);
  assert.equal(peak.lockedProfitAmount, 60);

  // Floating drawdown drops equity to $1,059 (below $1,060 floor) -> must FLATTEN_AND_STOP
  const breach = evaluateProfitVault(peak.state, 1100, -41, now + 1000, {
    profitLockRatio: 0.6,
    dailyMaxDrawdownPct: 0.03,
  });
  assert.equal(breach.action, "FLATTEN_AND_STOP");
  assert.equal(breach.reason, "PROFIT_FLOOR_HIT");
});

test("Profit Vault Daily Max Drawdown kill-switch locks trading until next UTC day", () => {
  const day1 = Date.UTC(2026, 11, 23, 14, 0, 0);
  const initial = createProfitVaultState(1000, { profitLockRatio: 0.6, dailyMaxDrawdownPct: 0.03 });

  // $30 loss hits 3% daily floor ($970)
  const locked = evaluateProfitVault(initial, 980, -10, day1, {
    profitLockRatio: 0.6,
    dailyMaxDrawdownPct: 0.03,
  });
  assert.equal(locked.action, "FLATTEN_AND_LOCK_DAY");
  assert.equal(locked.reason, "DAILY_DRAWDOWN_LIMIT");
  assert.equal(locked.state.dailyLockedUntilUtcDay, "2026-12-24");

  // Still locked later the same UTC day even if floating PnL is 0
  const sameDay = evaluateProfitVault(locked.state, 980, 0, day1 + 3600_000, {
    profitLockRatio: 0.6,
    dailyMaxDrawdownPct: 0.03,
  });
  assert.equal(sameDay.action, "FLATTEN_AND_LOCK_DAY");
  assert.equal(sameDay.reason, "DAILY_LOCK_ACTIVE");

  // Unlocks on next UTC day
  const nextDay = Date.UTC(2026, 11, 24, 8, 0, 0);
  const unlocked = evaluateProfitVault(locked.state, 980, 0, nextDay, {
    profitLockRatio: 0.6,
    dailyMaxDrawdownPct: 0.03,
  });
  assert.equal(unlocked.action, "CONTINUE");
  assert.equal(unlocked.state.dailyLockedUntilUtcDay, null);
});

test("Two-Stage Trailing Protection moves SL monotonically through Stage 1 Breakeven and Stage 2 Dynamic Trail", () => {
  // Stage 1: BUY clears spread (0.20) + buffer (0.30) = 0.50 -> moves SL to entry + 0.05
  const stage1 = evaluateTwoStageTrail({
    side: "BUY",
    entryPrice: 3590.0,
    currentPrice: 3590.6,
    currentStopLoss: 3588.0,
    spreadPrice: 0.2,
    atrPrice: 1.5,
    breakevenBufferPrice: 0.3,
    breakevenLockOffsetPrice: 0.05,
    trailActivationPrice: 1.5,
    atrTrailMultiplier: 0.5,
    minTrailDistancePrice: 0.5,
  });
  assert.equal(stage1.stage, "BREAKEVEN_LOCK");
  assert.equal(stage1.moved, true);
  assert.equal(stage1.nextStopLoss, 3590.05);

  // Stage 2: price rallies to 3593.0 -> dynamic trail at 3593.0 - max(0.75, 0.5) = 3592.25
  const stage2 = evaluateTwoStageTrail({
    side: "BUY",
    entryPrice: 3590.0,
    currentPrice: 3593.0,
    currentStopLoss: stage1.nextStopLoss,
    spreadPrice: 0.2,
    atrPrice: 1.5,
    breakevenBufferPrice: 0.3,
    breakevenLockOffsetPrice: 0.05,
    trailActivationPrice: 1.5,
    atrTrailMultiplier: 0.5,
    minTrailDistancePrice: 0.5,
  });
  assert.equal(stage2.stage, "DYNAMIC_TRAIL");
  assert.equal(stage2.moved, true);
  assert.equal(stage2.nextStopLoss, 3592.25);

  // Pullback to 3592.5 must NEVER loosen SL below 3592.25
  const pullback = evaluateTwoStageTrail({
    side: "BUY",
    entryPrice: 3590.0,
    currentPrice: 3592.5,
    currentStopLoss: stage2.nextStopLoss,
    spreadPrice: 0.2,
    atrPrice: 1.5,
    breakevenBufferPrice: 0.3,
    breakevenLockOffsetPrice: 0.05,
    trailActivationPrice: 1.5,
    atrTrailMultiplier: 0.5,
    minTrailDistancePrice: 0.5,
  });
  assert.equal(pullback.moved, false);
  assert.equal(pullback.nextStopLoss, 3592.25);
});

test("Deterministic entry gate enforces trading sessions and spread ceilings without strategy routing", () => {
  const overlapUtc = Date.UTC(2026, 11, 23, 13, 30, 0);
  const baseSwitches = { sessionFilter: true, sessionLondon: true, sessionNewYork: true, sessionTokyo: false, sessionSydney: false };
  const ready = computeSpreadSessionGate({ spreadPoints: 20, spreadLimit: 40, spreadFilterEnabled: true, nowMs: overlapUtc, switches: baseSwitches });
  assert.equal(ready.allowNewEntries, true);
  assert.equal(ready.regime, "AI_READY");
  const wideSpread = computeSpreadSessionGate({ spreadPoints: 65, spreadLimit: 40, spreadFilterEnabled: true, nowMs: overlapUtc, switches: baseSwitches });
  assert.equal(wideSpread.allowNewEntries, false);
  assert.equal(wideSpread.regime, "PAUSED_SPREAD");
  const asian06Utc = Date.UTC(2026, 11, 23, 6, 0, 0);
  const londonOnly = computeSpreadSessionGate({ spreadPoints: 20, spreadLimit: 40, spreadFilterEnabled: true, nowMs: asian06Utc, switches: baseSwitches });
  assert.equal(londonOnly.allowNewEntries, false);
  assert.equal(londonOnly.regime, "PAUSED_SESSION");
  const bypass24h = computeSpreadSessionGate({ spreadPoints: 20, spreadLimit: 40, spreadFilterEnabled: true, nowMs: asian06Utc, switches: { ...baseSwitches, sessionFilter: false } });
  assert.equal(bypass24h.allowNewEntries, true);
});

test("Fail-closed Pre-Trade Hook enforces hard SL, Low-Risk no-stacking, and High-Risk multiplier cap", () => {
  const now = Date.UTC(2026, 11, 23, 13, 0, 0);
  const vault = evaluateProfitVault(createProfitVaultState(1000), 1000, 0, now);
  const regime = computeSpreadSessionGate({ spreadPoints: 20, spreadLimit: 40, spreadFilterEnabled: true, nowMs: now, switches: { sessionFilter: false } });

  // Missing SL must be denied
  const noSl = evaluatePreTradeHook({
    riskMode: "LOW_RISK",
    vault,
    regime,
    openPositionCount: 0,
    baseLotSize: 0.02,
    requestedLotSize: 0.02,
    proposedStopLossPrice: null,
    entryPrice: 3590,
    side: "BUY",
    estimatedTradeRiskUsd: 3,
    currentBasketFloatingLossUsd: 0,
    killSwitchActive: false,
  });
  assert.equal(noSl.decision, "deny");
  assert.equal(noSl.code, "MISSING_INITIAL_STOP_LOSS");

  // Unbounded martingale in High-Risk Basket Mode (>1.5x) must be denied
  const martingale = evaluatePreTradeHook({
    riskMode: "HIGH_RISK_BASKET",
    vault,
    regime,
    openPositionCount: 1,
    baseLotSize: 0.02,
    requestedLotSize: 0.05, // 2.5x > 1.5x cap
    proposedStopLossPrice: 3588,
    entryPrice: 3590,
    side: "BUY",
    estimatedTradeRiskUsd: 5,
    currentBasketFloatingLossUsd: 0,
    killSwitchActive: false,
  });
  assert.equal(martingale.decision, "deny");
  assert.equal(martingale.code, "LOT_MULTIPLIER_EXCEEDED");

  // Valid Low-Risk order is allowed
  const valid = evaluatePreTradeHook({
    riskMode: "LOW_RISK",
    vault,
    regime,
    openPositionCount: 0,
    baseLotSize: 0.02,
    requestedLotSize: 0.02,
    proposedStopLossPrice: 3588,
    entryPrice: 3590,
    side: "BUY",
    estimatedTradeRiskUsd: 4,
    currentBasketFloatingLossUsd: 0,
    killSwitchActive: false,
  });
  assert.equal(valid.decision, "allow");

  const perTradeHardCap = evaluatePreTradeHook({
    riskMode: "HIGH_RISK_BASKET",
    vault,
    regime,
    openPositionCount: 0,
    baseLotSize: 0.02,
    requestedLotSize: 0.02,
    proposedStopLossPrice: 3588,
    entryPrice: 3590,
    side: "BUY",
    estimatedTradeRiskUsd: 10.02,
    currentBasketFloatingLossUsd: 0,
    killSwitchActive: false,
    maxOpenPositions: Number.POSITIVE_INFINITY,
  });
  assert.equal(perTradeHardCap.code, "PER_TRADE_RISK_EXCEEDED");

  const basketHardCap = evaluatePreTradeHook({
    riskMode: "HIGH_RISK_BASKET",
    vault,
    regime,
    openPositionCount: 0,
    baseLotSize: 0.02,
    requestedLotSize: 0.02,
    proposedStopLossPrice: 3588,
    entryPrice: 3590,
    side: "BUY",
    estimatedTradeRiskUsd: 1,
    currentBasketFloatingLossUsd: 20,
    killSwitchActive: false,
    maxOpenPositions: Number.POSITIVE_INFINITY,
  });
  assert.equal(basketHardCap.code, "BASKET_MAX_LOSS_REACHED");

  const hardPositionCeiling = evaluatePreTradeHook({
    riskMode: "HIGH_RISK_BASKET",
    vault,
    regime,
    openPositionCount: 6,
    baseLotSize: 0.02,
    requestedLotSize: 0.02,
    proposedStopLossPrice: 3588,
    entryPrice: 3590,
    side: "BUY",
    estimatedTradeRiskUsd: 1,
    currentBasketFloatingLossUsd: 0,
    killSwitchActive: false,
    maxOpenPositions: Number.POSITIVE_INFINITY,
  });
  assert.equal(hardPositionCeiling.code, "MAX_POSITIONS_REACHED");
});
