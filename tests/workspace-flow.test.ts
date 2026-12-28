import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { matchBrokerSymbolCandidates } from "../artifacts/coyn-booster/src/lib/bot-workspace";
import { DEFAULT_BOT_SWITCHES } from "../artifacts/coyn-booster/src/lib/bot-switches";
import { runTickwireWorkerCycle } from "../artifacts/coyn-booster/src/lib/tickwire-worker.server";
import { reconcileDemoAccount, verifyPinnedDemoAccount } from "../artifacts/coyn-booster/src/lib/tickwire-execution.server";
import { readCachedOpenRouterPricingMap } from "../artifacts/coyn-booster/src/lib/bot-workspace.server";
import { createSchemaInitializer } from "../artifacts/coyn-booster/src/lib/ensure-schema.server";
import type { Pool } from "pg";

const NOW = Date.UTC(2026, 11, 24, 14, 0, 0);

test("schema initialization coalesces repeated calls and retries after a failure", async () => {
  let calls = 0;
  let rejectFirst!: (error: Error) => void;
  const first = new Promise<never>((_, reject) => { rejectFirst = reject; });
  const pool = {
    query: () => {
      calls++;
      return calls === 1 ? first : Promise.resolve({ rows: [] });
    },
  } as unknown as Pool;
  const ensure = createSchemaInitializer("TEST SCHEMA");
  const requests = [ensure(pool), ensure(pool)];
  assert.equal(calls, 1);
  rejectFirst(new Error("database unavailable"));
  const failed = await Promise.allSettled(requests);
  assert.ok(failed.every((result) => result.status === "rejected"));
  await Promise.all([ensure(pool), ensure(pool)]);
  assert.equal(calls, 2);
  await ensure(pool);
  assert.equal(calls, 2);
  let otherCalls = 0;
  const otherPool = {
    query: () => {
      otherCalls++;
      return Promise.resolve({ rows: [] });
    },
  } as unknown as Pool;
  await Promise.all([ensure(otherPool), ensure(otherPool)]);
  assert.equal(otherCalls, 1);
});

test("demo verification reports actionable Tickwire failures without exposing response bodies", async () => {
  const env = {
    TICKWIRE_API_KEY: "tw_ro_example",
    TICKWIRE_ACCOUNT_ID: "demo_account",
    CB_TICKWIRE_EXPECTED_LOGIN: "12345",
    CB_TICKWIRE_EXPECTED_SERVER: "Demo-Server",
  };
  for (const [status, message] of [
    [401, /read-only key.*HTTP 401/],
    [403, /read-only key.*HTTP 403/],
    [404, /account.*HTTP 404/],
    [429, /rate limiting.*HTTP 429/],
    [503, /HTTP 503/],
  ] as const) {
    const result = await verifyPinnedDemoAccount(env, "read", async () => Response.json({ secret: "private-provider-data" }, { status }));
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.match(result.message, message);
      assert.ok(!result.message.includes("private-provider-data"));
    }
  }
  const offline = await verifyPinnedDemoAccount(env, "read", async () => { throw new Error("private-network-detail"); });
  assert.equal(offline.ok, false);
  if (!offline.ok) {
    assert.equal(offline.errorCode, "TICKWIRE_UNREACHABLE");
    assert.match(offline.message, /timed out or could not reach/);
    assert.ok(!offline.message.includes("private-network-detail"));
  }
  const invalid = await verifyPinnedDemoAccount(env, "read", async () => Response.json(null));
  assert.equal(invalid.ok, false);
  if (!invalid.ok) assert.match(invalid.message, /invalid account response/);
});

test("workspace pricing never waits for a slow catalog and does not invent missing prices", async () => {
  const ids = ["google/gemma-4-31b-it:free", "missing-price", "unlisted"];
  let resolveResponse!: (response: Response) => void;
  let calls = 0;
  const fetcher: typeof fetch = async () => {
    calls++;
    return new Promise<Response>((resolve) => { resolveResponse = resolve; });
  };
  assert.deepEqual(readCachedOpenRouterPricingMap(ids, fetcher), {
    "google/gemma-4-31b-it:free": null, "missing-price": null, unlisted: null,
  });
  readCachedOpenRouterPricingMap(ids, fetcher);
  assert.equal(calls, 1);
  resolveResponse(Response.json({ data: [
    { id: ids[0], pricing: { prompt: "0", completion: "0" } },
    { id: ids[1], pricing: { prompt: null, completion: "0" } },
  ] }));
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(readCachedOpenRouterPricingMap(ids, fetcher), {
    "google/gemma-4-31b-it:free": { input: 0, output: 0 }, "missing-price": null, unlisted: null,
  });
});

test("symbol candidates never cross family or digit boundaries (Weltrade FX Vol / FlipX safety)", () => {
  const brokerSymbols = ["FX Vol 20", "FX Vol 200", "SFX Vol 20", "FlipX 1", "FlipX 2", "FX Vol 20m"];
  const typed = matchBrokerSymbolCandidates("fx vol 20", brokerSymbols);
  assert.equal(typed.exact, null, "case difference must be confirmed, not silently treated as exact");
  assert.equal(typed.candidates[0], "FX Vol 20");
  assert.ok(!typed.candidates.includes("SFX Vol 20"));
  assert.ok(!typed.candidates.includes("FX Vol 200"));

  const fx1 = matchBrokerSymbolCandidates("FX Vol 1", brokerSymbols);
  assert.ok(!fx1.candidates.includes("FX Vol 20"), "FX Vol 1 must not suggest FX Vol 20");

  const fx20 = matchBrokerSymbolCandidates("FX Vol 20", brokerSymbols);
  assert.equal(fx20.exact, "FX Vol 20");
  assert.deepEqual(fx20.candidates, ["FX Vol 20m"], "broker suffix candidate is shown for explicit confirmation only");

  const xau = matchBrokerSymbolCandidates("XAUUSD", ["XAUUSDm", "XAUEUR"]);
  assert.equal(xau.exact, null);
  assert.ok(xau.candidates.includes("XAUUSDm"));
  assert.ok(!xau.candidates.includes("XAUEUR"));
});

test("pinned demo verification accepts Weltrade demo login+server and rejects real accounts on any broker", async () => {
  const env = {
    TICKWIRE_API_KEY: `tw_ro_${"readkey123".repeat(2)}`,
    TICKWIRE_ACCOUNT_ID: "acc_weltrade_demo_1",
    CB_TICKWIRE_EXPECTED_LOGIN: "778899",
    CB_TICKWIRE_EXPECTED_SERVER: "Weltrade-Demo",
  };
  const makeFetch = (type: string): typeof fetch => async (input) => {
    const url = String(input);
    if (url.endsWith("/account-information")) {
      return Response.json({
        platform: "mt5", type, login: 778899, server: "Weltrade-Demo", broker: "Weltrade",
        currency: "USD", balance: 250, equity: 250, margin: 0, freeMargin: 250, leverage: 500,
      });
    }
    if (url.endsWith("/positions") || url.endsWith("/orders")) return Response.json([]);
    return new Response("Not found", { status: 404 });
  };
  const okDemo = await reconcileDemoAccount(env, makeFetch("ACCOUNT_TRADE_MODE_DEMO"));
  assert.equal(okDemo.ok, true, okDemo.message);
  assert.equal(okDemo.account?.broker, "Weltrade");

  const blockedReal = await reconcileDemoAccount(env, makeFetch("ACCOUNT_TRADE_MODE_REAL"));
  assert.equal(blockedReal.ok, false);
  assert.equal(blockedReal.errorCode, "DEMO_IDENTITY_MISMATCH");

  // Wrong server pin must also fail
  const wrongServerFetch: typeof fetch = async () =>
    Response.json({ platform: "mt5", type: "ACCOUNT_TRADE_MODE_DEMO", login: 778899, server: "Weltrade-Live", broker: "Weltrade", currency: "USD", balance: 1, equity: 1, margin: 0, freeMargin: 1 });
  const wrongServer = await reconcileDemoAccount(env, wrongServerFetch);
  assert.equal(wrongServer.ok, false);
});

function makeWorkerHarness(accountId: string, aiReply: "BUY" | "MALFORMED" | null, withKey: boolean, gateway: "openrouter" | "routerlab" = "openrouter") {
  const sessionState: Record<string, unknown> = {
    running: true,
    profitTargetUsd: 0,
    startingBalance: 10_000,
    sessionStartedAt: new Date(NOW - 3600_000).toISOString(),
    pairConfig: { "FX Vol 20": { lot: 0.01, orders: 1, enabled: true, auto: true } },
    symbol: "FX Vol 20",
    watchlist: ["FX Vol 20"],
    brokerDemoAcceptedAt: "2026-12-01T00:00:00Z",
    restrictRiskCaps: true,
  };
  const intents = new Map<string, { requestHash: string; status: string }>();
  const db = {
    state: sessionState,
    async query(sql: string, params: unknown[] = []) {
      if (/SELECT account_id, login, server/.test(sql)) {
        return { rows: [{ account_id: accountId, login: "778899", server: "Weltrade-Demo" }] };
      }
      if (/SELECT state FROM public\.cb_tickwire_account_sessions/.test(sql)) return { rows: [{ state: db.state }] };
      if (/INSERT INTO public\.cb_tickwire_account_sessions/.test(sql)) {
        db.state = JSON.parse(String(params[1])) as Record<string, unknown>;
      }
      if (/SELECT request_hash,status FROM public\.cb_tickwire_account_intents/.test(sql)) {
        const row = intents.get(String(params[1]));
        return { rows: row ? [{ request_hash: row.requestHash, status: row.status }] : [] };
      }
      if (/SELECT 1 FROM public\.cb_tickwire_account_intents/.test(sql)) {
        const openPending = [...intents.values()].some((i) => ["PENDING", "PARTIAL", "UNKNOWN"].includes(i.status));
        return { rows: openPending ? [{ "?column?": 1 }] : [] };
      }
      if (/INSERT INTO public\.cb_tickwire_account_intents/.test(sql)) {
        intents.set(String(params[1]), { requestHash: String(params[2]), status: "PENDING" });
        return { rows: [] };
      }
      if (/UPDATE public\.cb_tickwire_account_intents/.test(sql)) {
        const row = intents.get(String(params[1]));
        if (row) row.status = String(params[2]);
        return { rows: [] };
      }
      if (/INSERT INTO public\.cb_tickwire_worker_leases/.test(sql)) return { rows: [{ worker_id: String(params[1] ?? "test") }] };
      if (/FROM public\.cb_site_trade_policy/.test(sql)) {
        return { rows: [{ max_orders: 1, order_limit_enabled: true, risk_limit_enabled: true, risk_limit_percent: 1, spread_filter_enabled: false, switches: { ...DEFAULT_BOT_SWITCHES, sessionFilter: false, allowAnyBrokerSymbol: true } }] };
      }
      if (/SELECT selection, model_checks, updated_at FROM public\.cb_ai_brain_config/.test(sql)) {
        return { rows: [{
          selection: {
            enabled: true,
            primaryModelId: gateway === "routerlab" ? "gpt-6-luna-trial" : "openai/gpt-5.5",
            reviewerModelIds: [],
            modelRoles: { "openai/gpt-5.5": "primary_analyst" },
            reviewMode: "primary_only",
            dailySpendCapUsd: 5,
            monthlySpendCapUsd: 50,
            lowBalanceWarnUsd: 1,
            requestTimeoutMs: 5000,
            maxRetries: 0,
          },
          model_checks: {},
          updated_at: null,
        }] };
      }
      return { rows: [] };
    },
    async connect() {
      return { query: db.query, release() {} };
    },
  };

  const orders: Array<Record<string, unknown>> = [];
  const env: Record<string, string> = {
    TICKWIRE_API_KEY: `tw_ro_${"readkey123".repeat(2)}`,
    TICKWIRE_TRADING_API_KEY: `tw_live_${"tradekey123".repeat(2)}`,
    TICKWIRE_WEBHOOK_SECRET: "fixture_webhook_secret_1234",
    TICKWIRE_ACCOUNT_ID: accountId,
    CB_TICKWIRE_EXPECTED_LOGIN: "778899",
    CB_TICKWIRE_EXPECTED_SERVER: "Weltrade-Demo",
    CB_TICKWIRE_SYMBOLS: "FX Vol 20",
  };
  if (withKey) {
    if (gateway === "routerlab") env.ROUTERLAB_API_KEY = "fixture-routerlab-key";
    else env.OPENROUTER_API_KEY = "sk-or-test-fixture-key-123456789";
  }

  const fetcher: typeof fetch = async (input, init) => {
    const url = String(input);
    if (url.includes("openrouter.ai/api/v1/chat/completions") || url === "https://api.routerlab.ch/v1/chat/completions") {
      if (gateway === "routerlab") {
        assert.equal(url, "https://api.routerlab.ch/v1/chat/completions");
        assert.equal(new Headers(init?.headers).get("authorization"), "Bearer fixture-routerlab-key");
        assert.equal(JSON.parse(String(init?.body)).model, "gpt-6-luna-trial");
      }
      if (aiReply === null) return Response.json({ error: { message: "timeout" } }, { status: 503 });
      const decisionObj = aiReply === "BUY"
        ? { decision: "BUY", symbol: "FX Vol 20", timeframe: "M5", reason: "Order block retest with clean momentum structure.", confidence: 80, stopLoss: 92, takeProfit: 114, timestampMs: NOW, expiresAtMs: NOW + 45_000, invalidation: "Below 92." }
        : { decision: "BUY" };
      return Response.json({ model: gateway === "routerlab" ? "gpt-6-luna-trial" : "openai/gpt-5.5", usage: { prompt_tokens: 120, completion_tokens: 40, cost: 0.001 }, choices: [{ message: { content: JSON.stringify(decisionObj) } }] });
    }
    if (url.endsWith("/account-information")) {
      return Response.json({
        platform: "mt5", type: "ACCOUNT_TRADE_MODE_DEMO", login: 778899, server: "Weltrade-Demo", broker: "Weltrade",
        currency: "USD", balance: 10_000, equity: 10_000, margin: 0, freeMargin: 10_000, leverage: 500,
      });
    }
    if (url.endsWith("/positions")) return Response.json([]);
    if (url.endsWith("/orders")) return Response.json([]);
    if (url.endsWith("/specification")) {
      return Response.json({ minVolume: 0.01, maxVolume: 10, volumeStep: 0.01, digits: 2, point: 0.01, stopsLevel: 10, tickSize: 0.01, contractSize: 1 });
    }
    if (url.endsWith("/current-price")) {
      return Response.json({ symbol: "FX Vol 20", bid: 100, ask: 100.2, lossTickValue: 1, timeMs: NOW });
    }
    if (url.includes("/candles")) {
      const tfMatch = url.match(/timeframes\/(1m|5m|15m)\//);
      const tfSec = tfMatch?.[1] === "5m" ? 300 : tfMatch?.[1] === "15m" ? 900 : 60;
      const bars = Array.from({ length: 40 }, (_, i) => {
        const t = Math.floor(NOW / 1000) - (40 - i) * tfSec;
        const base = 100 + Math.sin(i / 3) * 1.5;
        return { time: t, open: base, high: base + 1.2, low: base - 1.2, close: base + 0.4 };
      });
      return Response.json(bars);
    }
    if (url.includes("/history-deals/")) return Response.json([]);
    if (url.endsWith("/trade") && init?.method === "POST") {
      orders.push(JSON.parse(String(init.body)));
      return Response.json({ outcome: "applied", numericCode: 10009, orderId: `ord_${orders.length}` });
    }
    return Response.json({ message: "unhandled" }, { status: 404 });
  };

  return { db, env, fetcher, orders };
}

test("AI Brain worker opens ZERO trades when OpenRouter key is missing and reports honest reason", async () => {
  const h = makeWorkerHarness("acc_no_key_fixture", "BUY", false);
  const res = await runTickwireWorkerCycle(h.db as never, h.env, "test-worker", h.fetcher, NOW);
  assert.equal(res.status, "NO_SIGNAL");
  assert.equal(h.orders.length, 0);
  assert.match(String(h.db.state.lastSignalSummary || res.summary), /OPENROUTER_API_KEY|monitor|waiting|AI/i);
});

test("AI Brain worker executes a schema-valid current BUY on verified Weltrade symbol with SL/TP and blocks duplicate on same bar", async () => {
  const h = makeWorkerHarness("acc_valid_buy_fixture", "BUY", true);
  const res = await runTickwireWorkerCycle(h.db as never, h.env, "test-worker", h.fetcher, NOW);
  assert.equal(h.orders.length, 1, `expected 1 AI order, got ${h.orders.length} (${res.status}: ${res.summary})`);
  const order = h.orders[0];
  assert.equal(order.symbol, "FX Vol 20");
  assert.equal(order.actionType, "ORDER_TYPE_BUY");
  assert.ok(Number(order.stopLoss) > 0 && Number(order.stopLoss) < 100);
  assert.ok(Number(order.takeProfit) > Number(order.stopLoss));
  assert.ok(Number(order.volume) >= 0.01);

  // Immediate repeat cycle for the same closed bar must not submit a duplicate order.
  await runTickwireWorkerCycle(h.db as never, h.env, "test-worker", h.fetcher, NOW + 2_000);
  assert.equal(h.orders.length, 1, "duplicate order protection must block same-bar repeat");
});

test("AI Brain worker fails closed on malformed AI output (no schema bypass, no legacy fallback)", async () => {
  const h = makeWorkerHarness("acc_malformed_fixture", "MALFORMED", true);
  const res = await runTickwireWorkerCycle(h.db as never, h.env, "test-worker", h.fetcher, NOW);
  assert.equal(h.orders.length, 0);
  assert.equal(res.status, "NO_SIGNAL");
});

test("RouterLab demo worker uses GPT trial and blocks entries without its key", async () => {
  const missing = makeWorkerHarness("acc_routerlab_missing", "BUY", false, "routerlab");
  await runTickwireWorkerCycle(missing.db as never, missing.env, "test-worker", missing.fetcher, NOW);
  assert.equal(missing.orders.length, 0);
  const configured = makeWorkerHarness("acc_routerlab_buy", "BUY", true, "routerlab");
  await runTickwireWorkerCycle(configured.db as never, configured.env, "test-worker", configured.fetcher, NOW);
  assert.equal(configured.orders.length, 1);
  assert.ok(Number(configured.orders[0].stopLoss) > 0);
  assert.ok(Number(configured.orders[0].takeProfit) > 0);
});

test("active runtime source contains zero imports of archive or retired strategy modules", () => {
  const root = new URL("../artifacts/coyn-booster/src/", import.meta.url).pathname;
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry);
      if (statSync(full).isDirectory()) walk(full);
      else if (/\.(ts|tsx)$/.test(entry)) files.push(full);
    }
  };
  walk(root);
  const bannedImport = /from\s+["'][^"']*(?:archive\/retired-strategies|playbook-strategies|regime-gatekeeper|sandbox-engine|strategy-library\.server)["']/;
  for (const file of files) {
    if (file.endsWith("routeTree.gen.ts")) continue;
    const text = readFileSync(file, "utf8");
    assert.doesNotMatch(text, bannedImport, `forbidden retired import in ${file}`);
  }
  for (const gone of [
    "src/lib/strategy-library.server.ts",
    "src/lib/scalper-engine/playbook-strategies.ts",
    "src/lib/scalper-engine/regime-gatekeeper.ts",
    "src/lib/scalper-engine/sandbox-engine.ts",
  ]) {
    assert.throws(() => readFileSync(join(root, gone)));
  }
});

test("BotFlowWorkspace uses strong blue branding, black-on-light loss pills, clear Stop Bot and never copies TeraFX prices or names", () => {
  const src = readFileSync(new URL("../artifacts/coyn-booster/src/components/cb/BotFlowWorkspace.tsx", import.meta.url), "utf8");
  assert.ok(src.includes("coyn-booster-logo-blue.svg"));
  assert.ok(src.includes("cb-loss-pill"));
  assert.ok(src.includes("Stop Bot"));
  assert.match(src, /\bVerify\s*<\/button>/);
  assert.ok(src.includes('disabled={selectedCount === 0 || savingModels}'));
  assert.ok(!src.includes("Gemini Hydrogen"));
  assert.ok(!src.includes("Lifetime"));
  assert.ok(!src.includes("MT5 Demo Broker"), "Broker identity must not appear before account verification");
  assert.ok(!/\$75|\$150|\$300|\$350/.test(src));
  assert.ok(!src.includes("VpsConnection") && !src.includes("reset-kill-switch") && !src.includes("TickwireDemoExecutionPanel"));
});

test("all bot-start surfaces reject an account binding mismatch", () => {
  const src = readFileSync(new URL("../artifacts/coyn-booster/src/lib/site-api.server.ts", import.meta.url), "utf8");
  const flow = readFileSync(new URL("../artifacts/coyn-booster/src/components/cb/BotFlowWorkspace.tsx", import.meta.url), "utf8");
  const worker = readFileSync(new URL("../artifacts/coyn-booster/src/lib/tickwire-worker.server.ts", import.meta.url), "utf8");
  assert.ok(src.includes('errorCode: "ACCOUNT_BINDING_CONFLICT"'));
  assert.ok(src.includes("tickwireAccountBindingConflict(process.env, twEnv)"));
  assert.ok(src.includes("latestResolvedEnv.TICKWIRE_ACCOUNT_ID !== twEnv.TICKWIRE_ACCOUNT_ID"));
  assert.ok(worker.includes("tickwireAccountBindingConflict(process.env, env)"));
  assert.ok(src.includes('path === "/api/cb/workspace/accept-demo"'));
  assert.ok(src.includes('path === "/api/cb/owner/tickwire-engine/close-all"'));
  assert.ok(src.includes('path === "/api/cb/owner/tickwire-engine/flatten"'));
  assert.ok(flow.includes("Boolean(state.accountBindingConflict)"));
  assert.ok(flow.includes("Synchronize configured account"));
});

test("workspace synchronizes with an explicit exposure warning and advances after account selection", () => {
  const src = readFileSync(new URL("../artifacts/coyn-booster/src/lib/site-api.server.ts", import.meta.url), "utf8");
  const flow = readFileSync(new URL("../artifacts/coyn-booster/src/components/cb/BotFlowWorkspace.tsx", import.meta.url), "utf8");
  assert.match(src, /synchronizeConfiguredAccount\(pool, process\.env, confirmation\?\.data \?\? null\)/);
  assert.match(src, /error: err\.message, \.\.\.err\.details/);
  assert.match(flow, /window\.confirm\(`\$\{err\.message\}/);
  assert.match(flow, /confirmOpenPositions: true/);
  assert.match(flow, /await loadState\(false, true\)/);
  assert.match(flow, /setStickyStep\(latest\.step\)/);
  assert.match(flow, /account\.connectionStatus === "CONNECTED" \? "select" : "connect"/);
  assert.match(flow, /await selectExistingAccount\(existing\)/);
});

test("incremental NDJSON startup parser handles split network chunks and never invents ticks on bad lines", async () => {
  const { createNdjsonParser } = await import("../artifacts/coyn-booster/src/lib/ndjson-stream");
  const events: Array<{ type: string; step?: string; status?: string }> = [];
  const parser = createNdjsonParser<typeof events[number]>((e) => events.push(e));
  const full = JSON.stringify({ type: "step", step: "broker_connect", status: "passed" }) + "\n" +
    "not-json\n" +
    JSON.stringify({ type: "step", step: "account_sync", status: "warning" }) + "\n" +
    JSON.stringify({ type: "done", started: true }) + "\n";
  for (let i = 0; i < full.length; i += 7) parser.push(full.slice(i, i + 7));
  parser.end();
  assert.equal(events.length, 3);
  assert.equal(events[0].step, "broker_connect");
  assert.equal(events[1].status, "warning");
  assert.equal(events[2].type, "done");
});

test("glitch fixes: home renders BotFlowWorkspace before legacy loading guard, sticky step survives background polls, gold/BTC quick chips, transient getUser error keeps session", () => {
  const memberPages = readFileSync(new URL("../artifacts/coyn-booster/src/components/cb/CBMemberPages.tsx", import.meta.url), "utf8");
  const homeIdx = memberPages.indexOf('if (_screen === "home") return <BotFlowWorkspace');
  const legacyLoadingIdx = memberPages.indexOf('if (loading && !state) {');
  assert.ok(homeIdx !== -1 && legacyLoadingIdx !== -1 && homeIdx < legacyLoadingIdx, "home must render BotFlowWorkspace before legacy loading spinner guard");

  const authSrc = readFileSync(new URL("../artifacts/coyn-booster/src/components/cb/SiteAuth.tsx", import.meta.url), "utf8");
  assert.ok(authSrc.includes("prev ?? local.session?.user ?? null"), "transient getUser error must not drop local session user");

  const flowSrc = readFileSync(new URL("../artifacts/coyn-booster/src/components/cb/BotFlowWorkspace.tsx", import.meta.url), "utf8");
  assert.ok(flowSrc.includes('const activeStep: WorkspaceStep = stickyStep ?? state?.step ?? "models"'), "active step pinned against background poll jumps");
  assert.ok(!flowSrc.includes("viewOverride"), "no unpinned override that snaps back on poll");
  assert.ok(flowSrc.includes('["XAUUSD", "BTCUSD", "FX Vol 20", "FlipX 1", "FlipX 2"]'), "gold and Bitcoin are primary symbol chips");
  assert.ok(flowSrc.includes("Margin level"), "MT5-style margin level shown on live dashboard");

  const apiSrc = readFileSync(new URL("../artifacts/coyn-booster/src/lib/site-api.server.ts", import.meta.url), "utf8");
  assert.ok(apiSrc.includes('const accountConnected = Boolean(accountDto && accountDto.connectionStatus === "CONNECTED");'), "step derivation does not bounce on transient quote failure");
  assert.ok(apiSrc.includes('const step: WorkspaceStateDto["step"] = session.running'), "running bot always lands on Live dashboard step");

  const indexSrc = readFileSync(new URL("../artifacts/coyn-booster/src/routes/index.tsx", import.meta.url), "utf8");
  assert.ok(indexSrc.includes("if (loading || user)"), "signed-in users do not flash public signup page before redirect");
});
