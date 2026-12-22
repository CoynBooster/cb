import assert from "node:assert/strict";
import test from "node:test";
import {
  EXNESS_MT5_REFERENCE_SERVERS,
  filterExnessServers,
} from "../artifacts/coyn-booster/src/lib/exness-servers.ts";
import {
  buildLiveScannerPayload,
  evaluateDeterministicM1,
  type M1Candle,
} from "../artifacts/coyn-booster/src/lib/live-scanner.server.ts";

test("Exness MT5 reference server list preserves all 22 exact server names and filters cleanly", () => {
  assert.equal(EXNESS_MT5_REFERENCE_SERVERS.length, 22);
  assert.ok(EXNESS_MT5_REFERENCE_SERVERS.includes("Exness-MT5Real"));
  assert.ok(EXNESS_MT5_REFERENCE_SERVERS.includes("Exness-MT5Real15"));
  assert.ok(!EXNESS_MT5_REFERENCE_SERVERS.includes("Exness-MT5Real16" as never));
  assert.ok(EXNESS_MT5_REFERENCE_SERVERS.includes("Exness-MT5Real17"));
  assert.ok(EXNESS_MT5_REFERENCE_SERVERS.includes("Exness-MT5Real23"));
  assert.deepEqual(filterExnessServers("real23"), ["Exness-MT5Real23"]);
  assert.deepEqual(filterExnessServers("nonexistent-server"), []);
});

test("Live market scanner reports offline honestly with no fabricated prices when no worker is connected", () => {
  const payload = buildLiveScannerPayload(null, Date.now());
  assert.equal(payload.workerOnline, false);
  assert.equal(payload.aiApiRequired, false);
  assert.equal(payload.symbols.length, 2);
  for (const sym of payload.symbols) {
    assert.equal(sym.feedStatus, "WORKER_OFFLINE");
    assert.equal(sym.bid, null);
    assert.equal(sym.ask, null);
    assert.equal(sym.signal, null);
  }
});

test("Live market scanner evaluates deterministic M1 breakout rules on fresh MT5 candles", () => {
  const nowSec = Math.floor(Date.now() / 1000);
  const lastBarTime = nowSec - (nowSec % 60) - 60;
  const candles: M1Candle[] = [];
  for (let i = 0; i < 65; i += 1) {
    const t = lastBarTime - (64 - i) * 60;
    const base = 2600 + i * 0.25;
    const isLast = i === 64;
    const open = base;
    const close = isLast ? base + 6 : base + 0.1;
    candles.push({
      time: t,
      open,
      high: Math.max(open, close) + 0.1,
      low: Math.min(open, close) - 0.1,
      close,
    });
  }
  const nowMs = (lastBarTime + 65) * 1000;
  const evalResult = evaluateDeterministicM1(candles, nowMs);
  assert.equal(evalResult.signal, "WAIT"); // RSI > 80 on monotonic rise is filtered as exhausted!
  assert.ok(evalResult.ema9 !== null && evalResult.ema21 !== null);
  assert.ok(evalResult.ema9 > evalResult.ema21);

  const payload = buildLiveScannerPayload(
    {
      account_number: "12345678",
      server: "Exness-MT5Trial8",
      symbol: "XAUUSDm",
      received_at: new Date(nowMs - 5000).toISOString(),
      report: {
        mt5Connected: true,
        market: {
          timeMs: nowMs - 5000,
          bid: 2622.1,
          ask: 2622.3,
          point: 0.01,
          m1: candles,
        },
      },
    },
    nowMs,
  );
  assert.equal(payload.workerOnline, true);
  const gold = payload.symbols.find((s) => s.pair === "XAUUSD")!;
  const btc = payload.symbols.find((s) => s.pair === "BTCUSD")!;
  assert.equal(gold.feedStatus, "SCANNING_WAIT");
  assert.equal(gold.bid, 2622.1);
  assert.equal(gold.spreadPoints, 20);
  assert.equal(btc.feedStatus, "NO_FEED_FOR_SYMBOL");
  assert.equal(btc.bid, null);
});
