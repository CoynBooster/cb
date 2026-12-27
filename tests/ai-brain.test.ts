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

test("Weltrade FX Vol / FlipX symbol policy blocks SFX Vol, PainX, GainX, Crash, Boom, SwitchX", () => {
  assert.equal(evaluateSymbolPolicy("FX Vol 20").allowedForAiTest, true);
  assert.equal(evaluateSymbolPolicy("FlipX 1").allowedForAiTest, true);
  assert.equal(evaluateSymbolPolicy("FlipX 2").allowedForAiTest, true);
  for (const bad of ["SFX Vol 20", "PainX 400", "GainX 800", "SwitchX 600", "Crash 1000 Index", "Boom 500 Index", "Spike 10"]) {
    const res = evaluateSymbolPolicy(bad);
    assert.equal(res.allowedForAiTest, false, bad);
    assert.equal(res.family, "REJECTED", bad);
  }
  const validDemo = validateBrokerSymbolForAiDemo({
    requestedSymbol: "FX Vol 20",
    brokerSymbols: ["FX Vol 20", "FlipX 1"],
    tradeable: true,
    demoMode: true,
    expectedServer: "Weltrade-Synthetics-Demo",
    connectedServer: "Weltrade-Synthetics-Demo",
    quoteTimeMs: NOW,
    nowMs: NOW,
    spreadPoints: 15,
    maxSpreadPoints: 50,
    volume: 0.02,
    volumeMin: 0.01,
    volumeMax: 10,
    volumeStep: 0.01,
    freeMargin: 100,
    requiredMargin: 10,
  });
  assert.equal(validDemo.ok, true);
  assert.match(validDemo.slippageWarning, /Never treat a stop-loss as a guaranteed maximum loss/i);

  const nonDemo = validateBrokerSymbolForAiDemo({
    requestedSymbol: "FX Vol 20",
    brokerSymbols: ["FX Vol 20"],
    tradeable: true,
    demoMode: false,
    expectedServer: "Weltrade-Live",
    connectedServer: "Weltrade-Live",
    quoteTimeMs: NOW,
    nowMs: NOW,
    spreadPoints: 15,
    maxSpreadPoints: 50,
    volume: 0.01,
    volumeMin: 0.01,
    volumeMax: 10,
    volumeStep: 0.01,
    freeMargin: 100,
    requiredMargin: 10,
  });
  assert.equal(nonDemo.ok, false);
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
