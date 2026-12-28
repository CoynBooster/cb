import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  OPENROUTER_ALLOWLISTED_MODELS,
  maskSecretHint,
} from "../artifacts/coyn-booster/src/lib/ai-brain-config";
import {
  areLegacyStrategiesEnabled,
  buildAiBrainPublicStatus,
  runAiBrainDecision,
  testAiBrainModel,
} from "../artifacts/coyn-booster/src/lib/ai-brain.server";
import {
  evaluateSymbolPolicy,
  isProfitTargetReached,
  validateBrokerSymbolForAiDemo,
} from "../artifacts/coyn-booster/src/lib/symbol-policy";

const NOW = 1_800_000_000_000;
const BASE_ENV = { OPENROUTER_API_KEY: "sk-or-test-key-1234567890" };

function baseSnapshot(overrides: Record<string, unknown> = {}) {
  return {
    symbol: "FX Vol 20",
    timeframe: "M5",
    observedAtMs: NOW,
    quote: { bid: 100.0, ask: 100.2, spreadPoints: 20, timeMs: NOW, fresh: true },
    candles: Array.from({ length: 6 }, (_, i) => ({
      time: Math.floor(NOW / 1000) - (6 - i) * 300,
      open: 100,
      high: 101,
      low: 99,
      close: 100.5,
    })),
    contractSpec: {
      digits: 2,
      tickSize: 0.01,
      tickValue: 0.01,
      volumeMin: 0.01,
      volumeMax: 10,
      volumeStep: 0.01,
    },
    account: {
      currency: "USD",
      balance: 1000,
      equity: 1000,
      freeMargin: 1000,
      leverage: 500,
      demoMode: true,
    },
    openPositions: [],
    robotState: "READY_DEMO",
    ...overrides,
  };
}

function decisionReply(overrides: Record<string, unknown> = {}, usage: Record<string, unknown> = { prompt_tokens: 120, completion_tokens: 45, cost: 0.0012 }) {
  return Response.json({
    model: "openai/gpt-5.5",
    usage,
    choices: [
      {
        message: {
          content: JSON.stringify({
            decision: "BUY",
            symbol: "FX Vol 20",
            timeframe: "M5",
            reason: "Clean breakout above recent range with tight spread.",
            confidence: 72,
            stopLoss: 99.0,
            takeProfit: 102.0,
            timestampMs: NOW,
            expiresAtMs: NOW + 30_000,
            invalidation: "Close below 99.2 invalidates setup.",
            ...overrides,
          }),
        },
      },
    ],
  });
}

test("retired strategies archive integrity matches SHA-256 manifest and marks RETIRED", () => {
  const manifestRaw = readFileSync(new URL("../archive/retired-strategies/manifest.json", import.meta.url), "utf8");
  const manifest = JSON.parse(manifestRaw) as {
    status: string;
    files: Array<{ archivedFile: string; sha256: string; bytes: number; status: string }>;
  };
  assert.match(manifest.status, /RETIRED \/ ARCHIVED \/ NOT FOR EXECUTION/);
  assert.ok(manifest.files.length >= 6);
  for (const entry of manifest.files) {
    const content = readFileSync(new URL(`../archive/retired-strategies/${entry.archivedFile}`, import.meta.url));
    assert.equal(content.length, entry.bytes, entry.archivedFile);
    assert.equal(createHash("sha256").update(content).digest("hex"), entry.sha256, entry.archivedFile);
    assert.equal(entry.status, "RETIRED_ARCHIVED_NOT_FOR_EXECUTION");
  }
  const readme = readFileSync(new URL("../archive/retired-strategies/README.md", import.meta.url), "utf8");
  assert.match(readme, /RETIRED \/ ARCHIVED \/ NOT FOR EXECUTION/);
  assert.equal(areLegacyStrategiesEnabled({}), false);
  assert.equal(areLegacyStrategiesEnabled({ CB_AI_BRAIN_MODE: "openrouter", CB_LEGACY_STRATEGIES_ENABLED: "true" }), false);
});

test("allowlisted models exclude unverified Gemini Hydrogen Super and fake TeraFX pricing", () => {
  for (const m of OPENROUTER_ALLOWLISTED_MODELS) {
    assert.doesNotMatch(m.displayName, /Hydrogen Super/i);
    assert.doesNotMatch(m.id, /hydrogen/i);
    assert.equal(m.pricingUsdPerMillion, null);
    assert.match(m.pricingUrl, /^https:\/\/openrouter\.ai\//);
  }
  assert.equal(maskSecretHint("sk-or-test-key-1234567890"), "••••7890");
  assert.equal(maskSecretHint(""), "Not configured");
});

test("symbol policy supports any broker-verified symbol while pre-order validation still requires exact broker match and demo mode", () => {
  for (const sym of ["FX Vol 20", "FlipX 1", "FlipX 2", "BTCUSD", "XAUUSDm"]) {
    assert.equal(evaluateSymbolPolicy(sym).allowedForAiTest, true, sym);
  }
  assert.match(evaluateSymbolPolicy("FX Vol 20").slippageWarning, /guaranteed maximum loss/i);
  const base = {
    requestedSymbol: "FX Vol 20",
    brokerSymbols: ["FX Vol 20", "SFX Vol 20"],
    tradeable: true,
    demoMode: true,
    expectedServer: "Weltrade-Demo",
    connectedServer: "Weltrade-Demo",
    quoteTimeMs: NOW - 1000,
    nowMs: NOW,
    maxQuoteAgeMs: 10_000,
    spreadPoints: 20,
    maxSpreadPoints: 100,
    volume: 0.01,
    volumeMin: 0.01,
    volumeMax: 10,
    volumeStep: 0.01,
    freeMargin: 500,
    requiredMargin: 20,
  };
  assert.equal(validateBrokerSymbolForAiDemo(base).ok, true);
  const notExact = validateBrokerSymbolForAiDemo({ ...base, requestedSymbol: "fx vol 20" });
  assert.equal(notExact.ok, false);
  assert.equal(notExact.exactBrokerSymbol, null);
  assert.equal(validateBrokerSymbolForAiDemo({ ...base, demoMode: false }).ok, false);
  assert.equal(validateBrokerSymbolForAiDemo({ ...base, connectedServer: "Other-Server" }).ok, false);
});

test("AI brain coordinator validates strict schema, enforces spend caps, never uses majority vote blindly, and fails closed to WAIT", async () => {
  const baseSelection = {
    enabled: true,
    primaryModelId: "openai/gpt-5.5",
    reviewerModelIds: ["anthropic/claude-sonnet-4.6"],
    modelRoles: {
      "openai/gpt-5.5": "primary_analyst" as const,
      "anthropic/claude-sonnet-4.6": "risk_reviewer" as const,
    },
    reviewMode: "disagreement_or_uncertain" as const,
    dailySpendCapUsd: 2,
    monthlySpendCapUsd: 20,
    lowBalanceWarnUsd: 1,
    requestTimeoutMs: 5000,
    maxRetries: 0,
  };
  const baseUsage = { dailySpendUsd: 0, monthlySpendUsd: 0, reportedBalanceUsd: 10, callsToday: 0 };

  // Spend cap hit -> WAIT without network call
  const capped = await runAiBrainDecision({
    snapshot: baseSnapshot(),
    selection: baseSelection,
    usage: { ...baseUsage, dailySpendUsd: 2 },
    env: BASE_ENV,
    nowMs: NOW,
    transport: async () => {
      assert.fail("must not call OpenRouter when spend cap reached");
    },
  });
  assert.equal(capped.decision, "WAIT");
  assert.equal(capped.failureCode, "spend_cap_reached");
  assert.equal(capped.usedLegacyStrategy, false);
  assert.equal(capped.orderAuthorized, false);

  // Disagreement between primary (BUY) and reviewer (WAIT) -> WAIT
  let callNum = 0;
  const disagreed = await runAiBrainDecision({
    snapshot: baseSnapshot(),
    selection: baseSelection,
    usage: baseUsage,
    env: BASE_ENV,
    nowMs: NOW,
    transport: async () => {
      callNum++;
      return callNum === 1 ? decisionReply({ decision: "BUY", confidence: 65 }) : decisionReply({ decision: "WAIT", confidence: 60 });
    },
  });
  assert.equal(callNum, 2);
  assert.equal(disagreed.decision, "WAIT");
  assert.equal(disagreed.failureCode, "reviewer_disagreement");
  assert.equal(disagreed.majorityVoteAloneIgnored, true);

  // Invalid free-form text -> WAIT
  const invalidJson = await runAiBrainDecision({
    snapshot: baseSnapshot(),
    selection: { ...baseSelection, reviewMode: "primary_only" },
    usage: baseUsage,
    env: BASE_ENV,
    nowMs: NOW,
    transport: async () => Response.json({ model: "openai/gpt-5.5", choices: [{ message: { content: "BUY NOW GUARANTEED!" } }] }),
  });
  assert.equal(invalidJson.decision, "WAIT");
  assert.equal(invalidJson.failureCode, "provider_error");

  // Rate limit 429 -> WAIT without leaking key
  const rateLimited = await runAiBrainDecision({
    snapshot: baseSnapshot(),
    selection: { ...baseSelection, reviewMode: "primary_only" },
    usage: baseUsage,
    env: BASE_ENV,
    nowMs: NOW,
    transport: async () => new Response("rate limit " + BASE_ENV.OPENROUTER_API_KEY, { status: 429 }),
  });
  assert.equal(rateLimited.decision, "WAIT");
  assert.equal(rateLimited.failureCode, "rate_limited");
  assert.ok(!JSON.stringify(rateLimited).includes(BASE_ENV.OPENROUTER_API_KEY));

  // Unexpired matching agreement -> still orderAuthorized: false (execution engine must gate)
  callNum = 0;
  const agreed = await runAiBrainDecision({
    snapshot: baseSnapshot(),
    selection: { ...baseSelection, reviewMode: "always_on_entry" },
    usage: baseUsage,
    env: BASE_ENV,
    nowMs: NOW,
    transport: async () => {
      callNum++;
      return decisionReply({ decision: "BUY", confidence: 82 });
    },
  });
  assert.equal(callNum, 2);
  assert.equal(agreed.decision, "BUY");
  assert.equal(agreed.orderAuthorized, false);
  assert.equal(agreed.demoOnly, true);
  assert.equal(agreed.totalReportedCostUsd, 0.0024);

  // Profit target acts strictly as a stop condition for new entries
  assert.equal(isProfitTargetReached({ targetBalance: 1050, targetProfitUsd: null, startingBalance: 1000, currentEquity: 1050 }).reached, true);
  assert.equal(isProfitTargetReached({ targetBalance: null, targetProfitUsd: 50, startingBalance: 1000, currentEquity: 1040 }).reached, false);
});

test("RouterLab GPT uses its own key and pinned endpoint and fails closed on errors", async () => {
  const selection = {
    enabled: true, primaryModelId: "gpt-6-luna-trial", reviewerModelIds: [],
    modelRoles: {}, reviewMode: "primary_only" as const, dailySpendCapUsd: 2,
    monthlySpendCapUsd: 20, lowBalanceWarnUsd: 1, requestTimeoutMs: 5000, maxRetries: 0,
  };
  const usage = { dailySpendUsd: 0, monthlySpendUsd: 0, reportedBalanceUsd: null, callsToday: 0 };
  const env = { ROUTERLAB_API_KEY: "fixture-routerlab-key", ROUTERLAB_BASE_URL: "https://api.routerlab.ch/v1", ...BASE_ENV };
  const calls: string[] = [];
  const result = await runAiBrainDecision({
    snapshot: baseSnapshot(), selection, usage, env, nowMs: NOW,
    transport: async (url, init) => {
      calls.push(String(url));
      assert.equal(new Headers(init?.headers).get("authorization"), `Bearer ${env.ROUTERLAB_API_KEY}`);
      assert.equal(JSON.parse(String(init?.body)).model, "gpt-6-luna-trial");
      const reply = await decisionReply().json();
      return Response.json({ ...reply, model: "gpt-6-luna-trial" });
    },
  });
  assert.deepEqual(calls, ["https://api.routerlab.ch/v1/chat/completions"]);
  assert.equal(result.decision, "BUY");
  assert.equal(result.orderAuthorized, false);
  assert.ok(!JSON.stringify(result).includes(env.ROUTERLAB_API_KEY));

  for (const badEnv of [
    { ...env, ROUTERLAB_BASE_URL: "https://example.invalid/v1" },
    { ...env, ROUTERLAB_BASE_URL: "https://api.routerlab.ch:8443/v1" },
    { ...env, ROUTERLAB_API_KEY: "" },
  ]) {
    const blocked = await runAiBrainDecision({
      snapshot: baseSnapshot(), selection, usage, env: badEnv, nowMs: NOW,
      transport: async () => assert.fail("invalid RouterLab configuration must not send a request"),
    });
    assert.equal(blocked.decision, "WAIT");
  }
  const denied = await runAiBrainDecision({
    snapshot: baseSnapshot(), selection, usage, env, nowMs: NOW,
    transport: async () => new Response("denied", { status: 401 }),
  });
  assert.equal(denied.decision, "WAIT");
  assert.equal(denied.failureCode, "missing_key");
  const mismatched = await runAiBrainDecision({
    snapshot: baseSnapshot(), selection, usage, env, nowMs: NOW,
    transport: async () => decisionReply(),
  });
  assert.equal(mismatched.decision, "WAIT");
  assert.equal(mismatched.failureCode, "model_unavailable");
  const reviewed = await runAiBrainDecision({
    snapshot: baseSnapshot(),
    selection: { ...selection, reviewerModelIds: ["anthropic/claude-sonnet-4.6"], reviewMode: "always_on_entry" },
    usage, env, nowMs: NOW,
    transport: async (url, init) => {
      const requestUrl = String(url);
      if (requestUrl.startsWith("https://api.routerlab.ch/")) {
        assert.equal(new Headers(init?.headers).get("authorization"), `Bearer ${env.ROUTERLAB_API_KEY}`);
        const reply = await decisionReply().json();
        return Response.json({ ...reply, model: "gpt-6-luna-trial" });
      }
      assert.equal(requestUrl, "https://openrouter.ai/api/v1/chat/completions");
      assert.equal(new Headers(init?.headers).get("authorization"), `Bearer ${BASE_ENV.OPENROUTER_API_KEY}`);
      return decisionReply();
    },
  });
  assert.equal(reviewed.decision, "BUY");
  assert.equal(reviewed.attempts.length, 2);
  const status = buildAiBrainPublicStatus({ selection, usage, env });
  assert.equal(status.gateway, "routerlab");
  assert.equal(status.modelStates["gpt-6-luna-trial"].state, "key_configured");
  assert.ok(!JSON.stringify(status).includes(env.ROUTERLAB_API_KEY));
});

test("free OpenRouter model uses the configured gateway and waits when rate limited", async () => {
  const selection = {
    enabled: true, primaryModelId: "google/gemma-4-31b-it:free", reviewerModelIds: [],
    modelRoles: {}, reviewMode: "primary_only" as const, dailySpendCapUsd: 2,
    monthlySpendCapUsd: 20, lowBalanceWarnUsd: 1, requestTimeoutMs: 5000, maxRetries: 0,
  };
  const result = await runAiBrainDecision({
    snapshot: baseSnapshot(), selection,
    usage: { dailySpendUsd: 0, monthlySpendUsd: 0, reportedBalanceUsd: null, callsToday: 0 },
    env: BASE_ENV, nowMs: NOW,
    transport: async (url, init) => {
      assert.equal(String(url), "https://openrouter.ai/api/v1/chat/completions");
      assert.equal(JSON.parse(String(init?.body)).model, selection.primaryModelId);
      return new Response("rate limited", { status: 429 });
    },
  });
  assert.equal(result.decision, "WAIT");
  assert.equal(result.failureCode, "rate_limited");
});

test("4-state model verification strictly separates selected, key_configured, available, and test_passed", async () => {
  const statusNoKey = buildAiBrainPublicStatus({
    selection: {
      enabled: false,
      primaryModelId: "openai/gpt-5.5",
      reviewerModelIds: [],
      modelRoles: {},
      reviewMode: "primary_only",
      dailySpendCapUsd: 2,
      monthlySpendCapUsd: 20,
      lowBalanceWarnUsd: 1,
      requestTimeoutMs: 15000,
      maxRetries: 1,
    },
    usage: { dailySpendUsd: 0, monthlySpendUsd: 0, reportedBalanceUsd: null, callsToday: 0 },
    env: {},
  });
  assert.equal(statusNoKey.modelStates["openai/gpt-5.5"].state, "selected");
  assert.equal(statusNoKey.keyConfigured, false);
  assert.ok(!JSON.stringify(statusNoKey).includes(BASE_ENV.OPENROUTER_API_KEY));

  const statusWithKey = buildAiBrainPublicStatus({
    selection: statusNoKey.selection,
    usage: statusNoKey.usage,
    env: BASE_ENV,
  });
  assert.equal(statusWithKey.modelStates["openai/gpt-5.5"].state, "key_configured");

  const probe = await testAiBrainModel("openai/gpt-5.5", BASE_ENV, async () => decisionReply({ decision: "WAIT" }), NOW);
  assert.equal(probe.ok, true);
  assert.equal(probe.state, "test_passed");

  const blockedModel = await testAiBrainModel("fake/hydrogen-super", BASE_ENV, async () => {
    assert.fail("must not call unallowlisted model");
  }, NOW);
  assert.equal(blockedModel.ok, false);
  assert.equal(blockedModel.errorCode, "model_not_allowlisted");
});
