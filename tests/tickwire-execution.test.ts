import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { test } from "node:test";
import {
  sanitizeTickwireWebhookPayload,
  verifyTickwireWebhookSignature,
} from "../artifacts/coyn-booster/src/lib/tickwire-webhook.server";
import {
  classifyTickwireHttp,
  classifyTickwireTrade,
} from "../artifacts/coyn-booster/src/lib/tickwire-results.server";
import {
  reserveDecision,
  TICKWIRE_LEDGER_DDL,
} from "../artifacts/coyn-booster/src/lib/tickwire-ledger.server";
import {
  calculateUsdLockStop,
  closeDemoSymbolBasket,
  flattenAllDemoPositions,
  modifyDemoPositionStopLoss,
  modifyDemoPositionStopLossTo,
  reconcileDemoAccount,
  submitDemoOrder,
} from "../artifacts/coyn-booster/src/lib/tickwire-execution.server";
import { evaluateDeterministicM1Signal } from "../artifacts/coyn-booster/src/lib/tickwire-worker.server";
import { createProfitVaultState, evaluateProfitVault } from "../artifacts/coyn-booster/src/lib/scalper-engine/profit-vault";
import { evaluateMarketRegime } from "../artifacts/coyn-booster/src/lib/scalper-engine/regime-gatekeeper";

const demoEnv = {
  TICKWIRE_API_KEY: `tw_ro_${"fixture_read".repeat(3)}`,
  TICKWIRE_TRADING_API_KEY: `tw_live_${"fixture_trade".repeat(3)}`,
  TICKWIRE_ACCOUNT_ID: "acc_demo_fixture",
  CB_TICKWIRE_EXPECTED_LOGIN: "486509839",
  CB_TICKWIRE_EXPECTED_SERVER: "Exness-MT5Trial10",
  CB_TICKWIRE_SYMBOLS: "XAUUSD,BTCUSD",
};

test("Tickwire webhook verification requires timestamp-bound HMAC-SHA256, supports rotation, and rejects replays", () => {
  const secret = "whsec_test_secret_at_least_16_chars";
  const nowMs = Date.UTC(2026, 11, 23, 14, 0, 0);
  const ts = String(Math.floor(nowMs / 1000));
  const body = JSON.stringify({ id: "evt_123", type: "account.health_changed", data: { accountId: "acc_demo_fixture", status: "healthy" } });
  const validHex = createHmac("sha256", secret).update(`${ts}.${body}`, "utf8").digest("hex");

  assert.equal(verifyTickwireWebhookSignature(body, `sha256=${validHex}`, secret, ts, nowMs).ok, true);
  // Secret rotation: comma-separated X-Tickwire-Signatures
  const rotatedHeader = `sha256=${"0".repeat(64)}, sha256=${validHex}`;
  assert.equal(verifyTickwireWebhookSignature(body, rotatedHeader, secret, ts, nowMs).ok, true);

  // Body-only signature (missing timestamp binding) must fail
  const bodyOnlyHex = createHmac("sha256", secret).update(body, "utf8").digest("hex");
  assert.equal(verifyTickwireWebhookSignature(body, `sha256=${bodyOnlyHex}`, secret, ts, nowMs).ok, false);

  // Expired timestamp (>300s old) must fail
  const oldTs = String(Math.floor(nowMs / 1000) - 305);
  const oldHex = createHmac("sha256", secret).update(`${oldTs}.${body}`, "utf8").digest("hex");
  const expired = verifyTickwireWebhookSignature(body, `sha256=${oldHex}`, secret, oldTs, nowMs);
  assert.equal(expired.ok, false);
  assert.equal(expired.code, "TIMESTAMP_EXPIRED");

  // Missing or short secret fails closed
  assert.equal(verifyTickwireWebhookSignature(body, `sha256=${validHex}`, "short", ts, nowMs).code, "WEBHOOK_SECRET_MISSING");

  const sanitized = sanitizeTickwireWebhookPayload(JSON.parse(body));
  assert.equal(sanitized?.eventId, "evt_123");
  assert.equal(sanitized?.eventType, "account.health_changed");
  assert.equal(sanitized?.accountId, "acc_demo_fixture");
  assert.equal(sanitizeTickwireWebhookPayload({ type: "missing_id" }), null);
});

test("Tickwire trade-result classifier treats HTTP 200 rejections and unknowns fail-closed", () => {
  assert.equal(classifyTickwireTrade({ outcome: "rejected", numericCode: 10019, stringCode: "TRADE_RETCODE_NO_MONEY" }), "REJECTED");
  assert.equal(classifyTickwireTrade({ outcome: "unknown", numericCode: 10031 }), "UNKNOWN");
  assert.equal(classifyTickwireTrade({ outcome: "partial", numericCode: 10010 }), "PARTIAL");
  assert.equal(classifyTickwireTrade({ outcome: "applied", numericCode: 10009 }), "ACKNOWLEDGED");
  // Contradictory outcome vs numericCode must never count as confirmed or rejected
  assert.equal(classifyTickwireTrade({ outcome: "applied", numericCode: 10019 }), "UNKNOWN");

  // Non-2xx without explicit sent:false is UNKNOWN, never assumed safe to resend
  assert.equal(classifyTickwireHttp(500, { message: "boom" }), "UNKNOWN");
  assert.equal(classifyTickwireHttp(409, { code: "quote_stale", sent: false }), "REJECTED");
  assert.equal(classifyTickwireHttp(200, { outcome: "rejected", numericCode: 10016 }), "REJECTED");
});

test("Durable intent reservation blocks duplicates, conflicts, and unresolved uncertainty", () => {
  const hashA = "a".repeat(64);
  const hashB = "b".repeat(64);
  assert.equal(reserveDecision(undefined, hashA, false), "RESERVED");
  assert.equal(reserveDecision(undefined, hashA, true), "BLOCKED");
  assert.equal(reserveDecision({ request_hash: hashA, status: "PENDING" }, hashA, true), "REPLAY");
  assert.equal(reserveDecision({ request_hash: hashA, status: "PENDING" }, hashB, false), "CONFLICT");

  for (const table of [
    "cb_tickwire_account_sessions",
    "cb_tickwire_account_intents",
    "cb_tickwire_account_events",
    "cb_tickwire_worker_leases",
  ]) {
    assert.ok(TICKWIRE_LEDGER_DDL.includes(`ALTER TABLE public.${table} ENABLE ROW LEVEL SECURITY`));
    assert.ok(TICKWIRE_LEDGER_DDL.includes(`REVOKE ALL ON public.${table} FROM anon, authenticated`));
  }
});

test("Unaccepted Tickwire executor refuses order submit, SL modify, and remote flatten before any network call", async () => {
  let networkCalls = 0;
  const fetcher: typeof fetch = async () => {
    networkCalls += 1;
    return Response.json({});
  };

  const now = Date.UTC(2026, 11, 23, 13, 0, 0);
  const submit = await submitDemoOrder(
    demoEnv,
    {
      idempotencyKey: "sig-test-1",
      symbol: "XAUUSD",
      side: "BUY",
      volume: 0.01,
      stopLoss: 3588,
      preTrade: {
        riskMode: "LOW_RISK",
        vault: evaluateProfitVault(createProfitVaultState(1000), 1000, 0, now),
        regime: evaluateMarketRegime({
          spreadPoints: 20,
          maxSpreadPoints: 40,
          atr: 1.5,
          baselineAtr: 1.5,
          adx: 30,
          timestampUtcMs: now,
          enforceSessionWindow: true,
        }),
        openPositionCount: 0,
        baseLotSize: 0.01,
        requestedLotSize: 0.01,
        proposedStopLossPrice: 3588,
        entryPrice: 3590,
        side: "BUY",
        estimatedTradeRiskUsd: 2,
        currentBasketFloatingLossUsd: 0,
        killSwitchActive: false,
      },
    },
    fetcher,
  );
  assert.equal(submit.ok, false);
  assert.equal(submit.errorCode, "EXECUTOR_NOT_ACCEPTED");

  const modify = await modifyDemoPositionStopLoss(
    demoEnv,
    "pos-1",
    "mod-1",
    {
      side: "BUY",
      entryPrice: 3590,
      currentPrice: 3592,
      currentStopLoss: 3588,
      spreadPrice: 0.2,
      atrPrice: 1.0,
      breakevenBufferPrice: 0.2,
      breakevenLockOffsetPrice: 0.05,
      trailActivationPrice: 1.0,
      atrTrailMultiplier: 0.5,
      minTrailDistancePrice: 0.4,
    },
    null,
    fetcher,
  );
  assert.equal(modify.ok, false);

  const flatten = await flattenAllDemoPositions(demoEnv, "epoch-1", fetcher);
  assert.equal(flatten.ok, false);
  assert.equal(networkCalls, 0);
});

test("Read-only reconciliation verifies pinned Exness demo account and rejects real accounts or incomplete exposure", async () => {
  const validAccount = {
    platform: "mt5",
    type: "ACCOUNT_TRADE_MODE_DEMO",
    login: 486509839,
    server: "Exness-MT5Trial10",
    broker: "Exness Technologies Ltd",
    currency: "USD",
    balance: 502.54,
    equity: 504.4,
    margin: 1.8,
    freeMargin: 502.6,
  };

  const goodFetch: typeof fetch = async (input) => {
    const url = String(input);
    if (url.endsWith("/account-information")) return Response.json(validAccount);
    if (url.endsWith("/positions")) {
      return Response.json([
        {
          id: "697451514",
          symbol: "XAUUSD",
          type: "POSITION_TYPE_SELL",
          volume: 0.01,
          openPrice: 3592.99,
          currentPrice: 3591.13,
          stopLoss: 3594.761,
          takeProfit: 3590.333,
          profit: 1.86,
        },
      ]);
    }
    if (url.endsWith("/orders")) return Response.json([]);
    return new Response("Not found", { status: 404 });
  };

  const ok = await reconcileDemoAccount(demoEnv, goodFetch);
  assert.equal(ok.ok, true);
  assert.equal(ok.account?.balance, 502.54);
  assert.equal(ok.positions.length, 1);
  assert.equal(ok.pendingOrderCount, 0);

  // Real account must be blocked
  const realFetch: typeof fetch = async () =>
    Response.json({ ...validAccount, type: "ACCOUNT_TRADE_MODE_REAL" });
  const blocked = await reconcileDemoAccount(demoEnv, realFetch);
  assert.equal(blocked.ok, false);
  assert.equal(blocked.errorCode, "DEMO_IDENTITY_MISMATCH");

  // Failed /orders read must fail closed
  const partialFetch: typeof fetch = async (input) => {
    const url = String(input);
    if (url.endsWith("/account-information")) return Response.json(validAccount);
    if (url.endsWith("/positions")) return Response.json([]);
    return new Response("Error", { status: 503 });
  };
  const incomplete = await reconcileDemoAccount(demoEnv, partialFetch);
  assert.equal(incomplete.ok, false);
  assert.equal(incomplete.errorCode, "EXPOSURE_UNAVAILABLE");
});

test("Accepted demo flatten verifies post-close /positions readback and deterministic M1 signal routes breakout vs range", async () => {
  const validAccount = {
    platform: "mt5",
    type: "ACCOUNT_TRADE_MODE_DEMO",
    login: 486509839,
    server: "Exness-MT5Trial10",
    broker: "Exness Technologies Ltd",
    currency: "USD",
    balance: 208.58,
    equity: 208.58,
    margin: 0,
    freeMargin: 208.58,
  };

  let closed = false;
  const flattenFetch: typeof fetch = async (input, init) => {
    const url = String(input);
    if (url.endsWith("/account-information")) return Response.json(validAccount);
    if (url.endsWith("/positions")) {
      return Response.json(
        closed
          ? []
          : [
              {
                id: "998877",
                symbol: "XAUUSD",
                type: "POSITION_TYPE_BUY",
                volume: 0.01,
                openPrice: 3590,
                currentPrice: 3591,
                stopLoss: 3585,
                takeProfit: null,
                profit: 1.0,
              },
            ],
      );
    }
    if (url.endsWith("/trade") && init?.method === "POST") {
      closed = true;
      return Response.json({ outcome: "applied", numericCode: 10009, orderId: "998877" });
    }
    return new Response("Not found", { status: 404 });
  };

  const flattened = await flattenAllDemoPositions(demoEnv, "epoch-accept", flattenFetch, true, 0);
  assert.equal(flattened.ok, true);
  assert.equal(flattened.closedCount, 1);
  assert.equal(flattened.remainingCount, 0);

  // 1. Mid-air spike with NO support/resistance retest must be rejected (no random entries out of nowhere)
  const structureCandles = Array.from({ length: 16 }, (_, i) => ({
    time: 1_700_000_000 + i * 60,
    open: 3590,
    high: 3592,
    low: 3589,
    close: 3591,
  }));
  const midAirSpike = [
    ...structureCandles,
    { time: 1_700_000_000 + 16 * 60, open: 3595, high: 3598, low: 3595, close: 3597 },
    { time: 1_700_000_000 + 17 * 60, open: 3597, high: 3600, low: 3597, close: 3599 },
  ];
  assert.equal(evaluateDeterministicM1Signal(midAirSpike, "TREND_BREAKOUT", { isReEntry: true, atr: 1.0 }), null);

  // 2. Confirmed S/R break-and-retest above resistance (3592) triggers BUY re-entry
  const srRetestCandles = [
    ...structureCandles,
    { time: 1_700_000_000 + 16 * 60, open: 3591.5, high: 3593.5, low: 3591.8, close: 3592.3 },
    { time: 1_700_000_000 + 17 * 60, open: 3592.2, high: 3594.0, low: 3591.9, close: 3593.8 },
  ];
  const retestSig = evaluateDeterministicM1Signal(srRetestCandles, "TREND_BREAKOUT", { isReEntry: true, atr: 1.0 });
  assert.equal(retestSig?.side, "BUY");
  assert.equal(retestSig?.setupType, "SR_RETEST");

  // 3. Completed 2-bar bullish reversal off support (3589) triggers BUY re-entry
  const completedReversalCandles = [
    ...structureCandles,
    { time: 1_700_000_000 + 16 * 60, open: 3590.5, high: 3590.6, low: 3588.9, close: 3589.2 },
    { time: 1_700_000_000 + 17 * 60, open: 3589.2, high: 3591.4, low: 3589.1, close: 3591.2 },
  ];
  const revSig = evaluateDeterministicM1Signal(completedReversalCandles, "RANGE_MEAN_REVERSION", { isReEntry: true, atr: 1.0 });
  assert.equal(revSig?.side, "BUY");
  assert.equal(revSig?.setupType, "COMPLETED_REVERSAL");

  // 4. BabyPips session toggles and 24-Hour bypass
  const asian06Utc = Date.UTC(2026, 11, 23, 6, 0, 0); // 08:00 SAST (Sydney + Tokyo open, London closed)
  const pausedLondonOnly = evaluateMarketRegime({
    spreadPoints: 20,
    maxSpreadPoints: 120,
    atr: 1.5,
    baselineAtr: 1.5,
    adx: 30,
    timestampUtcMs: asian06Utc,
    enforceSessionWindow: true,
    trade24Hours: false,
    enabledBabyPipsSessions: ["LONDON", "NEW_YORK"],
  });
  assert.equal(pausedLondonOnly.allowNewEntries, false);
  assert.equal(pausedLondonOnly.regime, "PAUSED_SESSION");

  const allowedTokyo = evaluateMarketRegime({
    spreadPoints: 20,
    maxSpreadPoints: 120,
    atr: 1.5,
    baselineAtr: 1.5,
    adx: 30,
    timestampUtcMs: asian06Utc,
    enforceSessionWindow: true,
    trade24Hours: false,
    enabledBabyPipsSessions: ["TOKYO"],
  });
  assert.equal(allowedTokyo.allowNewEntries, true);

  const allowed24h = evaluateMarketRegime({
    spreadPoints: 20,
    maxSpreadPoints: 120,
    atr: 1.5,
    baselineAtr: 1.5,
    adx: 30,
    timestampUtcMs: asian06Utc,
    enforceSessionWindow: true,
    trade24Hours: true,
    enabledBabyPipsSessions: [],
  });
  assert.equal(allowed24h.allowNewEntries, true);
});

test("USD lock conversion uses broker tick values and refuses unsupported or invalid stop prices", () => {
  const base = {
    side: "BUY" as const,
    accountCurrency: "USD",
    openPrice: 100,
    currentStopLoss: 99,
    bid: 101,
    ask: 101.01,
    volume: 0.1,
    profitUsd: 1.2,
    triggerUsd: 1,
    lockUsd: 0.5,
    tickSize: 0.01,
    lossTickValue: 1,
    digits: 2,
    point: 0.01,
    stopsLevel: 10,
    stopsLevelVerified: true,
  };
  const calculated = calculateUsdLockStop(base);
  assert.equal(calculated.ok, true);
  if (!calculated.ok) return;
  assert.equal(calculated.stopLoss, 100.05);
  const sellLock = calculateUsdLockStop({
    ...base,
    side: "SELL",
    currentStopLoss: 101,
    bid: 99,
    ask: 99.01,
  });
  assert.equal(sellLock.ok, true);
  if (sellLock.ok) assert.equal(sellLock.stopLoss, 99.95);

  assert.equal(calculateUsdLockStop({ ...base, accountCurrency: "ZAR" }).ok, false);
  assert.equal(calculateUsdLockStop({ ...base, lossTickValue: undefined }).ok, false);
  assert.equal(calculateUsdLockStop({ ...base, stopsLevelVerified: false }).ok, false);
  assert.equal(calculateUsdLockStop({ ...base, bid: 100.1 }).ok, false, "broker stop distance blocks a stop too close to bid");
  const alreadyProtected = calculateUsdLockStop({ ...base, currentStopLoss: 100.06 });
  assert.equal(alreadyProtected.ok, true);
  if (alreadyProtected.ok) {
    assert.equal(alreadyProtected.updateRequired, false, "the stop never moves away from profit");
    assert.equal(alreadyProtected.stopLoss, 100.06);
  }
  assert.equal(calculateUsdLockStop({ ...base, profitUsd: 0.99 }).ok, false, "the trigger is per-position USD profit");
});

test("USD stop modification preserves fixed take-profit and reports broker reject, partial, and unknown outcomes", async () => {
  for (const [outcome, expected] of [
    ["rejected", "REJECTED"],
    ["partial", "PARTIAL"],
    ["unknown", "UNKNOWN"],
  ] as const) {
    let request: Record<string, unknown> | null = null;
    const fetcher: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url.endsWith("/account-information")) return Response.json({
        platform: "mt5", type: "ACCOUNT_TRADE_MODE_DEMO", login: 486509839,
        server: "Exness-MT5Trial10", broker: "Exness", currency: "USD",
        balance: 100, equity: 100, margin: 0, freeMargin: 100,
      });
      if (url.endsWith("/trade")) {
        request = JSON.parse(String(init?.body));
        return Response.json({ outcome, numericCode: outcome === "rejected" ? 10016 : outcome === "partial" ? 10010 : 10031 });
      }
      return new Response("Not found", { status: 404 });
    };
    const result = await modifyDemoPositionStopLossTo(demoEnv, "pos-stop", `mod-${outcome}`, 100.05, 105, fetcher, true);
    assert.equal(result.status, expected);
    assert.equal(request?.stopLoss, 100.05);
    assert.equal(request?.takeProfit, 105);
  }
});

test("symbol basket close submits only matching positions and verifies remaining positions", async () => {
  let positions: Array<{ id: string; symbol: string }> = [
    { id: "gold-win", symbol: "XAUUSD" },
    { id: "gold-loss", symbol: "XAUUSD" },
    { id: "silver", symbol: "XAGUSD" },
  ];
  const submitted: Array<Record<string, unknown>> = [];
  const fetcher: typeof fetch = async (input, init) => {
    const url = String(input);
    if (url.endsWith("/account-information")) return Response.json({
      platform: "mt5", type: "ACCOUNT_TRADE_MODE_DEMO", login: 486509839,
      server: "Exness-MT5Trial10", broker: "Exness", currency: "USD",
      balance: 100, equity: 100, margin: 0, freeMargin: 100,
    });
    if (url.endsWith("/positions")) return Response.json(positions);
    if (url.endsWith("/orders")) return Response.json([]);
    if (url.endsWith("/trade")) {
      const body = JSON.parse(String(init?.body));
      submitted.push(body);
      positions = positions.filter((position) => position.id !== body.positionId);
      return Response.json({ outcome: "applied", numericCode: 10009 });
    }
    return new Response("Not found", { status: 404 });
  };
  const result = await closeDemoSymbolBasket(demoEnv, "XAUUSD", "basket-check", fetcher, true);
  assert.equal(result.ok, true);
  assert.equal(result.closedCount, 2);
  assert.deepEqual(submitted.map((body) => body.positionId), ["gold-win", "gold-loss"]);
  assert.ok(positions.some((position) => position.symbol === "XAGUSD"));
});

test("symbol basket close stops on broker reject, partial, and unknown outcomes", async () => {
  for (const outcome of ["rejected", "partial", "unknown"] as const) {
    const position = { id: "gold", symbol: "XAUUSD" };
    const submitted: Record<string, unknown>[] = [];
    const fetcher: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url.endsWith("/account-information")) return Response.json({
        platform: "mt5", type: "ACCOUNT_TRADE_MODE_DEMO", login: 486509839,
        server: "Exness-MT5Trial10", broker: "Exness", currency: "USD",
        balance: 100, equity: 100, margin: 0, freeMargin: 100,
      });
      if (url.endsWith("/positions")) return Response.json([position]);
      if (url.endsWith("/orders")) return Response.json([]);
      if (url.endsWith("/trade")) {
        submitted.push(JSON.parse(String(init?.body)));
        return Response.json({ outcome, numericCode: outcome === "rejected" ? 10016 : outcome === "partial" ? 10010 : 10031 });
      }
      return new Response("Not found", { status: 404 });
    };
    const result = await closeDemoSymbolBasket(demoEnv, "XAUUSD", `basket-${outcome}`, fetcher, true);
    assert.equal(result.ok, false);
    assert.equal(result.remainingCount, 1);
    assert.equal(submitted.length, 1);
  }
});
