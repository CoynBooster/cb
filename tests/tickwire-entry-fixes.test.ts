import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_TRADE_POLICY, entrySpreadLimitPoints, tradePolicyPatchSchema } from "../artifacts/coyn-booster/src/lib/execution-mode.server";
import { minimumStopDistance, perOrderRiskBudget } from "../artifacts/coyn-booster/src/lib/tickwire-worker.server";
import { normalizeBotSwitches } from "../artifacts/coyn-booster/src/lib/bot-switches";
import { computeAutoLot, estimateStopRiskAmount } from "../artifacts/coyn-booster/src/lib/normalize-broker-lot";
import { evaluatePreTradeHook, RISK_MODE_POLICIES } from "../artifacts/coyn-booster/src/lib/scalper-engine/pre-trade-hook";

const policy = { ...DEFAULT_TRADE_POLICY, switches: { ...DEFAULT_TRADE_POLICY.switches } };

test("spread limit follows the stop distance, so 3-digit gold is not blocked by a fixed points number", () => {
  // Gold quoted with 3 digits: point 0.001, typical spread 0.20 = 200 points, stop 3.00 away.
  const stop = minimumStopDistance(0.2, 1.5, { point: 0.001, stopsLevel: 0 });
  assert.equal(stop, 3);
  const limit = entrySpreadLimitPoints(policy, "XAUUSD", stop, 0.001);
  assert.equal(limit, 360); // 12% of 3.00 = 0.36
  assert.ok(200 <= limit, "a normal gold spread passes");
  // Same market quoted with 2 digits gives the same price limit.
  assert.equal(entrySpreadLimitPoints(policy, "XAUUSD", stop, 0.01), 36);
});

test("spread limit still blocks when the spread eats too much of a quiet-market stop", () => {
  const stop = minimumStopDistance(0.35, 0.4, { point: 0.001, stopsLevel: 0 }); // 5x spread = 1.75
  const limit = entrySpreadLimitPoints(policy, "XAUUSD", stop, 0.001);
  assert.ok(350 > limit, `350-point spread must be blocked, limit ${limit}`);
});

test("fixed points ceiling is optional and the stricter limit wins when ON", () => {
  const on = { ...policy, switches: { ...policy.switches, spreadPointsCeiling: true } };
  assert.equal(entrySpreadLimitPoints(on, "XAUUSD", 3, 0.001), 120);
  assert.equal(entrySpreadLimitPoints({ ...policy, spreadFilterEnabled: false }, "XAUUSD", 3, 0.001), Number.MAX_SAFE_INTEGER);
  assert.equal(entrySpreadLimitPoints(policy, "XAUUSD", Number.NaN, 0.001), 1, "unknown stop fails closed");
});

test("spread percent setting is saved, clamped and defaults to 12", () => {
  assert.equal(normalizeBotSwitches({}).spreadMaxStopPercent, 12);
  assert.equal(normalizeBotSwitches({ spreadMaxStopPercent: 50 }).spreadMaxStopPercent, 20);
  assert.equal(normalizeBotSwitches({ spreadMaxStopPercent: 1 }).spreadMaxStopPercent, 5);
  assert.equal(normalizeBotSwitches({}).spreadPointsCeiling, false);
  assert.ok(tradePolicyPatchSchema.safeParse({ switches: { spreadMaxStopPercent: 15, spreadPointsCeiling: true } }).success);
  assert.ok(!tradePolicyPatchSchema.safeParse({ switches: { spreadMaxStopPercent: 40 } }).success);
});

test("auto lot sized by the worker now passes the pre-trade per-trade risk cap", () => {
  const equity = 10_000;
  const basketBudget = equity * 0.01; // Admin 1% budget, Low-Risk hard basket 1%
  const capPct = RISK_MODE_POLICIES.LOW_RISK.maxRiskPerTradePct;
  const budget = perOrderRiskBudget(basketBudget, 1, equity, capPct);
  assert.equal(budget, 50); // 0.5%, not 1%
  const auto = computeAutoLot({
    balance: equity, equity, freeMargin: equity, leverage: 500,
    riskPercent: (budget / equity) * 100, tickets: 1,
    stopDistance: 3, price: 2650, tickSize: 0.001, tickValue: 0.1,
    minVolume: 0.01, maxVolume: 100, volumeStep: 0.01,
  });
  assert.ok(auto.lot !== null);
  const risk = estimateStopRiskAmount({ stopDistance: 3, tickSize: 0.001, tickValue: 0.1, volumePerOrder: auto.lot!, tickets: 1 })!;
  const hook = evaluatePreTradeHook({
    riskMode: "LOW_RISK",
    vault: { action: "CONTINUE", reason: "OK", floatingEquity: equity } as never,
    regime: { allowNewEntries: true, regime: "BREAKOUT_MOMENTUM", recommendedStrategy: "MOMENTUM_CONTINUATION", reason: "ok" } as never,
    openPositionCount: 0, baseLotSize: auto.lot!, requestedLotSize: auto.lot!,
    proposedStopLossPrice: 2647, entryPrice: 2650, side: "BUY",
    estimatedTradeRiskUsd: risk, currentBasketFloatingLossUsd: 0, killSwitchActive: false, maxOpenPositions: 1,
  });
  assert.equal(hook.decision, "allow", hook.reason);

  // The old sizing (full 1% basket budget) is what the pre-trade check used to reject.
  const old = computeAutoLot({
    balance: equity, equity, freeMargin: equity, leverage: 500, riskPercent: 1, tickets: 1,
    stopDistance: 3, price: 2650, tickSize: 0.001, tickValue: 0.1, minVolume: 0.01, maxVolume: 100, volumeStep: 0.01,
  });
  const oldRisk = estimateStopRiskAmount({ stopDistance: 3, tickSize: 0.001, tickValue: 0.1, volumePerOrder: old.lot!, tickets: 1 })!;
  assert.ok(oldRisk > equity * capPct + 0.01);
});

test("per-order budget splits a basket and never exceeds the per-trade cap", () => {
  assert.equal(perOrderRiskBudget(200, 4, 10_000, 0.01), 50);
  assert.equal(perOrderRiskBudget(200, 1, 10_000, 0.01), 100);
  assert.equal(perOrderRiskBudget(-5, 1, 10_000, 0.01), 0);
});
