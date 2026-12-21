import { test } from "node:test";
import assert from "node:assert/strict";
import { newMonitorToken, hashMonitorToken, monitorBindingSchema, monitorHeartbeatSchema, matchesMonitorBinding, freshMonitor } from "../artifacts/coyn-booster/src/lib/chart-monitor.server";
import { siteApi } from "../artifacts/coyn-booster/src/lib/site-api.server";
const snapshot = { accountNumber: "123456", server: "ExactDemo", isDemo: true, currency: "USD", balance: 100, equity: 100, freeMargin: 100, usedMargin: 0, floatingProfit: 0, positions: [], history: [], wins: 0, losses: 0, netClosedProfit: 0 };
test("server-issued monitor token is random, hashed and not a provider credential", () => {
  const a = newMonitorToken(), b = newMonitorToken();
  assert.match(a.token, /^cbmon_[a-f0-9]{64}$/); assert.notEqual(a.token, b.token);
  assert.equal(hashMonitorToken(a.token), a.hash); assert.notEqual(a.hash, a.token);
});
test("demo snapshot binding rejects real mode and mismatching identity", () => {
  const payload = monitorHeartbeatSchema.parse(snapshot);
  assert.equal(matchesMonitorBinding({ account_number: "123456", server: "ExactDemo" }, payload), true);
  assert.equal(matchesMonitorBinding({ account_number: "999", server: "ExactDemo" }, payload), false);
  assert.equal(matchesMonitorBinding({ account_number: "123456", server: "Other" }, payload), false);
  assert.equal(monitorHeartbeatSchema.safeParse({ ...snapshot, isDemo: false }).success, false);
  assert.equal(monitorHeartbeatSchema.safeParse({ ...snapshot, balance: NaN }).success, false);
  assert.equal(monitorBindingSchema.safeParse({ accountNumber: "123", server: "Exact", symbol: "XAUUSD", password: "not-accepted" }).success, false);
});
test("freshness does not present stale or future reports as connected", () => {
  const now = 1800000000000;
  assert.equal(freshMonitor(new Date(now - 1000), now), true);
  for (const date of [null, "invalid", new Date(now - 60000), new Date(now + 1)]) assert.equal(freshMonitor(date, now), false);
});
test("heartbeat requires a valid-shaped token before touching DB and rejects malformed/demo-ineligible input", async () => {
  const noToken = await siteApi(new Request("https://app.invalid/api/cb/bridge/heartbeat", { method: "POST", body: "{}" }));
  assert.equal(noToken.status, 401);
  const token = newMonitorToken().token;
  const real = await siteApi(new Request("https://app.invalid/api/cb/bridge/heartbeat", { method: "POST", headers: { "x-cb-bridge-token": token }, body: JSON.stringify({ ...snapshot, isDemo: false }) }));
  assert.equal(real.status, 400);
});
