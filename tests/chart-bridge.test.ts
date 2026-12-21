import { test } from "node:test";
import assert from "node:assert/strict";
import { buildMt5BridgeMq5 } from "../artifacts/coyn-booster/src/lib/mt5-bridge-ea";
test("chart bridge exports demo-only monitoring without executable order commands", () => {
  const source = buildMt5BridgeMq5({ bridgeUrl: "https://app.invalid/api/cb/bridge/heartbeat", bridgeToken: "", activeSymbol: "XAUUSDm" });
  assert.match(source, /ACCOUNT_TRADE_MODE_DEMO/);
  assert.match(source, /INIT_PARAMETERS_INCORRECT/);
  assert.match(source, /X-CB-Bridge-Token/);
  const payloadLine = source.split("\n").find((line) => line.includes("accountNumber"))!;
  assert.ok(payloadLine.includes('\\"accountNumber\\"'));
  assert.ok(!payloadLine.includes('\\\\"accountNumber'));
  assert.ok(source.includes('Content-Type: application/json\\r\\nX-CB-Bridge-Token: '));
  assert.match(source, /Order execution DISABLED/);
  for (const unsafe of ["OrderSend", "CTrade", "ExecuteDemoTestTrade", "TEST_TRADE", "PositionClose"]) assert.ok(!source.includes(unsafe));
});
