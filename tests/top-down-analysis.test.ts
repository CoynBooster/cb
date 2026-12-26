import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { DEFAULT_BOT_SWITCHES, normalizeBotSwitches } from "../artifacts/coyn-booster/src/lib/bot-switches";
import { evaluatePlaybookCouncil, evaluateTopDownBias, topDownBlockReason } from "../artifacts/coyn-booster/src/lib/scalper-engine/playbook-strategies";
import { evaluatePreTradeHook } from "../artifacts/coyn-booster/src/lib/scalper-engine/pre-trade-hook";

function trend(n: number, start: number, step: number) {
  return Array.from({ length: n }, (_, i) => {
    const wave = Math.sin(i / 2) * Math.abs(step) * 3;
    const open = start + i * step + wave;
    const close = open + step;
    return { time: i * 60, open, high: Math.max(open, close) + Math.abs(step), low: Math.min(open, close) - Math.abs(step), close };
  });
}

test("bearish higher timeframes block buys", () => {
  const down = trend(60, 1000, -5);
  const td = evaluateTopDownBias({ "1w": down, "1d": down, "4h": down, "1h": down, "30m": down, "15m": down });
  assert.equal(td.overall, "BEARISH");
  assert.ok(topDownBlockReason("BUY", td));
  assert.equal(topDownBlockReason("SELL", td), null);
});

test("missing higher timeframes fail soft", () => {
  assert.equal(topDownBlockReason("BUY", evaluateTopDownBias({})), null);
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
    regime: { allowNewEntries: true, regime: "BREAKOUT_MOMENTUM", recommendedStrategy: "MOMENTUM_CONTINUATION", reason: "ok" } as never,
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

test("Pulse Entry rejects push-without-return (Fake Pulse) and confirms full zone-push-return-confirmation sequence", () => {
  // Build an M5 demand base at ~100 with a strong upward departure to ~115
  const m5 = Array.from({ length: 24 }, (_, i) => {
    const base = 100;
    if (i < 16) return { time: i * 300, open: base + 1, high: base + 2, low: base, close: base + 1 };
    if (i === 16) return { time: i * 300, open: 100.5, high: 101, low: 99.8, close: 100.2 }; // base candle
    if (i === 17) return { time: i * 300, open: 100.2, high: 109, low: 100.1, close: 108.5 }; // strong rally departure
    if (i === 18) return { time: i * 300, open: 108.5, high: 115, low: 108, close: 114 };
    return { time: i * 300, open: 112, high: 115, low: 111, close: 113 };
  });
  // Fake Pulse M1: still far above the demand zone at 114 (no return into ~100.5 zone)
  const m1Fake = Array.from({ length: 20 }, (_, i) => ({
    time: i * 60, open: 113 + i * 0.1, high: 114 + i * 0.1, low: 112.5 + i * 0.1, close: 113.8 + i * 0.1,
  }));
  const fakeRes = evaluatePlaybookCouncil({ m1Candles: m1Fake, m5Candles: m5, m15Candles: m5, executionMode: "hft_tick" });
  const fakePulseVote = fakeRes.council.votes.find((v) => v.id === "PULSE_RETURN");
  assert.equal(fakePulseVote?.vote, 0, "Fake Pulse without return into zone must vote 0");

  // True Pulse M1: pushed away to 114, then returned inside demand (~100.5) and printed a 2x-wick bullish rejection
  const m1True = Array.from({ length: 19 }, (_, i) => ({
    time: i * 60,
    open: i < 10 ? 114 - i * 0.2 : 112 - (i - 10) * 1.1,
    high: i < 10 ? 115 - i * 0.2 : 113 - (i - 10) * 1.1,
    low: i < 10 ? 113 - i * 0.2 : 111 - (i - 10) * 1.1,
    close: i < 10 ? 113.5 - i * 0.2 : 111.5 - (i - 10) * 1.1,
  }));
  m1True.push({ time: 19 * 60, open: 101.2, high: 102.2, low: 99.95, close: 102.0 });
  const trueRes = evaluatePlaybookCouncil({ m1Candles: m1True, m5Candles: m5, m15Candles: m5, executionMode: "hft_tick" });
  const truePulseVote = trueRes.council.votes.find((v) => v.id === "PULSE_RETURN");
  assert.equal(truePulseVote?.vote, 1, "Completed zone -> push -> return -> confirmation must vote +1");
});

test("Bot UI hides Profit Target & Add MT5 account while running, floors closed profit at 0, displays all 8 timeframes, and persists seen certificate popups", () => {
  const member = readFileSync(new URL("../artifacts/coyn-booster/src/components/cb/MemberWorkspace.tsx", import.meta.url), "utf8");
  const tickwire = readFileSync(new URL("../artifacts/coyn-booster/src/components/cb/TickwireAccounts.tsx", import.meta.url), "utf8");
  assert.ok(member.includes("Math.max(0, Number(rawClosedSessionProfit.toFixed(2)))"), "Profit Made should be closed profit floored at 0");
  assert.ok(member.includes('["W1", "D1", "H4", "H1", "M30", "M15", "M5", "M1"]'), "All 8 timeframes must be displayed in the scanner");
  assert.ok(member.includes("{!botRunning && (\n                    <div className=\"space-y-2.5 rounded-2xl border border-white/10 bg-white/[0.03] p-4\">"), "Profit Target card must hide while botRunning");
  assert.ok(member.includes("cb-seen-certs-v1:"), "Seen certificate IDs must persist in localStorage so popup only shows once");
  assert.ok(tickwire.includes("{canManage && !botRunning && ("), "Add MT5 account must hide while botRunning");
});

test("HTF-aligned bullish trend at H4 demand fires BUY on M1 confirmation even after a short M1 pullback", () => {
  const m15 = trend(30, 48000, 30);
  const m5 = trend(30, 48500, 15);
  // Short M1 pullback followed by a bullish closed confirmation candle at H4 demand
  const m1 = Array.from({ length: 19 }, (_, i) => ({
    time: i * 60,
    open: 49200 - i * 8,
    high: 49210 - i * 8,
    low: 49185 - i * 8,
    close: 49192 - i * 8,
  }));
  m1.push({ time: 19 * 60, open: 49048, high: 49078, low: 49030, close: 49074 });
  const td = {
    perTf: [
      { tf: "1d" as const, label: "D1", bias: "BULLISH" as const, choch: null },
      { tf: "4h" as const, label: "H4", bias: "BULLISH" as const, choch: null },
      { tf: "1h" as const, label: "H1", bias: "BULLISH" as const, choch: null },
      { tf: "30m" as const, label: "M30", bias: "BULLISH" as const, choch: null },
      { tf: "15m" as const, label: "M15", bias: "BULLISH" as const, choch: null },
    ],
    overall: "BULLISH" as const,
    score: 0.78,
    zoneReaction: { type: "DEMAND" as const, tf: "4h" as const, label: "H4" },
    line: "D1↑ H4↑ H1↑ M30↑ M15↑ → BULLISH · at H4 demand zone",
  };
  const res = evaluatePlaybookCouncil({ m1Candles: m1, m5Candles: m5, m15Candles: m15, topDown: td, executionMode: "standard_scalping" });
  assert.equal(res.decision?.side, "BUY");
  assert.ok(res.council.votes.some((v) => v.id === "IFVG"), "IFVG vote must be registered");
  assert.ok(res.council.votes.some((v) => v.id === "TRENDLINE_BR"), "Trendline Break & Retest vote must be registered");
});

test("Bullish IFVG triggers +1 when a prior bearish FVG is broken upward and retested as support", () => {
  const m5 = Array.from({ length: 20 }, (_, i) => ({
    time: i * 300, open: 100, high: 101, low: 99, close: 100,
  }));
  // Create bearish FVG at indices 8,9,10: c10.high (96) < c8.low (99)
  m5[8] = { time: 8 * 300, open: 100, high: 101, low: 99, close: 99.5 };
  m5[9] = { time: 9 * 300, open: 99.5, high: 99.5, low: 95, close: 95.5 };
  m5[10] = { time: 10 * 300, open: 95.5, high: 96, low: 94, close: 94.5 };
  // Disrespect / break upward above c8.low (99) at index 14
  m5[14] = { time: 14 * 300, open: 96, high: 102, low: 96, close: 101.5 };
  // M1 retests the inverted FVG zone (~99) from above and closes bullish
  const m1 = Array.from({ length: 19 }, (_, i) => ({
    time: i * 60, open: 101, high: 101.5, low: 100.5, close: 101,
  }));
  m1.push({ time: 19 * 60, open: 99.2, high: 100.8, low: 98.8, close: 100.5 });
  const res = evaluatePlaybookCouncil({ m1Candles: m1, m5Candles: m5, m15Candles: m5, executionMode: "hft_tick" });
  assert.equal(res.council.votes.find((v) => v.id === "IFVG")?.vote, 1);
});



