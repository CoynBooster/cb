import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_BOT_SWITCHES, normalizeBotSwitches } from "../artifacts/coyn-booster/src/lib/bot-switches";
import { DEFAULT_TRADE_POLICY } from "../artifacts/coyn-booster/src/lib/execution-mode.server";
import { brokerLotProblem } from "../artifacts/coyn-booster/src/lib/normalize-broker-lot";
import { summarizeClosedDeals } from "../artifacts/coyn-booster/src/lib/tickwire-execution.server";
import { resetTickwireStats } from "../artifacts/coyn-booster/src/lib/tickwire-ledger.server";
import { buildMarketEntryOrder, runTickwireWorkerCycle } from "../artifacts/coyn-booster/src/lib/tickwire-worker.server";

const env = {
  TICKWIRE_API_KEY: `tw_ro_${"fixture_read".repeat(3)}`,
  TICKWIRE_TRADING_API_KEY: `tw_live_${"fixture_trade".repeat(3)}`,
  TICKWIRE_WEBHOOK_SECRET: "fixture_webhook_secret_value",
  TICKWIRE_ACCOUNT_ID: "acc_demo_fixture",
  CB_TICKWIRE_EXPECTED_LOGIN: "486509839",
  CB_TICKWIRE_EXPECTED_SERVER: "Exness-MT5Trial10",
  CB_TICKWIRE_SYMBOLS: "XAUUSD",
};

function fakePool(session: Record<string, unknown>, switches: Record<string, unknown> = {}) {
  const db = {
    state: { brokerDemoAcceptedAt: "2026-12-01T00:00:00Z", ...session } as Record<string, any>,
    sql: [] as string[],
    certificates: [] as unknown[][],
    events: [] as string[],
    async query(sql: string, params: any[] = []) {
      db.sql.push(sql);
      if (/SELECT state FROM public\.cb_tickwire_account_sessions/.test(sql)) return { rows: [{ state: db.state }] };
      if (/INSERT INTO public\.cb_tickwire_account_sessions/.test(sql)) db.state = JSON.parse(params[1]);
      if (/INSERT INTO public\.cb_target_certificates/.test(sql)) db.certificates.push(params);
      if (/INSERT INTO public\.cb_tickwire_account_events/.test(sql)) db.events.push(params[2]);
      if (/INSERT INTO public\.cb_tickwire_worker_leases/.test(sql)) return { rows: [{ worker_id: params[1] }] };
      if (/FROM public\.cb_site_trade_policy/.test(sql)) {
        return { rows: [{ ...{ max_orders: 1 }, switches: { ...DEFAULT_BOT_SWITCHES, ...switches } }] };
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

function fakeBroker(options: { balance: number; equity: number; open: ReturnType<typeof position>[]; closeWorks: boolean; deals: unknown[] }) {
  let open = options.open;
  const trades: any[] = [];
  const fetcher: typeof fetch = async (input, init) => {
    const url = String(input);
    if (url.endsWith("/account-information")) {
      return Response.json({
        platform: "mt5", type: "ACCOUNT_TRADE_MODE_DEMO", login: 486509839, server: env.CB_TICKWIRE_EXPECTED_SERVER,
        broker: "Exness", currency: "USD", balance: options.balance, equity: options.equity, margin: 0, freeMargin: options.equity,
      });
    }
    if (url.endsWith("/positions")) return Response.json(open);
    if (url.endsWith("/orders")) return Response.json([]);
    if (url.includes("/history-deals/")) return Response.json(options.deals);
    if (url.endsWith("/trade")) {
      trades.push(JSON.parse(String(init?.body)));
      if (!options.closeWorks) return Response.json({ outcome: "rejected", numericCode: 10018 });
      open = [];
      return Response.json({ outcome: "applied", numericCode: 10009 });
    }
    return Response.json({ message: "no market data" }, { status: 404 });
  };
  return { fetcher, trades };
}

const running = {
  running: true, profitTargetUsd: 100, startingBalance: 1000,
  sessionStartedAt: "2026-12-24T08:00:00.000Z", pairConfig: { XAUUSD: { lot: 0.01, orders: 1, enabled: true } },
};
const closedDeal = (profit: number) => ({ id: "d1", type: "DEAL_TYPE_SELL", entryType: "DEAL_ENTRY_OUT", positionId: "p1", profit, commission: 0, swap: 0 });
const cycle = (db: ReturnType<typeof fakePool>, broker: ReturnType<typeof fakeBroker>) =>
  runTickwireWorkerCycle(db as never, env, "test-worker", broker.fetcher, Date.UTC(2026, 11, 24, 10));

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

test("basket close switch closes all open trades only when it is ON", async () => {
  for (const [on, expected] of [[false, 0], [true, 1]] as const) {
    const db = fakePool({ ...running, profitTargetUsd: 0 }, { basketProfitClose: on, basketProfitAmount: 20 });
    const broker = fakeBroker({ balance: 1000, equity: 1025, open: [position(25)], closeWorks: true, deals: [] });
    await cycle(db, broker);
    assert.equal(broker.trades.filter((t) => t.actionType === "POSITION_CLOSE_ID").length, expected);
  }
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
  }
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
