import assert from "node:assert/strict";
import { test } from "node:test";
import {
  addAccount,
  newAccountSchema,
  processWebhookEvent,
  publicWebhookUrl,
  resolveTickwireEnv,
  selectAccount,
  synchronizeConfiguredAccount,
  tickwireAccountBindingConflict,
} from "../artifacts/coyn-booster/src/lib/tickwire-accounts.server";
import { tickwireAccountRef } from "../artifacts/coyn-booster/src/lib/tickwire-ledger.server";
import { TickwireStream } from "../artifacts/coyn-booster/src/lib/tickwire-stream.server";

function fakeSockets() {
  const sockets: any[] = [];
  const factory = () => {
    const handlers: Record<string, (...args: any[]) => void> = {};
    const socket = {
      sent: [] as any[],
      on: (event: string, fn: (...args: any[]) => void) => (handlers[event] = fn),
      send: (data: string) => socket.sent.push(JSON.parse(data)),
      close: () => handlers.close?.(1000),
      terminate: () => {},
      emit: (event: string, value?: unknown) => handlers[event]?.(value),
      frame: (value: object) => handlers.message?.(JSON.stringify(value)),
    };
    sockets.push(socket);
    return socket;
  };
  return { sockets, factory };
}

const at = (minute: number, second = 0) => Date.UTC(2026, 11, 24, 10, minute, second);

test("stream is connected only after the server confirms, and subscribes each symbol once", () => {
  let now = at(0);
  const { sockets, factory } = fakeSockets();
  const stream = new TickwireStream("acc", "tw_ro_key", factory, () => now);
  stream.ensure(["XAUUSD"]);
  stream.ensure(["XAUUSD"]);
  assert.equal(sockets.length, 1);
  sockets[0].emit("open");
  assert.equal(stream.snapshot().status, "connecting");
  sockets[0].frame({ type: "subscribed", seq: 1, sessionId: "s1" });
  assert.equal(stream.snapshot().status, "connecting");
  sockets[0].frame({type:"brokerConnectionStatus",seq:2,connected:true});
  sockets[0].frame({type:"synchronized",seq:3});
  assert.equal(stream.snapshot().status, "connected");
  stream.ensure(["XAUUSD", "BTCUSD"]);
  stream.ensure(["XAUUSD", "BTCUSD"]);
  assert.deepEqual(sockets[0].sent.map((m: any) => m.marketData.map((d: any) => d.symbol)), [["XAUUSD"], ["BTCUSD"]]);
});

test("stream reconnects with resume, ignores replayed frames and goes stale without data", () => {
  let now = at(0);
  const { sockets, factory } = fakeSockets();
  const stream = new TickwireStream("acc", "tw_ro_key", factory, () => now);
  stream.ensure(["XAUUSD"]);
  sockets[0].emit("open");
  sockets[0].frame({ type: "subscribed", seq: 5, sessionId: "s1" });
  sockets[0].frame({type:"brokerConnectionStatus",seq:6,connected:true});
  sockets[0].frame({type:"synchronized",seq:7});
  sockets[0].emit("close", 1006);
  assert.equal(stream.snapshot().status, "disconnected");
  now += 1_100;
  stream.ensure(["XAUUSD"]);
  sockets[1].emit("open");
  assert.deepEqual(sockets[1].sent[0].sync, { sessionId: "s1", lastSeq: 7 });
  sockets[1].frame({ type: "resumed", seq: 8 });
  sockets[1].frame({ type: "prices", seq: 9, prices: [{ symbol: "XAUUSD", bid: 10, ask: 11, time: new Date(now).toISOString() }] });
  sockets[1].frame({ type: "prices", seq: 9, prices: [{ symbol: "XAUUSD", bid: 99, ask: 100, time: new Date(now).toISOString() }] });
  assert.equal(stream.price("XAUUSD")?.bid, 10);
  now += 61_000;
  assert.equal(stream.price("XAUUSD"), null);
  stream.ensure(["XAUUSD"]);
  assert.equal(stream.snapshot().status, "disconnected");
});

test("broker UTC candles replace partial quote bars and only closed bars are served", () => {
  let now = at(0);
  const { sockets, factory } = fakeSockets();
  const stream = new TickwireStream("acc", "tw_ro_key", factory, () => now);
  stream.ensure(["XAUUSD"]);
  sockets[0].frame({ type: "subscribed", seq: 1 });
  sockets[0].frame({type:"brokerConnectionStatus",seq:2,connected:true});
  sockets[0].frame({type:"synchronized",seq:3});
  stream.seed("XAUUSD", "1m", [{ time: at(-1) / 1000, open: 9, high: 9, low: 9, close: 9 }]);
  let seq = 3;
  for (const [minute, second, bid] of [[0, 1, 10], [0, 30, 14], [0, 59, 8], [1, 0, 12]]) {
    now = at(minute, second);
    sockets[0].frame({ type: "ticks", seq: ++seq, ticks: [{ symbol: "XAUUSD", bid, ask: bid + 1, time: new Date(now).toISOString() }] });
  }
  // The first observed quote bucket is incomplete until broker OHLC confirms it.
  sockets[0].frame({type:"candles",seq:++seq,candles:[{symbol:"XAUUSD",timeframe:"1m",time:new Date(at(0)).toISOString(),open:10,high:14,low:8,close:8}]});
  assert.deepEqual(stream.candles("XAUUSD", "1m", 2)?.at(-1), { time: at(0) / 1000, open: 10, high: 14, low: 8, close: 8 });
  assert.equal(stream.snapshot().symbols[0].m5?.time, "2026-12-24T10:00:00.000Z");
});

const env = {
  TICKWIRE_API_KEY: "tw_ro_key",
  TICKWIRE_TRADING_API_KEY: "tw_live_key",
  TICKWIRE_ACCOUNT_ID: "accA",
  CB_TICKWIRE_EXPECTED_LOGIN: "111111",
  CB_TICKWIRE_EXPECTED_SERVER: "Exness-MT5Trial10",
};

function fakePool(states: Record<string, any> = {}) {
  let selected: any;
  const events = new Map<string, boolean>();
  const writes: string[] = [];
  const query = async (sql: string, params: any[] = []): Promise<{ rows: any[] }> => {
    if (/SELECT account_id, login, server/.test(sql)) return { rows: selected ? [selected] : [] };
    if (/INSERT INTO public\.cb_tickwire_selected_account/.test(sql)) selected = { account_id: params[0], login: params[1], server: params[2] };
    if (/SELECT state FROM public\.cb_tickwire_account_sessions/.test(sql)) return { rows: states[params[0]] ? [{ state: states[params[0]] }] : [] };
    if (/INSERT INTO public\.cb_tickwire_account_sessions/.test(sql)) states[params[0]] = JSON.parse(params[1]);
    if (/INSERT INTO public\.cb_tickwire_webhook_events/.test(sql)) {
      if (!events.has(params[0])) events.set(params[0], false);
      return { rows: [{ processed: events.get(params[0]) }] };
    }
    if (/SET processed=true/.test(sql)) events.set(params[0], true);
    if (/INSERT INTO public\.cb_tickwire_account_events/.test(sql)) writes.push(params[0]);
    return { rows: [] };
  };
  return { query, connect: async () => ({ query, release() {} }), states, writes } as any;
}

function provider(positions: unknown[] = []) {
  const calls: { method: string; url: string; body?: string }[] = [];
  const fetcher: typeof fetch = async (input, init) => {
    const url = String(input);
    calls.push({ method: init?.method || "GET", url, body: init?.body as string });
    if (init?.method === "POST") return Response.json({ id: "accC", state: "DEPLOYING" }, { status: 201 });
    if (url.endsWith("/account-information")) return Response.json({ platform: "mt5", type: "ACCOUNT_TRADE_MODE_DEMO", login: url.includes("accB") ? "222222" : "111111", server: "Exness-MT5Trial10", broker: "Exness" });
    if (url.endsWith("/positions")) return Response.json(positions);
    if (url.endsWith("/orders")) return Response.json([]);
    return Response.json([
      { _id: "accA", login: "111111", server: "Exness-MT5Trial10" },
      { _id: "accB", login: "222222", server: "Exness-MT5Trial7" },
    ]);
  };
  return { calls, fetcher };
}

test("server and saved Tickwire account bindings must match before bot startup", () => {
  assert.deepEqual(
    tickwireAccountBindingConflict(
      { TICKWIRE_ACCOUNT_ID: "acc-new" },
      { TICKWIRE_ACCOUNT_ID: "acc-old" },
    ),
    { configuredAccountId: "acc-new", selectedAccountId: "acc-old" },
  );
  assert.equal(
    tickwireAccountBindingConflict(
      { TICKWIRE_ACCOUNT_ID: "acc-new" },
      { TICKWIRE_ACCOUNT_ID: "acc-new" },
    ),
    null,
  );
});

test("switching is refused while running, warns about open trades, and never closes them", async () => {
  const running: Record<string, any> = { [tickwireAccountRef(env)]: { running: true, brokerDemoAcceptedAt: "2026-12-01T00:00:00Z" } };
  const pool = fakePool(running);
  const broker = provider([{ id: "p1" }]);
  await assert.rejects(selectAccount(pool, env, "accB", true, broker.fetcher), /Stop Bot/);
  running[tickwireAccountRef(env)] = { running: false };
  await assert.rejects(selectAccount(pool, env, "accB", false, broker.fetcher), /1 open trade/);
  assert.equal((await resolveTickwireEnv(pool, env)).TICKWIRE_ACCOUNT_ID, "accA");
  const next = await selectAccount(pool, env, "accB", true, broker.fetcher);
  assert.equal((await resolveTickwireEnv(pool, env)).CB_TICKWIRE_EXPECTED_LOGIN, "222222");
  assert.notEqual(tickwireAccountRef(next), tickwireAccountRef(env));
  assert.equal(pool.states[tickwireAccountRef(next)].running, false);
  assert.ok(!broker.calls.some((c) => c.method === "POST"));
});

test("synchronizing an inaccessible old account requires explicit confirmation for the same binding", async () => {
  const pool = fakePool();
  await pool.query("INSERT INTO public.cb_tickwire_selected_account", ["accA", "111111", "Exness-MT5Trial10"]);
  const configured = { ...env, TICKWIRE_ACCOUNT_ID: "accB" };
  const broker = provider();
  const fetcher: typeof fetch = async (input, init) => {
    if (String(input).includes("/accA/") && (String(input).endsWith("/positions") || String(input).endsWith("/orders"))) {
      return Response.json({ error: "unavailable" }, { status: 503 });
    }
    return broker.fetcher(input, init);
  };
  let confirmation: { previousAccountRef: string; configuredAccountId: string } | undefined;
  await assert.rejects(synchronizeConfiguredAccount(pool, configured, null, fetcher), (error: any) => {
    assert.match(error.message, /could not be checked/);
    assert.equal(error.details.needsConfirmation, true);
    confirmation = { previousAccountRef: error.details.previousAccountRef, configuredAccountId: error.details.configuredAccountId };
    return true;
  });
  assert.deepEqual(confirmation, { previousAccountRef: tickwireAccountRef(env), configuredAccountId: "accB" });
  assert.equal((await resolveTickwireEnv(pool, configured)).TICKWIRE_ACCOUNT_ID, "accA");
  await assert.rejects(
    synchronizeConfiguredAccount(pool, configured, { previousAccountRef: "other", configuredAccountId: "accB" }, fetcher),
    /binding changed/,
  );
  await assert.rejects(
    synchronizeConfiguredAccount(pool, configured, { previousAccountRef: tickwireAccountRef(env), configuredAccountId: "other" }, fetcher),
    /binding changed/,
  );
  await synchronizeConfiguredAccount(pool, configured, confirmation!, fetcher);
  assert.equal((await resolveTickwireEnv(pool, configured)).TICKWIRE_ACCOUNT_ID, "accB");
  assert.equal(pool.states[tickwireAccountRef({ ...configured, CB_TICKWIRE_EXPECTED_LOGIN: "222222", CB_TICKWIRE_EXPECTED_SERVER: "Exness-MT5Trial7" })].running, false);
  assert.ok(!broker.calls.some((call) => call.method === "POST"));
});

test("account synchronization cannot override a running session or demo verification", async () => {
  const states: Record<string, any> = { [tickwireAccountRef(env)]: { running: true, brokerDemoAcceptedAt: "2026-12-01T00:00:00Z" } };
  const pool = fakePool(states);
  await pool.query("INSERT INTO public.cb_tickwire_selected_account", ["accA", "111111", "Exness-MT5Trial10"]);
  const configured = { ...env, TICKWIRE_ACCOUNT_ID: "accB" };
  const confirmation = { previousAccountRef: tickwireAccountRef(env), configuredAccountId: "accB" };
  const broker = provider();
  await assert.rejects(synchronizeConfiguredAccount(pool, configured, confirmation, broker.fetcher), /Stop Bot/);
  states[tickwireAccountRef(env)] = { running: false };
  const realFetcher: typeof fetch = async (input, init) => {
    if (String(input).endsWith("/account-information")) return Response.json({ platform: "mt5", type: "ACCOUNT_TRADE_MODE_REAL" });
    return broker.fetcher(input, init);
  };
  await assert.rejects(synchronizeConfiguredAccount(pool, configured, confirmation, realFetcher), /Demo accounts only/);
  assert.equal((await resolveTickwireEnv(pool, configured)).TICKWIRE_ACCOUNT_ID, "accA");
});

test("adding an account sends the password to Tickwire only and returns no secret", async () => {
  const input = newAccountSchema.parse({ login: "333333", password: "s3cret-pass", server: "Exness-MT5Trial10" });
  const broker = provider();
  const result = await addAccount(env, input, broker.fetcher);
  assert.ok(!JSON.stringify(result).includes("s3cret"));
  assert.equal(broker.calls.filter((c) => c.body?.includes("s3cret-pass")).length, 1);
  await assert.rejects(addAccount(env, { ...input, login: "111111" }, broker.fetcher), /already/);
});

test("webhook events are de-duplicated and only touch the matching selected account", async () => {
  const pool = fakePool();
  const event = { eventId: "e1", eventType: "trade.outcome_unknown", accountId: "accA", status: null, receivedAt: "" };
  assert.equal((await processWebhookEvent(pool, env, event)).duplicate, false);
  assert.equal(pool.states[tickwireAccountRef(env)].unknownReconcileRequired, true);
  assert.equal((await processWebhookEvent(pool, env, event)).duplicate, true);
  assert.equal(pool.writes.length, 1);
  await processWebhookEvent(pool, env, { ...event, eventId: "e2", accountId: "someone-else" });
  assert.equal(pool.writes.length, 1);
});

test("webhook address is only offered for a real https site", () => {
  assert.equal(publicWebhookUrl({ APP_URL: "https://cb-3gcb.onrender.com/" }), "https://cb-3gcb.onrender.com/api/tickwire-webhook");
  assert.equal(publicWebhookUrl({ APP_URL: "https://x.replit.dev" }), null);
  assert.equal(publicWebhookUrl({ APP_URL: "http://example.com" }), null);
});

test("selectAccount blocks real-money or non-demo accounts even with valid login and server", async () => {
  const pool = fakePool({});
  const base = provider();
  const realFetcher: typeof fetch = async (input, init) => {
    const u = String(input);
    if (u.endsWith("/account-information")) return Response.json({ platform: "mt5", type: "ACCOUNT_TRADE_MODE_REAL", login: "222222", server: "Exness-MT5Real9", broker: "Exness" });
    return base.fetcher(input, init);
  };
  await assert.rejects(selectAccount(pool, env, "accB", true, realFetcher), /Demo accounts only/);
});
