import assert from "node:assert/strict";
import { test } from "node:test";
import { randomBytes } from "node:crypto";
import { readBrokerCatalog } from "../artifacts/api-server/src/lib/broker-catalog";
import { connectMt5Account, MetaApiError } from "../artifacts/api-server/src/lib/metaapi";
import { verifiedCertificate } from "../artifacts/api-server/src/lib/certificate-record";
import { evaluateAllInOneStrategies } from "../artifacts/api-server/src/lib/strategy-engine";
import { certificatePdf } from "../artifacts/coyn-booster/src/components/cb/certificateExport";
import { isBackendPath, proxyBackend } from "../artifacts/coyn-booster/src/lib/backend-proxy.server";
import { encryptMt5Connection, decryptMt5Connection } from "../artifacts/api-server/src/lib/credential-vault";

const now = Date.parse("2026-12-21T00:00:00Z");
const entry = { broker: "exness", env: "demo", name: "Exact-server-copied-by-operator", source: "https://www.exness.com/", verifiedAt: "2026-12-20T00:00:00Z" };
test("server catalog has no invented default servers", () => assert.deepEqual(readBrokerCatalog("[]", now), []));
test("catalog accepts only current broker-owned verification sources", () => {
  assert.equal(readBrokerCatalog(JSON.stringify([entry]), now).length, 1);
  for (const changed of [{ source: "https://exness.com.unrelated.invalid" }, { source: "http://exness.com" }, { verifiedAt: "2025-01-01T00:00:00Z" }, { verifiedAt: "2027-01-01T00:00:00Z" }]) {
    assert.deepEqual(readBrokerCatalog(JSON.stringify([{ ...entry, ...changed }]), now), []);
  }
});
test("malformed catalog fails rather than fabricating options", () => assert.throws(() => readBrokerCatalog("{}", now)));

test("MT5 connection validates password by POST, never searches another tenant's accounts", async (t) => {
  const original = globalThis.fetch; const token = process.env.METAAPI_TOKEN;
  process.env.METAAPI_TOKEN = randomBytes(32).toString("hex");
  t.after(() => { globalThis.fetch = original; if (token === undefined) delete process.env.METAAPI_TOKEN; else process.env.METAAPI_TOKEN = token; });
  const calls: string[] = [];
  globalThis.fetch = async (_url, init) => {
    calls.push(init?.method || "GET");
    return Response.json({ message: "Invalid credentials" }, { status: 422 });
  };
  await assert.rejects(connectMt5Account({ accountId: "123456", password: randomBytes(16).toString("hex"), server: "Exact-demo-server" }), (error) => error instanceof MetaApiError && error.status === 422);
  assert.deepEqual(calls, ["POST"]);
});
test("missing MT5 execution configuration cannot authenticate an account", async (t) => {
  const token = process.env.METAAPI_TOKEN; delete process.env.METAAPI_TOKEN;
  t.after(() => { if (token) process.env.METAAPI_TOKEN = token; });
  await assert.rejects(connectMt5Account({ accountId: "123456", password: randomBytes(16).toString("hex"), server: "Exact-demo-server" }), (error) => error instanceof MetaApiError && error.status === 503);
});

test("encrypted connection functional round trip is member-bound", () => {
  const old = process.env.CLERK_SECRET_KEY; process.env.CLERK_SECRET_KEY = randomBytes(32).toString("hex");
  try {
    const value = { provider: "metaapi" as const, metaApiAccountId: "fixture-account", region: "new-york", loginLastFour: "3456", accountLogin: "123456", server: "Fixture", platform: "mt5" as const };
    const envelope = encryptMt5Connection("member-a", value);
    assert.deepEqual(decryptMt5Connection("member-a", envelope), value);
    assert.throws(() => decryptMt5Connection("member-b", envelope));
  } finally { if (old === undefined) delete process.env.CLERK_SECRET_KEY; else process.env.CLERK_SECRET_KEY = old; }
});

const session = {
  sessionId: "fixture-session", botName: "Coyn Booster", status: "completed" as const,
  accountId: "123456", accountMode: "demo" as const, currency: "USD", symbol: "R_75", strategyLabel: "Digit Matches",
  startedAt: "2026-12-20T00:00:00Z", endedAt: "2026-12-20T01:00:00Z",
  startBalance: 100, endBalance: 107, trades: 999, wins: 999, losses: 0, netPnl: 9999, peakPnl: 7,
  tradeHistory: [
    { contractId: "1", sessionId: "fixture-session", symbol: "R_75", digit: 5, stake: 1, payout: 9, profit: 8, won: true, closeTime: "2026-12-20T00:10:00Z" },
    { contractId: "2", sessionId: "fixture-session", symbol: "R_75", digit: 4, stake: 1, payout: 0, profit: -1, won: false, closeTime: "2026-12-20T00:11:00Z" },
  ],
};
test("certificate totals are recalculated from settled records, not cached summary", () => {
  const cert = verifiedCertificate(session, "USD");
  assert.equal(cert.netPnl, 7); assert.equal(cert.wins, 1); assert.equal(cert.losses, 1); assert.equal(cert.trades, 2);
});
test("certificates reject active, incomplete and duplicate ledgers", () => {
  assert.throws(() => verifiedCertificate({ ...session, status: "active" }, "USD"));
  assert.throws(() => verifiedCertificate({ ...session, tradeHistory: [] }, "USD"));
  assert.throws(() => verifiedCertificate({ ...session, tradeHistory: [session.tradeHistory[0], session.tradeHistory[0]] }, "USD"));
  assert.throws(() => verifiedCertificate(session, null));
});
test("certificates reject wrong-session and inconsistent P&L", () => {
  for (const change of [{ sessionId: "other-session" }, { profit: 9000 }, { closeTime: "not-a-date" }]) {
    assert.throws(() => verifiedCertificate({ ...session, tradeHistory: [{ ...session.tradeHistory[0], ...change }] }, "USD"));
  }
});
test("PDF has correct object offsets, JPEG byte count and page geometry", () => {
  const bytes = certificatePdf(Uint8Array.from([255, 216, 255, 217]), 1600, 1040);
  const text = new TextDecoder("latin1").decode(bytes);
  assert.ok(text.startsWith("%PDF-1.4")); assert.ok(text.includes("/MediaBox [0 0 1600 1040]"));
  assert.ok(text.includes("/Length 4 >>"));
  const startXref = Number(text.match(/startxref\n(\d+)/)![1]);
  assert.equal(text.slice(startXref, startXref + 4), "xref");
  const offsets = [...text.matchAll(/(\d{10}) 00000 n/g)].map((match) => Number(match[1]));
  offsets.forEach((offset, index) => assert.equal(text.slice(offset, offset + 7), `${index + 1} 0 obj`));
});

test("strategy is deterministic and waits for sufficient candles", () => {
  assert.equal(evaluateAllInOneStrategies("XAUUSDm", []).bias, "WAIT");
  const candles = Array.from({ length: 60 }, (_, i) => ({ open: 100 + i, high: 102 + i, low: 99 + i, close: 101 + i }));
  assert.deepEqual(evaluateAllInOneStrategies("XAUUSDm", candles), evaluateAllInOneStrategies("XAUUSDm", candles));
});
test("flat prices are neutral; malformed market data cannot emit an entry", () => {
  const candles = Array.from({ length: 60 }, () => ({ open: 100, high: 100, low: 100, close: 100 }));
  const flat = evaluateAllInOneStrategies("XAUUSDm", candles);
  assert.equal(flat.rsi14, 50); assert.equal(flat.bias, "WAIT");
  for (const changed of [{ close: NaN }, { high: 50 }, { low: -1 }]) {
    const result = evaluateAllInOneStrategies("XAUUSDm", [...candles.slice(1), { ...candles[0], ...changed }]);
    assert.equal(result.bias, "WAIT"); assert.equal(result.confluence, 0);
  }
});

test("backend proxy only handles its exact route prefixes", () => {
  assert.equal(isBackendPath("/api/cb/client/state"), true);
  assert.equal(isBackendPath("/api/__clerk/v1/client"), true);
  for (const path of ["/api/admin-users", "/api/cb-evil", "//unrelated.invalid/api/cb/"]) assert.equal(isBackendPath(path), false);
});
test("missing backend yields an explicit 503", async (t) => {
  const old = process.env.BACKEND_API_URL; delete process.env.BACKEND_API_URL;
  t.after(() => { if (old) process.env.BACKEND_API_URL = old; });
  assert.equal((await proxyBackend(new Request("https://app.invalid/api/cb/client/state"))).status, 503);
});
test("backend proxy forwards only necessary credentials to the fixed target; never follows redirects", async (t) => {
  const old = process.env.BACKEND_API_URL, originalFetch = globalThis.fetch;
  process.env.BACKEND_API_URL = "https://backend.invalid";
  t.after(() => { globalThis.fetch = originalFetch; if (old === undefined) delete process.env.BACKEND_API_URL; else process.env.BACKEND_API_URL = old; });
  globalThis.fetch = async (url, init) => {
    assert.equal(String(url), "https://backend.invalid/api/cb/client/state");
    assert.equal(init?.redirect, "manual");
    assert.equal(new Headers(init?.headers).get("x-forwarded-host"), "app.invalid");
    assert.equal(new Headers(init?.headers).get("x-untrusted"), null);
    return new Response(null, { status: 302, headers: { location: "https://unrelated.invalid" } });
  };
  assert.equal((await proxyBackend(new Request("https://app.invalid/api/cb/client/state", { headers: { "x-untrusted": "ignored" } }))).status, 503);
});

test("real-money Deriv order entry is blocked before any network call", async () => {
  const { executeDerivDigitTrade } = await import("../artifacts/api-server/src/lib/deriv");
  await assert.rejects(executeDerivDigitTrade({ mode: "real", symbol: "R_75", strategy: "auto", stake: 1 }), /disabled/);
});
test("realized digit payouts distinguish a loss from the potential quote", async () => {
  const { settledDigitPayout } = await import("../artifacts/api-server/src/lib/deriv");
  assert.equal(settledDigitPayout(1, -1), 0);
  assert.equal(settledDigitPayout(1, 7.93), 8.93);
  assert.throws(() => settledDigitPayout(1, NaN));
  assert.throws(() => settledDigitPayout(1, -2));
});
test("production callback origin is configured, HTTPS, and never taken from the request host", async (t) => {
  const { appOrigin } = await import("../artifacts/coyn-booster/src/lib/app-origin.server");
  const oldNode = process.env.NODE_ENV, oldApp = process.env.APP_URL, oldPublic = process.env.VITE_PUBLIC_APP_URL;
  t.after(() => {
    for (const [name, old] of [["NODE_ENV", oldNode], ["APP_URL", oldApp], ["VITE_PUBLIC_APP_URL", oldPublic]]) {
      if (old === undefined) delete process.env[name!]; else process.env[name!] = old;
    }
  });
  process.env.NODE_ENV = "production"; delete process.env.APP_URL; delete process.env.VITE_PUBLIC_APP_URL;
  assert.throws(() => appOrigin("https://untrusted.invalid"));
  process.env.APP_URL = "http://app.invalid"; assert.throws(() => appOrigin());
  process.env.APP_URL = "https://app.invalid/callback"; assert.throws(() => appOrigin());
  process.env.APP_URL = "https://app.invalid"; assert.equal(appOrigin("https://untrusted.invalid"), "https://app.invalid");
});
