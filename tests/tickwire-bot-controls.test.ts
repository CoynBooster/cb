import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_BOT_SWITCHES, normalizeBotSwitches } from "../artifacts/coyn-booster/src/lib/bot-switches";
import { DEFAULT_TRADE_POLICY } from "../artifacts/coyn-booster/src/lib/execution-mode.server";
import { brokerLotProblem } from "../artifacts/coyn-booster/src/lib/normalize-broker-lot";
import { summarizeClosedDeals } from "../artifacts/coyn-booster/src/lib/tickwire-execution.server";
import { resetTickwireStats } from "../artifacts/coyn-booster/src/lib/tickwire-ledger.server";
import { buildMarketEntryOrder, runTickwireWorkerCycle } from "../artifacts/coyn-booster/src/lib/tickwire-worker.server";
import { computeTrendBias } from "../artifacts/coyn-booster/src/lib/market-indicators";
import { DEFAULT_AI_BRAIN_SELECTION } from "../artifacts/coyn-booster/src/lib/ai-brain-config";

const env = {
  TICKWIRE_API_KEY: `tw_ro_${"fixture_read".repeat(3)}`,
  TICKWIRE_TRADING_API_KEY: `tw_live_${"fixture_trade".repeat(3)}`,
  TICKWIRE_WEBHOOK_SECRET: "fixture_webhook_secret_value",
  TICKWIRE_ACCOUNT_ID: "acc_demo_fixture",
  CB_TICKWIRE_EXPECTED_LOGIN: "486509839",
  CB_TICKWIRE_EXPECTED_SERVER: "Exness-MT5Trial10",
  CB_TICKWIRE_SYMBOLS: "XAUUSD",
};

function fakePool(session: Record<string, unknown>, switches: Record<string, unknown> = {}, policy: Record<string, unknown> = {}, aiEnabled = false) {
  const db = {
    state: { brokerDemoAcceptedAt: "2026-12-01T00:00:00Z", ...session } as Record<string, any>,
    sql: [] as string[],
    certificates: [] as unknown[][],
    events: [] as string[],
    async query(sql: string, params: any[] = []) {
      db.sql.push(sql);
      if (/SELECT account_id, login, server/.test(sql)) {
        return { rows: [{ account_id: "acc_demo_fixture", login: "486509839", server: "Exness-MT5Trial10" }] };
      }
      if (aiEnabled && /SELECT selection, model_checks/.test(sql)) {
        return { rows: [{ selection: { ...DEFAULT_AI_BRAIN_SELECTION, enabled: true, primaryModelId: "google/gemma-4-31b-it:free" } }] };
      }
      if (/SELECT state FROM public\.cb_tickwire_account_sessions/.test(sql)) return { rows: [{ state: db.state }] };
      if (/INSERT INTO public\.cb_tickwire_account_sessions/.test(sql)) db.state = JSON.parse(params[1]);
      if (/INSERT INTO public\.cb_target_certificates/.test(sql)) db.certificates.push(params);
      if (/INSERT INTO public\.cb_tickwire_account_events/.test(sql)) db.events.push(params[2]);
      if (/INSERT INTO public\.cb_tickwire_worker_leases/.test(sql)) return { rows: [{ worker_id: params[1] }] };
      if (/FROM public\.cb_site_trade_policy/.test(sql)) {
        return { rows: [{
          max_orders: 1,
          break_even_trigger_usd: 1,
          break_even_lock_usd: 0.5,
          basket_close_targets: {},
          switches: { ...DEFAULT_BOT_SWITCHES, ...switches },
          ...policy,
        }] };
      }
      return { rows: [] };
    },
    async connect() {
      return { query: db.query, release() {} };
    },
  };
  return db;
}

const position = (profit: number) => ({
  id: "p1", symbol: "XAUUSD", type: "POSITION_TYPE_BUY", volume: 0.01,
  openPrice: 2000, currentPrice: 2001, stopLoss: 1990, takeProfit: 2030, profit,
});

function fakeBroker(options: {
  balance: number;
  equity: number;
  open: ReturnType<typeof position>[];
  closeWorks: boolean;
  deals: unknown[];
  valuationData?: boolean;
  outcome?: "rejected" | "partial" | "unknown";
  currency?: string;
  marketTime?: number;
}) {
  let open = options.open;
  const trades: any[] = [];
  let aiCalls = 0;
  const fetcher: typeof fetch = async (input, init) => {
    const url = String(input);
    if (url.startsWith("https://openrouter.ai/")) {
      aiCalls++;
      return Response.json({ error: "fixture" }, { status: 400 });
    }
    if (url.endsWith("/account-information")) {
      return Response.json({
        platform: "mt5", type: "ACCOUNT_TRADE_MODE_DEMO", login: 486509839, server: env.CB_TICKWIRE_EXPECTED_SERVER,
        broker: "Exness", currency: options.currency ?? "USD", balance: options.balance, equity: options.equity, margin: 0, freeMargin: options.equity,
      });
    }
    if (url.endsWith("/positions")) return Response.json(open);
    if (url.endsWith("/orders")) return Response.json([]);
    if (url.includes("/history-deals/")) return Response.json(options.deals);
    if (url.includes("/candles?") && options.marketTime) {
      const tf = url.match(/timeframes\/(1m|5m|15m)\//)?.[1];
      if (!tf) return Response.json({}, { status: 404 });
      const seconds = tf === "1m" ? 60 : tf === "5m" ? 300 : 900;
      const end = Math.floor(options.marketTime / 1000 / seconds) * seconds - seconds;
      return Response.json(Array.from({ length: 50 }, (_, i) => ({
        time: end - (49 - i) * seconds, open: 2000, high: 2002, low: 1999, close: 2001,
      })));
    }
    if (url.includes("/symbols/") && url.endsWith("/specification") && options.valuationData) {
      return Response.json({ minVolume: 0.01, maxVolume: 100, volumeStep: 0.01, digits: 2, point: 0.01, stopsLevel: 10, tickSize: 0.01 });
    }
    if (url.includes("/symbols/") && url.endsWith("/current-price") && options.valuationData) {
      return Response.json({ bid: 2001, ask: 2001.1, lossTickValue: 1, time: options.marketTime ?? "2026-12-24T10:00:00Z" });
    }
    if (url.endsWith("/trade")) {
      const body = JSON.parse(String(init?.body));
      trades.push(body);
      if (options.outcome) {
        return Response.json({
          outcome: options.outcome,
          numericCode: options.outcome === "rejected" ? 10016 : options.outcome === "partial" ? 10010 : 10031,
        });
      }
      if (!options.closeWorks) return Response.json({ outcome: "rejected", numericCode: 10018 });
      if (body.actionType === "POSITION_MODIFY") {
        open = open.map((p) => p.id === body.positionId ? { ...p, stopLoss: body.stopLoss, takeProfit: body.takeProfit ?? p.takeProfit } : p);
      } else if (body.actionType === "POSITION_CLOSE_ID") {
        open = open.filter((p) => p.id !== body.positionId);
      }
      return Response.json({ outcome: "applied", numericCode: 10009 });
    }
    return Response.json({ message: "no market data" }, { status: 404 });
  };
  return { fetcher, trades, get aiCalls() { return aiCalls; } };
}

const running = {
  running: true, profitTargetUsd: 100, startingBalance: 1000,
  sessionStartedAt: "2026-12-24T08:00:00.000Z", pairConfig: { XAUUSD: { lot: 0.01, orders: 1, enabled: true } },
};
const closedDeal = (profit: number) => ({ id: "d1", type: "DEAL_TYPE_SELL", entryType: "DEAL_ENTRY_OUT", positionId: "p1", profit, commission: 0, swap: 0 });
const cycle = (db: ReturnType<typeof fakePool>, broker: ReturnType<typeof fakeBroker>) =>
  runTickwireWorkerCycle(db as never, env, "test-worker", broker.fetcher, Date.UTC(2026, 11, 24, 10));

test("ZAR currency policy blocks before AI calls; an eligible USD scan reaches AI", async () => {
  const now = Date.now();
  for (const currency of ["ZAR", "USD"]) {
    const db = fakePool(
      { ...running, profitTargetUsd: 0, startingBalance: 499.82 },
      { sessionFilter: false },
      { spreadFilterEnabled: false },
      true,
    );
    const broker = fakeBroker({
      balance: 499.82, equity: 499.82, open: [], closeWorks: true, deals: [],
      valuationData: true, currency, marketTime: now,
    });
    const result = await runTickwireWorkerCycle(db as never, { ...env, OPENROUTER_API_KEY: "fixture_key_for_tests" }, "test-worker", broker.fetcher, now);
    if (currency === "ZAR") {
      assert.match(result.summary, /USD break-even is unsupported for ZAR/);
      assert.match(result.summary, /AI analysis was not requested/);
      assert.equal(broker.aiCalls, 0);
      assert.equal(broker.trades.length, 0);
    } else {
      assert.ok(broker.aiCalls > 0, `eligible fixture must reach the mock AI endpoint: ${result.summary}`);
    }
  }
});

test("open profit alone never triggers the target or a certificate", async () => {
  const db = fakePool(running);
  const broker = fakeBroker({ balance: 1000, equity: 1150, open: [position(150)], closeWorks: true, deals: [] });
  await cycle(db, broker);
  assert.equal(db.certificates.length, 0);
  assert.equal(broker.trades.filter((t) => t.actionType === "POSITION_CLOSE_ID").length, 0);
});

test("realised target closes everything and certifies broker history only", async () => {
  const db = fakePool(running);
  const deals = [closedDeal(104), { id: "dep", type: "DEAL_TYPE_BALANCE", profit: 5000 }];
  const broker = fakeBroker({ balance: 1104, equity: 1104, open: [], closeWorks: true, deals });
  await cycle(db, broker);
  assert.equal(db.certificates.length, 1);
  assert.deepEqual(db.certificates[0].slice(6), [100, 104, 1, 0]);
  assert.equal(db.state.running, false);
});

test("a failed close issues no certificate and stops the bot", async () => {
  const db = fakePool(running);
  const broker = fakeBroker({ balance: 1104, equity: 1104, open: [position(2)], closeWorks: false, deals: [closedDeal(104)] });
  await cycle(db, broker);
  assert.equal(db.certificates.length, 0);
  assert.equal(db.state.running, false);
  assert.ok(db.events.includes("TARGET_CLOSE_INCOMPLETE"));
});

test("realized daily loss above the former threshold does not lock a demo session for the day", async () => {
  const db = fakePool({
    ...running,
    profitTargetUsd: 0,
    dailyLossUtcDay: "2026-12-24",
    dailyRealizedLossUsd: 60,
  });
  const broker = fakeBroker({ balance: 940, equity: 940, open: [], closeWorks: true, deals: [] });
  const result = await cycle(db, broker);
  assert.equal(result.status, "NO_SIGNAL");
  assert.equal(db.state.running, true);
  assert.equal(db.state.dailyLockedUntilUtcDay ?? null, null);
  assert.ok(!db.events.includes("DAILY_LOSS_LOCK"));
});

test("history that does not confirm the closed positions issues no certificate", async () => {
  const db = fakePool({ ...running, profitTargetUsd: 100 }, { closeOnEquityTarget: true });
  const broker = fakeBroker({ balance: 1000, equity: 1120, open: [position(120)], closeWorks: true, deals: [] });
  await cycle(db, broker);
  assert.equal(db.certificates.length, 0);
  assert.ok(db.events.includes("TARGET_HISTORY_UNVERIFIED"));
});

test("per-symbol basket target closes only that symbol's winning and losing positions", async () => {
  const xauWinner = position(20);
  const xauLoser = { ...position(-5), id: "p2" };
  const xag = { ...position(100), id: "p3", symbol: "XAGUSD" };
  const db = fakePool({ ...running, profitTargetUsd: 0 }, {}, { basket_close_targets: { XAUUSD: 10 } });
  const broker = fakeBroker({ balance: 1000, equity: 1115, open: [xauWinner, xauLoser, xag], closeWorks: true, deals: [] });
  await cycle(db, broker);
  assert.deepEqual(broker.trades.filter((t) => t.actionType === "POSITION_CLOSE_ID").map((t) => t.positionId), ["p1", "p2"]);
  assert.ok(!broker.trades.some((t) => t.positionId === "p3"));
});

test("reset stats is refused while running and never deletes orders, records or locks", async () => {
  const active = fakePool(running);
  assert.equal((await resetTickwireStats(active as never, "owner", env)).ok, false);
  assert.equal(active.state.statsResetAt ?? null, null);
  const stopped = fakePool({ running: false, killSwitchActive: true, unknownReconcileRequired: true, protectedProfitFloor: 50 });
  assert.equal((await resetTickwireStats(stopped as never, "owner", env)).ok, true);
  assert.ok(stopped.state.statsResetAt);
  assert.equal(stopped.state.killSwitchActive, true);
  assert.equal(stopped.state.unknownReconcileRequired, true);
  assert.equal(stopped.state.protectedProfitFloor, 50);
  assert.ok(!stopped.sql.some((sql) => /DELETE/i.test(sql)));
});

test("chosen lot must match broker minimum, step and maximum and is never adjusted", () => {
  assert.equal(brokerLotProblem(0.07, 0.01, 100, 0.01), null);
  assert.equal(brokerLotProblem(0.5, 0.001, 10, 0.001), null);
  assert.match(brokerLotProblem(0.005, 0.01, 100, 0.01)!, /minimum/);
  assert.match(brokerLotProblem(200, 0.01, 100, 0.01)!, /maximum/);
  assert.match(brokerLotProblem(0.015, 0.01, 100, 0.01)!, /steps/);
});

test("fast market entries always use an immediate market order, never pending buy or sell stops", () => {
  for (const side of ["BUY", "SELL"] as const) {
    const order = buildMarketEntryOrder("XAUUSD", side, 0.01, side === "BUY" ? 1990 : 2010, side === "BUY" ? 2020 : 1980);
    assert.equal(order.orderType, "MARKET");
    assert.equal(order.actionType, side === "BUY" ? "ORDER_TYPE_BUY" : "ORDER_TYPE_SELL");
    assert.ok(!("openPrice" in order));
    assert.ok(!order.actionType.includes("STOP"));
    assert.ok(order.stopLoss > 0);
    assert.ok(order.takeProfit > 0, "fixed take-profit remains mandatory on entries");
  }
});

test("worker moves USD break-even stop monotonically and preserves the fixed take-profit", async () => {
  const db = fakePool({ ...running, profitTargetUsd: 0 });
  const broker = fakeBroker({
    balance: 1000, equity: 1001.5, open: [position(1.5)], closeWorks: true, deals: [], valuationData: true,
  });
  await cycle(db, broker);
  await cycle(db, broker);
  const modify = broker.trades.find((trade) => trade.actionType === "POSITION_MODIFY");
  assert.equal(modify?.stopLoss, 2000.5);
  assert.equal(modify?.takeProfit, 2030);
  assert.equal(broker.trades.filter((trade) => trade.actionType === "POSITION_MODIFY").length, 1);
  assert.ok(db.events.includes("USD_BREAK_EVEN_UPDATED"));
});

test("existing position management continues when RouterLab is enabled but unavailable", async () => {
  const db = fakePool({ ...running, profitTargetUsd: 0 });
  const broker = fakeBroker({
    balance: 1000, equity: 1001.5, open: [position(1.5)], closeWorks: true, deals: [], valuationData: true,
  });
  const requested: string[] = [];
  const fetcher: typeof fetch = async (input, init) => {
    requested.push(String(input));
    return broker.fetcher(input, init);
  };
  const result = await runTickwireWorkerCycle(
    db as never,
    { ...env, AI_ENABLED: "true", ROUTERLAB_API_KEY: "" },
    "test-worker",
    fetcher,
    Date.UTC(2026, 11, 24, 10),
  );
  assert.equal(result.status, "NO_SIGNAL");
  assert.ok(broker.trades.some((trade) => trade.actionType === "POSITION_MODIFY"));
  assert.ok(!requested.some((url) => url.includes("api.routerlab.ch")));
  assert.equal(db.state.running, true);
});

test("worker keeps existing protection and blocks new entries after rejected break-even modification", async () => {
  const db = fakePool({ ...running, profitTargetUsd: 0 });
  const broker = fakeBroker({
    balance: 1000, equity: 1001.5, open: [position(1.5)], closeWorks: true, deals: [],
    valuationData: true, outcome: "rejected",
  });
  const result = await cycle(db, broker);
  assert.equal(result.status, "NO_SIGNAL");
  assert.ok(db.events.includes("USD_BREAK_EVEN_REJECTED"));
  assert.equal(broker.trades.filter((trade) => trade.actionType === "POSITION_MODIFY").length, 1);
  assert.equal(broker.trades.filter((trade) => trade.actionType === "ORDER_TYPE_BUY" || trade.actionType === "ORDER_TYPE_SELL").length, 0);
});

test("worker locks the session after an unknown break-even modification outcome", async () => {
  const db = fakePool({ ...running, profitTargetUsd: 0 });
  const broker = fakeBroker({
    balance: 1000, equity: 1001.5, open: [position(1.5)], closeWorks: true, deals: [],
    valuationData: true, outcome: "unknown",
  });
  const result = await cycle(db, broker);
  assert.equal(result.status, "ORDER_BLOCKED");
  assert.equal(db.state.running, false);
  assert.equal(db.state.unknownReconcileRequired, true);
  assert.ok(db.events.includes("USD_BREAK_EVEN_UNKNOWN"));
});

test("pure market indicators label trend context without authorizing orders and worker never imports retired strategies", async () => {
  const nowSec = Math.floor(Date.UTC(2026, 11, 24, 10) / 1000);
  const rising = Array.from({ length: 40 }, (_, index) => {
    const open = 100 + index * 2;
    return { time: nowSec - (40 - index) * 900, open, high: open + 3, low: open - 1, close: open + 2.5 };
  });
  const falling = rising.map((c) => ({ ...c, open: 200 - (c.open - 100), high: 203 - (c.open - 100), low: 199 - (c.open - 100), close: 199.5 - (c.open - 100) }));
  assert.equal(computeTrendBias(rising), "BULLISH");
  assert.equal(computeTrendBias(falling), "BEARISH");
  const { readFileSync } = await import("node:fs");
  const workerSrc = readFileSync(new URL("../artifacts/coyn-booster/src/lib/tickwire-worker.server.ts", import.meta.url), "utf8");
  assert.ok(workerSrc.includes("runAiBrainDecision"));
  assert.ok(!workerSrc.includes("playbook-strategies"));
  assert.ok(!workerSrc.includes("regime-gatekeeper"));
  assert.ok(!workerSrc.includes("evaluatePlaybookCouncil"));
});

test("closed-trade summary ignores deposits and still-open positions", () => {
  const result = summarizeClosedDeals([
    { id: "1", type: "DEAL_TYPE_BUY", entryType: "DEAL_ENTRY_IN", positionId: "open", profit: 0, commission: -1 },
    closedDeal(10),
    { id: "3", type: "DEAL_TYPE_BALANCE", profit: 500 },
  ]);
  assert.equal(result.netProfit, 9);
  assert.equal(result.wins, 1);
  assert.equal(result.losses, 0);
});

test("switch defaults keep protections ON and ignore invalid stored values", () => {
  const switches = normalizeBotSwitches({ marginGuard: "no", newEntries: false, ordersPerSignal: -4 });
  assert.equal(switches.marginGuard, true);
  assert.equal(switches.newEntries, false);
  assert.equal(switches.ordersPerSignal, 0);
  assert.equal(DEFAULT_TRADE_POLICY.switches.closeOnEquityTarget, false);
});

test("daily loss pause closes the robot's trades and pauses new entries until the next UTC day", async () => {
  const db = fakePool({ ...running, profitTargetUsd: 0, dayStartUtcDay: "2026-12-24", dayStartBalance: 1000 });
  // Earlier closed losses (balance 965) plus a small open loss stay under the basket cap but reach 3% today.
  const broker = fakeBroker({ balance: 965, equity: 960, open: [position(-5)], closeWorks: true, deals: [] });
  const result = await cycle(db, broker);
  assert.equal(result.status, "NO_SIGNAL");
  assert.match(result.summary, /Daily loss limit reached/);
  assert.equal(db.state.running, true);
  assert.equal(db.state.dailyLossPausedUntilUtcDay, "2026-12-25");
  assert.ok(db.events.includes("DAILY_LOSS_PAUSE"));
  assert.equal(broker.trades.filter((t) => t.actionType === "POSITION_CLOSE_ID").length, 1);
});

test("daily loss pause blocks entries for the rest of the day without stopping the robot", async () => {
  const db = fakePool({
    ...running, profitTargetUsd: 0, dayStartUtcDay: "2026-12-24", dayStartBalance: 1000,
    dailyLossPausedUntilUtcDay: "2026-12-25",
  });
  const broker = fakeBroker({ balance: 960, equity: 960, open: [], closeWorks: true, deals: [] });
  const result = await cycle(db, broker);
  assert.equal(db.state.running, true);
  assert.equal(broker.trades.filter((t) => t.actionType !== "POSITION_MODIFY").length, 0);
  assert.ok(!db.events.includes("DAILY_LOSS_PAUSE"));
  assert.notEqual(result.status, "VAULT_FLATTENED");
});

test("a new UTC day resets the daily loss pause and the day's opening balance", async () => {
  const db = fakePool({
    ...running, profitTargetUsd: 0, dayStartUtcDay: "2026-12-23", dayStartBalance: 1200,
    dailyLossPausedUntilUtcDay: "2026-12-24",
  });
  const broker = fakeBroker({ balance: 960, equity: 960, open: [], closeWorks: true, deals: [] });
  await cycle(db, broker);
  assert.equal(db.state.dayStartUtcDay, "2026-12-24");
  assert.equal(db.state.dayStartBalance, 960);
  assert.equal(db.state.dailyLossPausedUntilUtcDay ?? null, null);
  assert.ok(!db.events.includes("DAILY_LOSS_PAUSE"));
});

test("Admin can switch the daily loss pause off", async () => {
  const db = fakePool({ ...running, profitTargetUsd: 0, dayStartUtcDay: "2026-12-24", dayStartBalance: 1000 }, { dailyLossLock: false });
  const broker = fakeBroker({ balance: 960, equity: 960, open: [], closeWorks: true, deals: [] });
  await cycle(db, broker);
  assert.ok(!db.events.includes("DAILY_LOSS_PAUSE"));
  assert.equal(db.state.dailyLossPausedUntilUtcDay ?? null, null);
});

test("a failed daily-loss close stops the robot for reconciliation", async () => {
  const db = fakePool({ ...running, profitTargetUsd: 0, dayStartUtcDay: "2026-12-24", dayStartBalance: 1000 });
  const broker = fakeBroker({ balance: 965, equity: 960, open: [position(-5)], closeWorks: false, deals: [] });
  await cycle(db, broker);
  assert.equal(db.state.running, false);
  assert.ok(db.events.includes("DAILY_LOSS_CLOSE_INCOMPLETE"));
});

test("daily loss limit uses the Admin percent of the day's opening balance", async () => {
  const { dailyLossLimitAmount } = await import("../artifacts/coyn-booster/src/lib/tickwire-worker.server");
  assert.equal(dailyLossLimitAmount({}, { dailyLossLimitPercent: 3 }, 1000), 30);
  assert.equal(dailyLossLimitAmount({ dailyLossLimitUsd: 12 }, { dailyLossLimitPercent: 3 }, 1000), 12);
  assert.equal(dailyLossLimitAmount({}, { dailyLossLimitPercent: 50 }, 1000), 200);
  assert.equal(dailyLossLimitAmount({}, { dailyLossLimitPercent: 3 }, 0), 0);
  assert.equal(normalizeBotSwitches({ dailyLossLimitPercent: 0.1 }).dailyLossLimitPercent, 0.5);
  assert.equal(DEFAULT_BOT_SWITCHES.dailyLossLock, true);
});

test("per-symbol loss limit closes only that symbol's basket", async () => {
  const db = fakePool({ ...running, profitTargetUsd: 0, dayStartUtcDay: "2026-12-24", dayStartBalance: 1000 }, { symbolBasketLossUsd: 5 });
  const broker = fakeBroker({ balance: 1000, equity: 994, open: [position(-6)], closeWorks: true, deals: [] });
  const result = await cycle(db, broker);
  assert.match(result.summary, /XAUUSD loss limit reached/);
  assert.ok(db.events.includes("SYMBOL_LOSS_LIMIT_CLOSED"));
  assert.equal(db.state.running, true);
});

test("per-symbol loss limit is off at 0 and ignores trades still above it", async () => {
  const db = fakePool({ ...running, profitTargetUsd: 0, dayStartUtcDay: "2026-12-24", dayStartBalance: 1000 }, { symbolBasketLossUsd: 10 });
  const broker = fakeBroker({ balance: 1000, equity: 996, open: [position(-4)], closeWorks: true, deals: [] });
  await cycle(db, broker);
  assert.ok(!db.events.includes("SYMBOL_LOSS_LIMIT_CLOSED"));
  assert.equal(DEFAULT_BOT_SWITCHES.symbolBasketLossUsd, 0);
});
