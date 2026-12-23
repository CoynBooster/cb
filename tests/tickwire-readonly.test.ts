import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { checkTickwireReadOnly } from "../artifacts/coyn-booster/src/lib/tickwire-readonly.server";

const key = `tw_ro_${"fixture_only".repeat(4)}`;
const env = {
  TICKWIRE_API_KEY: key,
  TICKWIRE_ACCOUNT_ID: "tickwire-fixture-account",
  CB_TICKWIRE_EXPECTED_LOGIN: "12345678",
  CB_TICKWIRE_EXPECTED_SERVER: "Exness-Demo",
  CB_TICKWIRE_SYMBOLS: "XAUUSD,BTCUSD",
};
const account = {
  platform: "mt5",
  type: "ACCOUNT_TRADE_MODE_DEMO",
  login: 12345678,
  server: "Exness-Demo",
  broker: "Exness",
};
const spec = (symbol: string) => ({
  symbol,
  minVolume: 0.01,
  maxVolume: 100,
  volumeStep: 0.01,
});

function fixtureFetch(options: { symbols?: string[]; account?: Record<string, unknown>; reject?: number } = {}) {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const fetcher: typeof fetch = async (input, init) => {
    const url = String(input);
    calls.push({ url, init });
    if (options.reject) return new Response("sensitive provider body", { status: options.reject });
    if (url.endsWith("/account-information")) return Response.json(options.account ?? account);
    if (url.endsWith("/symbols")) return Response.json(options.symbols ?? ["XAUUSD", "BTCUSD"]);
    if (url.endsWith("/specification")) {
      const symbol = decodeURIComponent(url.split("/symbols/")[1].split("/")[0]);
      return Response.json(spec(symbol));
    }
    return new Response("Not found", { status: 404 });
  };
  return { fetcher, calls };
}

test("read-only check verifies one pinned Exness demo and both symbol specifications", async () => {
  const { fetcher, calls } = fixtureFetch();
  const result = await checkTickwireReadOnly(env, fetcher);
  assert.equal(result.state, "connected");
  assert.equal(result.accountVerified, true);
  assert.deepEqual(result.symbols?.map((item) => [item.symbol, item.available, item.specificationVerified]), [
    ["XAUUSD", true, true],
    ["BTCUSD", true, true],
  ]);
  assert.equal(calls.length, 4);
  assert.ok(calls.every(({ url }) => url.startsWith("https://api.tickwire.io/users/current/accounts/tickwire-fixture-account/")));
  assert.ok(calls.every(({ init }) => init?.method === "GET"));
  assert.ok(calls.every(({ init }) => init?.redirect === "error"));
  assert.ok(calls.every(({ init }) => new Headers(init?.headers).get("auth-token") === key));
  assert.ok(!JSON.stringify(result).includes(key));
});

test("gold-only configuration verifies the account without claiming Bitcoin acceptance", async () => {
  const { fetcher, calls } = fixtureFetch({ symbols: ["XAUUSD"] });
  const result = await checkTickwireReadOnly({ ...env, CB_TICKWIRE_SYMBOLS: "XAUUSD" }, fetcher);
  assert.equal(result.state, "connected");
  assert.deepEqual(result.symbols?.map((item) => item.symbol), ["XAUUSD"]);
  assert.equal(calls.length, 3);
});

test("no network call occurs unless the configured key is read-only", async () => {
  let calls = 0;
  const fetcher: typeof fetch = async () => {
    calls += 1;
    return Response.json(account);
  };
  const result = await checkTickwireReadOnly({ ...env, TICKWIRE_API_KEY: "tw_live_fixture" }, fetcher);
  assert.equal(result.state, "blocked");
  assert.equal(result.errorCode, "READ_ONLY_KEY_REQUIRED");
  assert.equal(calls, 0);
});

test("account mismatch fails closed without returning provider account details", async () => {
  const { fetcher, calls } = fixtureFetch({ account: { ...account, login: 99999999 } });
  const result = await checkTickwireReadOnly(env, fetcher);
  assert.equal(result.state, "blocked");
  assert.equal(result.errorCode, "ACCOUNT_BINDING_MISMATCH");
  assert.equal(calls.length, 1);
  assert.ok(!JSON.stringify(result).includes("99999999"));
});

test("missing symbol or malformed specification blocks the read-only check", async () => {
  const missing = await checkTickwireReadOnly(env, fixtureFetch({ symbols: ["XAUUSD"] }).fetcher);
  assert.equal(missing.state, "blocked");
  assert.equal(missing.symbols?.[1].available, false);

  const invalidSpecFetcher: typeof fetch = async (input, init) => {
    const url = String(input);
    if (url.endsWith("/account-information")) return Response.json(account);
    if (url.endsWith("/symbols")) return Response.json(["XAUUSD", "BTCUSD"]);
    return Response.json({ ...spec("XAUUSD"), volumeStep: 0 });
  };
  const invalidSpec = await checkTickwireReadOnly(env, invalidSpecFetcher);
  assert.equal(invalidSpec.state, "blocked");
  assert.equal(invalidSpec.symbols?.[0].specificationVerified, false);
});

test("provider failures are sanitized and missing settings are listed without values", async () => {
  const rejected = await checkTickwireReadOnly(env, fixtureFetch({ reject: 403 }).fetcher);
  assert.equal(rejected.state, "blocked");
  assert.equal(rejected.errorCode, "PROVIDER_AUTH_OR_ACCOUNT_UNAVAILABLE");
  assert.ok(!JSON.stringify(rejected).includes("sensitive provider body"));

  let called = false;
  const missing = await checkTickwireReadOnly({}, async () => {
    called = true;
    return Response.json({});
  });
  assert.equal(missing.state, "not_configured");
  assert.ok(missing.missing?.includes("TICKWIRE_API_KEY"));
  assert.equal(called, false);
});

test("Tickwire status endpoint uses active siteApi owner auth instead of legacy profiles auth", () => {
  const siteApiSource = readFileSync(new URL("../artifacts/coyn-booster/src/lib/site-api.server.ts", import.meta.url), "utf8");
  const routeSource = readFileSync(new URL("../artifacts/coyn-booster/src/routes/api/tickwire-status.ts", import.meta.url), "utf8");
  assert.ok(siteApiSource.includes('path === "/api/cb/owner/tickwire-status"'));
  assert.ok(routeSource.includes('siteApi'));
  assert.ok(!routeSource.includes("server-auth.server"));
});
