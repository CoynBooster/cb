import assert from "node:assert/strict";
import test from "node:test";
import {
  buildRouterlabSnapshot,
  reviewRouterlabCandidate,
  routerlabConfig,
  routerlabPublicStatus,
  routerlabWorkerMode,
  runRouterlabCandidateReview,
  shouldBlockRouterlabCandidate,
  validateRouterlabCandidate,
} from "../artifacts/coyn-booster/src/lib/routerlab-trading.server";

const now = Date.UTC(2026, 11, 25, 12, 0, 0);
const env = {
  AI_PROVIDER: "routerlab",
  AI_ENABLED: "true",
  ROUTERLAB_API_KEY: "test-only-server-key",
  ROUTERLAB_BASE_URL: "https://api.routerlab.ch/v1",
  ROUTERLAB_MODEL: "gpt-6-luna-trial",
  ROUTERLAB_FALLBACK_MODEL: "minimax-m3.1-flash-trial",
  AI_MAX_TOKENS: "512",
  AI_TIMEOUT_SECONDS: "20",
};

function makeBars(seconds: number, count: number, asOfMs: number) {
  const end = Math.floor(asOfMs / (seconds * 1000)) * seconds - seconds;
  const start = end - (count - 1) * seconds;
  return Array.from({ length: count }, (_, index) => {
    const base = 100 + index * 0.01;
    return { time: start + index * seconds, open: base, high: base + 0.2, low: base - 0.2, close: base + 0.05 };
  });
}

function candidate(at = now) {
  const m1 = makeBars(60, 30, at);
  return {
    candidateId: "a".repeat(64),
    candidateExpiresAtMs: at + 25_000,
    snapshot: {
      observedAtMs: at,
      instrument: "BTCUSD",
      timeframe: "M1",
      contextTimeframes: ["M5", "M15"],
      quote: { timeMs: at, source: "REST", bid: 100.1, ask: 100.2, spread: 0.1 },
      candles: {
        m1,
        m5: makeBars(300, 30, at),
        m15: makeBars(900, 20, at),
      },
      contract: {
        tickSize: 0.1, tickValueLoss: 0.1, volumeMin: 0.01, volumeMax: 10,
        volumeStep: 0.01, stopsLevelPoints: 10, commissionRoundTurnPerLot: null,
      },
      strategy: {
        id: "tickwire-playbook-council-v1", localSignal: "BUY",
        reason: "Local structure and candle rules aligned.", setupType: "COUNCIL_CONFLUENCE",
        score: 80, matchedStrategies: ["Liquidity sweep", "M5 demand retest"],
        m5Bias: "BULL", m15Bias: "BULL",
        momentum: { ema5: 100.1, ema13: 100, adxProxy: 23, atr: 0.4 },
      },
      structure: {
        liquidity: { recentHigh: 100.4, recentLow: 99.8, sweptHigh: false, sweptLow: false },
        supplyZone: { low: 101, high: 101.4, fresh: true, label: "SND_OB" },
        demandZone: { low: 99.5, high: 99.9, fresh: true, label: "SND_OB" },
        breakOfStructure: "NOT_ESTABLISHED",
        candleConfirmation: {
          open: m1.at(-1)!.open, high: m1.at(-1)!.high, low: m1.at(-1)!.low, close: m1.at(-1)!.close,
          bodyRatio: 0.125, upperWickRatio: 0.375, lowerWickRatio: 0.5,
        },
        zoneMethod: "Completed-candle proxy zones; no order-book depth.",
      },
      candidate: {
        side: "BUY", entry: 100.2, stopLoss: 99, takeProfit: 102,
        riskToReward: 1.8, volume: 0.01, plannedOrders: 1, modeledLoss: 1.2, zoneInvalidationPrice: 98.9,
      },
      openPositions: [{
        instrument: "ETHUSD", side: "SELL", volume: 0.01, openPrice: 3000, currentPrice: 2990,
        stopLoss: 3020, takeProfit: 2950, floatingPnl: 0.1,
      }],
      knownUnknowns: ["Commission unavailable from the broker snapshot."],
      accountRisk: {
        currency: "USD", balance: 1000, equity: 1001, freeMargin: 800, usedMargin: 200, floatingProfit: 1,
        dailyLossPercent: 0, weeklyLossPercent: null, drawdownPercent: 1, riskPercent: 0.5, riskBudget: 50,
        maxOpenPositions: 6, openPositionsCount: 1, openOrdersCount: 1,
        riskLimits: {
          dailyLossLimit: 60, todayLoss: 0, existingStopRisk: 2, plannedBasketRisk: 1.2,
          perTradeRiskLimit: 10, maxOrderCount: 6, riskMode: "LOW_RISK",
        },
      },
    },
  };
}

function providerReply(model: string, result: unknown, usage: Record<string, unknown> = { prompt_tokens: 12, completion_tokens: 9, cost_usd: 0.0003 }) {
  return new Response(JSON.stringify({
    model,
    choices: [{ message: { content: JSON.stringify(result) } }],
    usage,
  }), { status: 200, headers: { "content-type": "application/json" } });
}

const approved = {
  decision: "APPROVE",
  confidence: 82,
  reason: "The supplied structure aligns and the proposed stop and target are coherent.",
  expiry_seconds: 10,
};

test("AI disabled means autonomous mode and no RouterLab request", async () => {
  const disabled = { ...env, AI_ENABLED: "false" };
  let calls = 0;
  const result = await reviewRouterlabCandidate(candidate(), disabled, async () => {
    calls++;
    return providerReply("gpt-6-luna-trial", approved);
  }, now);
  assert.equal(routerlabWorkerMode(disabled), "AUTONOMOUS");
  assert.equal(result.mode, "AUTONOMOUS");
  assert.equal(calls, 0);
});

test("missing secret reports unavailable without making a request or exposing a key", async () => {
  const missing = { ...env, ROUTERLAB_API_KEY: "" };
  let calls = 0;
  const result = await reviewRouterlabCandidate(candidate(), missing, async () => {
    calls++;
    return providerReply("gpt-6-luna-trial", approved);
  }, now);
  const status = routerlabPublicStatus(missing, null);
  assert.equal(routerlabWorkerMode(missing), "AI_TEMPORARILY_UNAVAILABLE");
  assert.equal(result.mode, "AI_TEMPORARILY_UNAVAILABLE");
  assert.equal(status.connectionVerified, false);
  assert.equal(calls, 0);
  assert.equal(JSON.stringify(status).includes("test-only-server-key"), false);
});

test("rejects an unsafe RouterLab base URL rather than forwarding the server key", () => {
  const unsafe = routerlabConfig({ ...env, ROUTERLAB_BASE_URL: "https://example.invalid/v1" });
  assert.equal(unsafe.configured, false);
  assert.equal(unsafe.endpoint, null);
});

test("valid primary approval is structured, short-lived, and includes full snapshot fields", async () => {
  let calls = 0;
  const result = await reviewRouterlabCandidate(candidate(), env, async (input, init) => {
    calls++;
    assert.equal(String(input), "https://api.routerlab.ch/v1/chat/completions");
    assert.equal(new Headers(init?.headers).get("authorization"), "Bearer test-only-server-key");
    const body = JSON.parse(String(init?.body));
    const messages = body.messages as Array<{ content: string }>;
    const userMessage = JSON.parse(messages[1].content);
    assert.equal(userMessage.candidate.snapshot.instrument, "BTCUSD");
    assert.ok(userMessage.candidate.snapshot.candles.m15.length >= 10);
    assert.equal(userMessage.candidate.snapshot.accountRisk.freeMargin, 800);
    assert.equal(userMessage.candidate.snapshot.openPositions[0].instrument, "ETHUSD");
    assert.equal(userMessage.candidate.snapshot.contract.commissionRoundTurnPerLot, null);
    assert.equal(userMessage.candidate.snapshot.structure.demandZone.low, 99.5);
    return providerReply("gpt-6-luna-trial", approved);
  }, now);
  assert.equal(calls, 1);
  assert.equal(result.mode, "HYBRID_AI");
  assert.equal(result.decision, "APPROVE");
  assert.equal(result.returnedModel, "gpt-6-luna-trial");
  assert.ok(result.expiresAtMs! <= now + 10_000);
  assert.deepEqual(result.usage, { inputTokens: 12, outputTokens: 9, estimatedCostUsd: 0.0003 });
  assert.equal(JSON.stringify(result).includes("test-only-server-key"), false);
});

test("server snapshot builder packages local M1/M5/M15, zones, positions, and risk without guessing unknowns", () => {
  const data = candidate();
  const snapshot = buildRouterlabSnapshot({
    observedAtMs: now,
    symbol: "BTCUSD",
    quote: data.snapshot.quote,
    candles: data.snapshot.candles,
    spec: {
      symbol: "BTCUSD", minVolume: 0.01, maxVolume: 10, volumeStep: 0.01,
      digits: 2, point: 0.01, stopsLevel: 10, stopsLevelVerified: true, tickSize: 0.1,
    },
    tickValueLoss: 0.1,
    strategy: {
      side: "BUY", reason: "Local candidate after risk checks.", setupType: "COUNCIL_CONFLUENCE",
      score: 80, matchedStrategies: ["M5 demand retest"], m5Bias: "BULLISH", m15Bias: "BULLISH",
      atr: 0.4, adxProxy: 23,
    },
    candidate: {
      entry: 100.2, stopLoss: 99, takeProfit: 102, volume: 0.01, plannedOrders: 1,
      modeledLoss: 1.2, zoneInvalidationPrice: 98.9,
    },
    account: { currency: "USD", balance: 1000, equity: 1001, freeMargin: 800, margin: 200 },
    positions: [],
    risk: {
      dailyLossPercent: 0, weeklyLossPercent: null, drawdownPercent: 1, riskPercent: 0.5,
      riskBudget: 50, maxOpenPositions: 6, openOrdersCount: 0, dailyLossLimit: 60, todayLoss: 0,
      existingStopRisk: 0, plannedBasketRisk: 1.2, perTradeRiskLimit: 10, maxOrderCount: 6,
      riskMode: "LOW_RISK",
    },
    supplyDemandZones: [
      { type: "DEMAND", nearLine: 99.9, farLine: 99.5, createdAtIndex: 4, fresh: true, label: "SND_OB" },
      { type: "SUPPLY", nearLine: 101.1, farLine: 101.4, createdAtIndex: 5, fresh: false, label: "SND_OB" },
    ],
  });
  const validated = validateRouterlabCandidate({
    candidateId: "d".repeat(64), candidateExpiresAtMs: now + 20_000, snapshot,
  }, now);
  assert.equal(validated.snapshot.instrument, "BTCUSD");
  assert.equal(validated.snapshot.contract.commissionRoundTurnPerLot, null);
  assert.equal(validated.snapshot.accountRisk.weeklyLossPercent, null);
  assert.deepEqual(validated.snapshot.structure.supplyZone, { low: 101.1, high: 101.4, fresh: false, label: "SND_OB" });
  assert.deepEqual(validated.snapshot.structure.demandZone, { low: 99.5, high: 99.9, fresh: true, label: "SND_OB" });
  assert.ok(validated.snapshot.knownUnknowns.length > 0);
});

test("invalid primary response falls back to MiniMax and validates its model identity", async () => {
  const seen: string[] = [];
  const result = await reviewRouterlabCandidate(candidate(), env, async (_input, init) => {
    const body = JSON.parse(String(init?.body));
    seen.push(body.model);
    if (seen.length === 1) return providerReply("gpt-6-luna-trial", { ...approved, extra: "not allowed" });
    return providerReply("minimax-m3.1-flash-trial", approved);
  }, now);
  assert.deepEqual(seen, ["gpt-6-luna-trial", "minimax-m3.1-flash-trial"]);
  assert.equal(result.mode, "HYBRID_AI");
  assert.equal(result.returnedModel, "minimax-m3.1-flash-trial");
  assert.equal(result.calls, 2);
});

test("a primary timeout tries the configured fallback model", async () => {
  const seen: string[] = [];
  const result = await reviewRouterlabCandidate(candidate(), env, async (_input, init) => {
    const body = JSON.parse(String(init?.body));
    seen.push(body.model);
    if (seen.length === 1) throw new Error("simulated timeout");
    return providerReply("minimax-m3.1-flash-trial", approved);
  }, now);
  assert.deepEqual(seen, ["gpt-6-luna-trial", "minimax-m3.1-flash-trial"]);
  assert.equal(result.decision, "APPROVE");
  assert.equal(result.calls, 2);
});

test("quota and credential failures do not trigger a second-model request", async () => {
  for (const [status, expectedFailure] of [[429, "quota"], [401, "credential"]] as const) {
    let calls = 0;
    const result = await reviewRouterlabCandidate(candidate(), env, async () => {
      calls++;
      return new Response(JSON.stringify({ error: { message: "provider response intentionally omitted" } }), { status });
    }, now);
    assert.equal(calls, 1);
    assert.equal(result.mode, "AI_TEMPORARILY_UNAVAILABLE");
    assert.equal(result.failureCategory, expectedFailure);
  }
});

test("invalid, stale, or contradictory snapshots are rejected before any provider call", async () => {
  let calls = 0;
  const badSide = candidate();
  badSide.snapshot.candidate.stopLoss = 101;
  const stale = candidate(now - 20_000);
  const result1 = await reviewRouterlabCandidate(badSide, env, async () => {
    calls++;
    return providerReply("gpt-6-luna-trial", approved);
  }, now);
  const result2 = await reviewRouterlabCandidate(stale, env, async () => {
    calls++;
    return providerReply("gpt-6-luna-trial", approved);
  }, now);
  assert.equal(result1.failureCategory, "invalid_snapshot");
  assert.equal(result2.failureCategory, "invalid_snapshot");
  assert.equal(calls, 0);
  assert.throws(() => validateRouterlabCandidate(badSide, now));
});

test("only a fresh AI REJECT or UNCERTAIN blocks a local candidate", () => {
  assert.equal(shouldBlockRouterlabCandidate({ mode: "HYBRID_AI", decision: "REJECT" }), true);
  assert.equal(shouldBlockRouterlabCandidate({ mode: "HYBRID_AI", decision: "UNCERTAIN" }), true);
  assert.equal(shouldBlockRouterlabCandidate({ mode: "HYBRID_AI", decision: "APPROVE" }), false);
  assert.equal(shouldBlockRouterlabCandidate({ mode: "AI_TEMPORARILY_UNAVAILABLE", decision: null }), false);
  assert.equal(shouldBlockRouterlabCandidate({ mode: "AUTONOMOUS", decision: null }), false);
});

class FakeReviewLedger {
  rows = new Map<string, { id: string; account_ref: string; candidate_id: string; status: string; result: Record<string, unknown>; created_at: Date }>();
  serial = 0;
  pool = {
    connect: async () => ({
      query: async (sql: string, args: unknown[] = []) => this.query(sql, args),
      release: () => {},
    }),
    query: async (sql: string, args: unknown[] = []) => this.query(sql, args),
  };
  query(sql: string, args: unknown[] = []) {
    if (/SELECT status,result FROM public\.cb_tickwire_ai_reviews/.test(sql)) {
      const row = this.rows.get(`${args[0]}:${args[1]}`);
      return { rows: row ? [{ status: row.status, result: row.result }] : [] };
    }
    if (/SELECT created_at,result FROM public\.cb_tickwire_ai_reviews/.test(sql)) {
      const row = [...this.rows.values()].filter((item) => item.status === "unavailable" &&
        item.result.failureCategory !== "circuit_open" && item.result.failureCategory !== "quota_budget")
        .sort((a, b) => b.created_at.getTime() - a.created_at.getTime())[0];
      return { rows: row ? [{ created_at: row.created_at, result: row.result }] : [] };
    }
    if (/SELECT COALESCE\(SUM/.test(sql)) {
      const calls = [...this.rows.values()].reduce((sum, row) => {
        if (row.result.scope !== "routerlab_candidate_review") return sum;
        return sum + (row.status === "reserved" ? 2 : Math.min(2, Math.max(0, Number(row.result.calls) || 0)));
      }, 0);
      return { rows: [{ calls }] };
    }
    if (/INSERT INTO public\.cb_tickwire_ai_reviews/.test(sql)) {
      const status = /VALUES\(\$1,\$2,'unavailable'/.test(sql) ? "unavailable" : "reserved";
      const result = JSON.parse(String(args[2])) as Record<string, unknown>;
      const id = `review-${++this.serial}`;
      const row = {
        id, account_ref: String(args[0]), candidate_id: String(args[1]), status, result,
        created_at: new Date(now),
      };
      this.rows.set(`${row.account_ref}:${row.candidate_id}`, row);
      return { rows: [{ id }] };
    }
    if (/UPDATE public\.cb_tickwire_ai_reviews/.test(sql)) {
      const row = [...this.rows.values()].find((item) => item.id === args[2]);
      if (row) {
        row.status = String(args[0]);
        row.result = JSON.parse(String(args[1])) as Record<string, unknown>;
      }
      return { rows: [] };
    }
    return { rows: [] };
  }
}

test("candidate reviews deduplicate and cache only a fresh validated result", async () => {
  const ledger = new FakeReviewLedger();
  let calls = 0;
  const transport: typeof fetch = async () => {
    calls++;
    return providerReply("gpt-6-luna-trial", approved);
  };
  const first = await runRouterlabCandidateReview(ledger.pool as never, env, "b".repeat(64), candidate(), transport, now);
  const second = await runRouterlabCandidateReview(ledger.pool as never, env, "b".repeat(64), candidate(), transport, now + 1000);
  assert.equal(first.decision, "APPROVE");
  assert.equal(second.cached, true);
  assert.equal(calls, 1);
  assert.equal(ledger.rows.size, 1);
  const stored = [...ledger.rows.values()][0].result;
  assert.equal("snapshot" in stored, false);
  assert.equal(stored.candidateId, "a".repeat(64));
});

test("shared hourly call budget blocks new requests before API use", async () => {
  const ledger = new FakeReviewLedger();
  for (let index = 0; index < 5; index++) {
    const id = `seed-${index}`;
    ledger.rows.set(`seed-account-${index}:${id}`, {
      id, account_ref: `seed-account-${index}`, candidate_id: id, status: "reserved",
      result: { scope: "routerlab_candidate_review", calls: 0 }, created_at: new Date(now),
    });
  }
  let calls = 0;
  const result = await runRouterlabCandidateReview(ledger.pool as never, env, "c".repeat(64), candidate(), async () => {
    calls++;
    return providerReply("gpt-6-luna-trial", approved);
  }, now);
  assert.equal(calls, 0);
  assert.equal(result.mode, "AI_TEMPORARILY_UNAVAILABLE");
  assert.equal(result.failureCategory, "quota_budget");
});

test("temporary failure opens a 60-second circuit without extending itself", async () => {
  const ledger = new FakeReviewLedger();
  ledger.rows.set(`prior:${"e".repeat(64)}`, {
    id: "prior", account_ref: "prior", candidate_id: "e".repeat(64), status: "unavailable",
    result: { scope: "routerlab_candidate_review", failureCategory: "timeout_or_connection", calls: 1 },
    created_at: new Date(now),
  });
  let calls = 0;
  const transport: typeof fetch = async () => {
    calls++;
    return providerReply("gpt-6-luna-trial", approved);
  };
  const blocked1 = await runRouterlabCandidateReview(
    ledger.pool as never, env, "f".repeat(64), candidate(now), transport, now,
  );
  const secondCandidate = candidate(now + 5_000);
  secondCandidate.candidateId = "1".repeat(64);
  const blocked2 = await runRouterlabCandidateReview(
    ledger.pool as never, env, "f".repeat(64), secondCandidate, transport, now + 5_000,
  );
  assert.equal(blocked1.failureCategory, "circuit_open");
  assert.equal(blocked2.failureCategory, "circuit_open");
  assert.equal(calls, 0);

  const recoveredCandidate = candidate(now + 61_000);
  recoveredCandidate.candidateId = "2".repeat(64);
  const recovered = await runRouterlabCandidateReview(
    ledger.pool as never, env, "f".repeat(64), recoveredCandidate, transport, now + 61_000,
  );
  assert.equal(recovered.decision, "APPROVE");
  assert.equal(calls, 1);
});
