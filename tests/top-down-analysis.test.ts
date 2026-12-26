import assert from "node:assert/strict";
import { test } from "node:test";
import { evaluateTopDownBias, topDownBlockReason } from "../artifacts/coyn-booster/src/lib/scalper-engine/playbook-strategies";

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
