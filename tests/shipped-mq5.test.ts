import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildMt5BridgeMq5 } from "../artifacts/coyn-booster/src/lib/mt5-bridge-ea";

test("standalone MQ5 equals the public blank-token monitoring export", () => {
  const generated = buildMt5BridgeMq5({
    bridgeUrl: "https://www.coynbooster.site/api/cb/bridge/heartbeat",
    bridgeToken: "",
    activeSymbol: "XAUUSDm",
  }).replace(/^(input string DefaultPair\s*= )"XAUUSDm";/m, '$1"XAUUSD";');
  const shipped = readFileSync(new URL("../mt5/CB_MT5_Monitor.mq5", import.meta.url), "utf8");
  assert.equal(shipped, generated);
  assert.match(shipped, /input string BridgeToken\s*= "";/);
  assert.match(shipped, /ACCOUNT_TRADE_MODE_DEMO/);
  assert.match(shipped, /Order execution DISABLED/);
  for (const executable of ["OrderSend", "CTrade", "PositionClose"]) {
    assert.ok(!shipped.includes(executable));
  }
});
