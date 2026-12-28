import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { DEFAULT_BOT_SWITCHES, normalizeBotSwitches } from "../artifacts/coyn-booster/src/lib/bot-switches";
import { buildTopDownContext, computeTrendBias } from "../artifacts/coyn-booster/src/lib/market-indicators";
import { matchBrokerSymbolCandidates } from "../artifacts/coyn-booster/src/lib/bot-workspace";
import { evaluatePreTradeHook } from "../artifacts/coyn-booster/src/lib/scalper-engine/pre-trade-hook";

function trend(n: number, start: number, step: number) {
  return Array.from({ length: n }, (_, i) => {
    const open = start + i * step;
    const close = open + step;
    return { time: i * 60, open, high: Math.max(open, close) + Math.abs(step), low: Math.min(open, close) - Math.abs(step), close };
  });
}

test("multi-timeframe context summarises pure trend labels and handles missing timeframes without trading rules", () => {
  const up = trend(40, 100, 3);
  const down = trend(40, 1000, -3);
  const td = buildTopDownContext({ "1d": down, "4h": down, "1h": down, "15m": up, "5m": up, "1m": up });
  assert.equal(td.perTf.find((r) => r.tf === "1d")?.direction, "BEARISH");
  assert.equal(td.perTf.find((r) => r.tf === "1h")?.direction, "BEARISH");
  assert.equal(td.perTf.find((r) => r.tf === "5m")?.direction, "BULLISH");
  assert.match(td.line, /1D↓/);
  assert.equal(computeTrendBias([]), "RANGING");
  const empty = buildTopDownContext({});
  assert.ok(empty.perTf.every((r) => r.direction === "—"));
});

test("symbol candidate matcher never substitutes another family, digit value, or SFX Vol for FX Vol", () => {
  const brokerSymbols = ["FX Vol 20", "SFX Vol 20", "FlipX 1", "FlipX 2", "XAUUSDm", "BTCUSDm"];
  const fx = matchBrokerSymbolCandidates("FX Vol 20", brokerSymbols);
  assert.equal(fx.exact, "FX Vol 20");
  assert.ok(!fx.candidates.includes("SFX Vol 20"));
  const typedFx = matchBrokerSymbolCandidates("fx vol 20", brokerSymbols);
  assert.equal(typedFx.exact, null);
  assert.equal(typedFx.candidates[0], "FX Vol 20");
  assert.ok(!typedFx.candidates.includes("SFX Vol 20"));
  const flip = matchBrokerSymbolCandidates("FlipX 1", brokerSymbols);
  assert.equal(flip.exact, "FlipX 1");
  assert.ok(!flip.candidates.includes("FlipX 2"));
  const gold = matchBrokerSymbolCandidates("XAUUSD", brokerSymbols);
  assert.equal(gold.exact, null);
  assert.deepEqual(gold.candidates, ["XAUUSDm"]);
});

test("lotSizeLimit admin switch defaults to false for unrestricted demo testing", () => {
  assert.equal(DEFAULT_BOT_SWITCHES.lotSizeLimit, false);
  assert.equal(normalizeBotSwitches({}).lotSizeLimit, false);
  assert.equal(normalizeBotSwitches({ lotSizeLimit: true }).lotSizeLimit, true);
});

test("pre-trade hook allows up to 200 positions and high risk when overrides are active while still requiring Stop Loss", () => {
  const baseInput = {
    riskMode: "HIGH_RISK_BASKET" as const,
    vault: { action: "CONTINUE", reason: "OK", floatingEquity: 350 } as never,
    regime: { allowNewEntries: true, regime: "BREAKOUT_MOMENTUM", engineLabel: "MOMENTUM_CONTINUATION", reason: "ok" } as never,
    openPositionCount: 55,
    baseLotSize: 0.4,
    requestedLotSize: 0.4,
    proposedStopLossPrice: 49000,
    entryPrice: 49200,
    side: "BUY" as const,
    estimatedTradeRiskUsd: 295,
    currentBasketFloatingLossUsd: 120,
    killSwitchActive: false,
    maxPositionsOverride: 200,
    bypassLotRiskCaps: true,
  };
  assert.equal(evaluatePreTradeHook(baseInput).decision, "allow");
  assert.equal(evaluatePreTradeHook({ ...baseInput, openPositionCount: 200 }).code, "MAX_POSITIONS_REACHED");
  assert.equal(evaluatePreTradeHook({ ...baseInput, proposedStopLossPrice: null }).code, "MISSING_INITIAL_STOP_LOSS");
  assert.equal(evaluatePreTradeHook({ ...baseInput, proposedStopLossPrice: 49500 }).code, "INVALID_STOP_LOSS_SIDE");
});

