import assert from "node:assert/strict";
import { test } from "node:test";
import { computeAutoLot } from "../artifacts/coyn-booster/src/lib/normalize-broker-lot";
import { activateWebhook } from "../artifacts/coyn-booster/src/lib/tickwire-accounts.server";

const gold = {
  balance: 700, equity: 700, freeMargin: 700, leverage: 2000, riskPercent: 2, tickets: 1,
  stopDistance: 2, price: 3650, tickSize: 0.001, tickValue: 0.1,
  minVolume: 0.01, maxVolume: 200, volumeStep: 0.01,
};

test("auto lot follows the account size and splits risk across the orders", () => {
  assert.equal(computeAutoLot(gold).lot, 0.07); // $14 risk / $200 per lot
  assert.equal(computeAutoLot({ ...gold, balance: 7000, equity: 7000, freeMargin: 7000 }).lot, 0.7);
  assert.equal(computeAutoLot({ ...gold, tickets: 6 }).lot, 0.01);
  assert.equal(computeAutoLot({ ...gold, equity: 350 }).lot, 0.03); // floating losses shrink size
});

test("auto lot respects free margin and says when only the minimum or nothing fits", () => {
  // margin per lot = 365000 / 100 = 3650; 30% of 100 free = 30
  assert.equal(computeAutoLot({ ...gold, leverage: 100, freeMargin: 100 }).lot, null);
  assert.equal(computeAutoLot({ ...gold, leverage: 100, freeMargin: 200 }).lot, 0.01);
  const small = computeAutoLot({ ...gold, balance: 50, equity: 50 });
  assert.equal(small.lot, null);
  assert.match(small.note, /minimum lot would exceed/);
  assert.equal(computeAutoLot({ ...gold, tickValue: Number.NaN }).lot, null);
  assert.equal(computeAutoLot({ ...gold, balance: 1e9, equity: 1e9, freeMargin: 1e9 }).lot, 200);
});

const env = {
  TICKWIRE_TRADING_API_KEY: "tw_live_fixture",
  TICKWIRE_WEBHOOK_SECRET: "whsec_fixture_secret_value",
  APP_URL: "https://example.onrender.com",
};
function provider(revealed: string, rotateStatus = 200) {
  const requests: { method: string; path: string; hasApiKey: boolean }[] = [];
  const fetcher: typeof fetch = async (input, init) => {
    const url = String(input);
    requests.push({
      method: init?.method || "GET",
      path: url.split("/").at(-1)!,
      hasApiKey: new Headers(init?.headers).has("X-API-Key"),
    });
    if (url.endsWith("reveal-secret")) return Response.json({ secret: revealed });
    if (url.endsWith("/v1/webhooks")) return Response.json([{ id: "wh_1", url: "https://example.onrender.com/api/tickwire-webhook", active: true }]);
    if (url.endsWith("rotate-secret") && rotateStatus !== 200) {
      return Response.json({ code: "invalid_request", message: `bad ${env.TICKWIRE_WEBHOOK_SECRET}` }, { status: rotateStatus });
    }
    return Response.json({});
  };
  return { requests, fetcher };
}

test("activating an endpoint that already has this secret changes nothing", async () => {
  const hook = provider(env.TICKWIRE_WEBHOOK_SECRET);
  assert.deepEqual(await activateWebhook(env, hook.fetcher), { url: "https://example.onrender.com/api/tickwire-webhook", updated: false });
  assert.deepEqual(hook.requests.map((request) => [request.method, request.path]), [["GET", "webhooks"], ["GET", "reveal-secret"]]);
  assert.ok(hook.requests.every((request) => request.hasApiKey));
});

test("a refused secret change explains why without echoing the secret", async () => {
  await assert.rejects(activateWebhook(env, provider("whsec_other", 400).fetcher), (error: Error) => {
    assert.match(error.message, /HTTP 400.*invalid_request/);
    assert.ok(!error.message.includes(env.TICKWIRE_WEBHOOK_SECRET));
    return true;
  });
});
