import assert from "node:assert/strict";
import { test } from "node:test";
import { defaultRiskPolicy, evaluateTradingPreflight, riskSizedVolume } from "../artifacts/coyn-booster/src/lib/trading-policy";

const now = Date.parse("2026-12-21T10:00:00Z");
const input = () => ({ policy: { ...defaultRiskPolicy }, votes: ["provider-a", "provider-b"].map((provider) => ({ provider, signal: "BUY", symbol: "XAUUSDm", observedAt: now, confidence: 0.8, reason: "Test fixture only" })), symbol: "XAUUSDm", now, connected: true, demo: true, explicitlyActivated: true, emergencyStop: false, tickAt: now, spreadPoints: 10, slippagePoints: 1, dailyLossPercent: 0, weeklyLossPercent: 0, drawdownPercent: 0, consecutiveLosses: 0, openPositions: 0, lastOrderAt: null as number | null, sessionAllowed: true, newsSafe: true as boolean | null });
test("valid simulated preflight passes without placing orders", () => {
  const result = evaluateTradingPreflight(input()); assert.equal(result.accepted, true); assert.equal(result.signal, "BUY"); assert.equal(result.agreement, 100);
});
for (const [name, change] of Object.entries({
  disconnected: { connected: false }, real: { demo: false }, inactive: { explicitlyActivated: false }, emergency: { emergencyStop: true },
  stale: { tickAt: now - 5001 }, future: { tickAt: now + 1 }, spread: { spreadPoints: 31 }, slippage: { slippagePoints: 11 },
  daily: { dailyLossPercent: 2 }, weekly: { weeklyLossPercent: 5 }, drawdown: { drawdownPercent: 8 }, losses: { consecutiveLosses: 3 },
  positions: { openPositions: 1 }, cooldown: { lastOrderAt: now - 1000 }, session: { sessionAllowed: false }, news: { newsSafe: null }, invalid: { spreadPoints: NaN },
})) test(`preflight blocks ${name}`, () => { const result = evaluateTradingPreflight({ ...input(), ...change }); assert.equal(result.accepted, false); assert.equal(result.signal, "WAIT"); assert.ok(result.reasons.length); });
test("missing malformed and duplicate model responses fail closed", () => {
  const base = input();
  for (const votes of [[], [{}], [base.votes[0], base.votes[0]], [{ ...base.votes[0], confidence: 5 }, base.votes[1]], [{ ...base.votes[0], unexpected: "BUY" }, base.votes[1]]]) assert.equal(evaluateTradingPreflight({ ...base, votes }).accepted, false);
});
test("wrong symbol, stale model responses and conflict cannot authorize a trade", () => {
  const base = input();
  for (const change of [{ symbol: "BTCUSDm" }, { observedAt: now - 30001 }, { observedAt: now + 1 }, { signal: "SELL" }, { confidence: 0.1 }]) {
    assert.equal(evaluateTradingPreflight({ ...base, votes: [{ ...base.votes[0], ...change }, base.votes[1]] }).accepted, false);
  }
});
test("invalid policy is rejected instead of silently changing the user's limits", () => {
  assert.equal(evaluateTradingPreflight({ ...input(), policy: { ...defaultRiskPolicy, riskPercent: 100 } }).accepted, false);
});
test("risk sizing rounds down to broker step and never forces an unaffordable minimum", () => {
  const spec = { equity: 1000, riskPercent: 1, stopDistance: 10, tickSize: 0.01, tickValue: 1, volumeMin: 0.01, volumeMax: 10, volumeStep: 0.01 };
  assert.equal(riskSizedVolume(spec), 0.01);
  assert.equal(riskSizedVolume({ ...spec, equity: 100 }), null);
  assert.equal(riskSizedVolume({ ...spec, tickSize: 0 }), null);
  assert.equal(riskSizedVolume({ ...spec, riskPercent: 50 }), null);
  assert.equal(riskSizedVolume({ ...spec, tickValue: NaN }), null);
});
