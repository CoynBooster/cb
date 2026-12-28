import assert from "node:assert/strict";
import { test } from "node:test";
import type pg from "pg";
import { checkFxapisReadiness } from "../artifacts/coyn-booster/src/lib/fxapis-readiness.server";
import {
  cancelPendingDemoOrder,
  getTickwireExecutionConfigStatus,
  runBrokerDemoAcceptanceTest,
  verifyPinnedDemoAccount,
} from "../artifacts/coyn-booster/src/lib/tickwire-execution.server";
import { runTickwireWorkerCycle } from "../artifacts/coyn-booster/src/lib/tickwire-worker.server";
import { siteApi, startTickwireDemoEngine } from "../artifacts/coyn-booster/src/lib/site-api.server";

const env = {
  CB_TRADING_PROVIDER: "fxapis",
  FXAPIS_KEY: "fixture_secret",
  FXAPIS_ACCOUNT_ID: "4b1071a9-2f4c-47b4-a4b7-7f9284efe5a5",
  FXAPIS_EXPECTED_LOGIN: "486547667",
  FXAPIS_EXPECTED_SERVER: "Exness-MT5Trial10",
  FXAPIS_SYMBOL: "XAUUSDm",
};
const account = {
  id: env.FXAPIS_ACCOUNT_ID, login: env.FXAPIS_EXPECTED_LOGIN,
  server: env.FXAPIS_EXPECTED_SERVER, environment: "demo",
};

test("FXAPIS readiness uses only pinned GETs and never enables execution", async () => {
  const calls: string[] = [];
  const fetcher: typeof fetch = async (input, init) => {
    calls.push(String(input));
    assert.equal(init?.method, "GET");
    assert.equal(new Headers(init?.headers).get("authorization"), "Bearer fixture_secret");
    assert.equal(init?.redirect, "error");
    return Response.json({ data: calls.length === 1 ? account : { state: "ready" } });
  };
  const result = await checkFxapisReadiness(env, fetcher);
  assert.equal(result.ok, true);
  assert.equal(result.demoVerified, true);
  assert.equal(result.executionReady, false);
  assert.equal(result.currency, null);
  assert.match(result.currencyBlocker!, /currency has not been verified/);
  assert.deepEqual(calls, [
    `https://api.fxapis.com/v1/accounts/${env.FXAPIS_ACCOUNT_ID}`,
    `https://api.fxapis.com/v1/accounts/${env.FXAPIS_ACCOUNT_ID}/status`,
  ]);
  assert.ok(!JSON.stringify(result).includes(env.FXAPIS_KEY));
});

test("FXAPIS currency readiness reports ZAR and never enables USD execution", async () => {
  for (const [currency, expected] of [["ZAR", /unsupported for ZAR/], ["USD", null], [null, /not been verified/]] as const) {
    const result = await checkFxapisReadiness(env, async (input) =>
      Response.json({ data: String(input).endsWith("/status") ? { state: "ready" } : { ...account, currency } }));
    assert.equal(result.currency, currency);
    assert.equal(result.executionReady, false);
    if (expected) assert.match(result.currencyBlocker!, expected);
    else assert.equal(result.currencyBlocker, null);
  }
});

test("FXAPIS refuses mismatched pins, non-demo identity, malformed and unavailable responses", async () => {
  let calls = 0;
  const never: typeof fetch = async () => { calls++; throw Error("unexpected"); };
  for (const change of [
    { FXAPIS_ACCOUNT_ID: "other" }, { FXAPIS_EXPECTED_LOGIN: "1" },
    { FXAPIS_EXPECTED_SERVER: "other" }, { FXAPIS_SYMBOL: "XAUUSD" }, { FXAPIS_KEY: "" },
    { CB_TRADING_PROVIDER: "tickwire" },
  ]) {
    assert.equal((await checkFxapisReadiness({ ...env, ...change }, never)).ok, false);
  }
  assert.equal(calls, 0);
  for (const bad of [
    { ...account, id: "other" }, { ...account, login: "1" },
    { ...account, server: "other" }, { ...account, environment: "live" },
    { ...account, environment: undefined }, {}, null,
  ]) {
    let count = 0;
    const result = await checkFxapisReadiness(env, async () => {
      count++;
      return Response.json({ data: bad });
    });
    assert.equal(result.ok, false);
    assert.equal(count, 1);
  }
  const failedStatus = await checkFxapisReadiness(env, async (input) =>
    String(input).endsWith("/status") ? new Response("", { status: 503 }) : Response.json({ data: account }));
  assert.equal(failedStatus.ok, false);
  const unexpectedState = await checkFxapisReadiness(env, async (input) =>
    Response.json({ data: String(input).endsWith("/status") ? { state: env.FXAPIS_KEY } : account }));
  assert.equal(unexpectedState.state, "other");
  assert.ok(!JSON.stringify(unexpectedState).includes(env.FXAPIS_KEY));
  assert.equal((await checkFxapisReadiness(env, never)).ok, false);
});

test("FXAPIS selection disarms Tickwire even with accepted session and old credentials", async () => {
  const mixed = {
    ...env, TICKWIRE_API_KEY: "tw_ro_fixture", TICKWIRE_TRADING_API_KEY: "tw_live_fixture",
    TICKWIRE_WEBHOOK_SECRET: "fixture_secret_long", TICKWIRE_ACCOUNT_ID: "fixture",
    CB_TICKWIRE_EXPECTED_LOGIN: "123", CB_TICKWIRE_EXPECTED_SERVER: "server", CB_TICKWIRE_SYMBOLS: "XAUUSD",
  };
  assert.equal(getTickwireExecutionConfigStatus(mixed, { brokerDemoAcceptedAt: "2026-01-01" }).autonomousExecutionReady, false);
  let calls = 0;
  const fetcher: typeof fetch = async () => { calls++; throw Error("unexpected"); };
  assert.equal((await verifyPinnedDemoAccount(mixed, "trade", fetcher)).ok, false);
  assert.equal((await cancelPendingDemoOrder(mixed, "ticket", "key", fetcher)).ok, false);
  const pool = { query: async () => { throw Error("unexpected database query"); } } as unknown as pg.Pool;
  assert.equal((await runBrokerDemoAcceptanceTest(mixed, pool, "owner", "XAUUSD", fetcher)).ok, false);
  assert.equal((await runTickwireWorkerCycle(pool, mixed, "worker", fetcher)).status, "IDLE");
  assert.equal((await startTickwireDemoEngine("owner", mixed, {})).status, 409);
  assert.equal(calls, 0);
});

test("FXAPIS readiness endpoint requires website authentication", async () => {
  const response = await siteApi(new Request("https://app.invalid/api/cb/owner/fxapis-readiness"));
  assert.equal(response.status, 401);
});
