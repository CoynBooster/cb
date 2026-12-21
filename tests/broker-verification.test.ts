import { test } from "node:test";
import assert from "node:assert/strict";
import { brokerWorkerConfiguration, verifyBoundBrokerAccount, brokerLoginSchema } from "../artifacts/coyn-booster/src/lib/broker-verification.server";
const input = { broker: "exness" as const, accountId: "123", password: "synthetic-test-only", server: "FixtureDemo", symbol: "GOLD.test", accountMode: "demo" as const };
const binding = { account_number: "123", server: "FixtureDemo", symbol: "GOLD.test" };
const config = { origin: "https://worker.invalid", secret: "non-secret-fixture-worker-config-only" };
const body = () => ({ snapshot: { accountNumber: "123", server: "FixtureDemo", isDemo: true, currency: "USD", balance: 100, equity: 100, freeMargin: 100, usedMargin: 0, floatingProfit: 0, positions: [], history: [], wins: 0, losses: 0, netClosedProfit: 0 }, specifications: { symbol: "GOLD.test", currency: "USD", leverage: 200, tradeAllowed: true, expertAllowed: true, point: .01, tickSize: .01, tickValueLoss: 1, volumeMin: .01, volumeMax: 10, volumeStep: .01, stopsLevelPoints: 10, freezeLevelPoints: 0, spreadPoints: 5, symbols: ["GOLD.test"] } });

test("worker config requires fixed HTTPS origin and a private operator credential", () => {
  for (const url of ["http://worker.invalid", "https://x:y@worker.invalid", "https://worker.invalid/path", "https://worker.invalid/?key=value"]) assert.equal(brokerWorkerConfiguration({ MT5_VPS_BRIDGE_URL: url, MT5_VPS_BRIDGE_SECRET: config.secret }), null);
  assert.ok(brokerWorkerConfiguration({ MT5_VPS_BRIDGE_URL: config.origin, MT5_VPS_BRIDGE_SECRET: config.secret }));
  assert.equal(brokerWorkerConfiguration({ MT5_VPS_BRIDGE_URL: config.origin }), null);
});

test("bound demo verification forwards credentials once but returns neither password nor token", async () => {
  let calls = 0;
  const transport: typeof fetch = async (url, init) => {
    calls++; assert.equal(String(url), "https://worker.invalid/verify");
    assert.equal(init?.redirect, "error");
    const payload = JSON.parse(String(init?.body));
    assert.equal(payload.password, input.password);
    assert.equal(payload.userId, "supabase-fixture-user");
    assert.equal(payload.bridgeToken, undefined);
    return Response.json(body());
  };
  const result = await verifyBoundBrokerAccount(input, "supabase-fixture-user", binding, config, transport);
  assert.equal(calls, 1); assert.equal(result.verified, true); assert.equal(result.tokenChanged, false);
  assert.equal(result.executionEnabled, false);
  assert.ok(!JSON.stringify(result).includes(input.password));
  assert.ok(!JSON.stringify(result).includes(config.secret));
});

test("different bound account/server/symbol and real mode never contact the worker", async () => {
  const transport: typeof fetch = async () => { assert.fail("worker must not be called"); };
  for (const changes of [{ accountId: "999" }, { server: "Other" }, { symbol: "Other" }]) await assert.rejects(verifyBoundBrokerAccount({ ...input, ...changes }, "u", binding, config, transport));
  assert.equal(brokerLoginSchema.safeParse({ ...input, accountMode: "real" }).success, false);
});

test("wrong-account, real-mode, invalid spec and failed worker replies are not verified", async () => {
  for (const mutate of [(v: ReturnType<typeof body>) => { v.snapshot.server = "Other"; }, (v: ReturnType<typeof body>) => { v.snapshot.isDemo = false; }, (v: ReturnType<typeof body>) => { v.specifications.volumeStep = 0; }, (v: ReturnType<typeof body>) => { v.specifications.currency = "EUR"; }]) {
    const value = body(); mutate(value);
    await assert.rejects(verifyBoundBrokerAccount(input, "u", binding, config, async () => Response.json(value)));
  }
  await assert.rejects(verifyBoundBrokerAccount(input, "u", binding, config, async () => new Response("private password must not be echoed", { status: 422 })), (error: Error) => !error.message.includes("private password"));
});
