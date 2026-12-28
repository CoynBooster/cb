import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("FXAPIS workspace displays read-only migration and currency blockers", () => {
  const workspace = read("artifacts/coyn-booster/src/components/cb/BotFlowWorkspace.tsx");
  const readiness = read("artifacts/coyn-booster/src/components/cb/FxapisReadiness.tsx");
  assert.match(workspace, /providerMode === "fxapis_readonly".*FxapisReadiness/);
  assert.match(readiness, /not switched to trading/);
  assert.match(readiness, /status\.currencyBlocker/);
  assert.match(readiness, /No AI analysis is requested for entries blocked/);
  assert.match(readiness, /freshness not confirmed/);
});

test("client navigation exposes Dashboard, Certificates, Plans, Support, and Account without duplicate certificate cards", () => {
  const member = read("artifacts/coyn-booster/src/components/cb/MemberWorkspace.tsx");
  const navBlock = member.split("const navItems = [")[1].split("] as const")[0];
  for (const label of ["Dashboard", "Certificates", "Plans", "Support", "Account"]) {
    assert.ok(navBlock.includes(`label: "${label}"`), `missing nav item ${label}`);
  }
  assert.equal((member.match(/section === "certificates"/g) || []).length, 1);
  assert.ok(member.includes("Account Nickname"));
  assert.ok(member.includes("Search Server"));
  assert.ok(member.includes("Free Margin"));
  assert.ok(member.includes("<BotControlDeck"));
  assert.ok(member.includes('aria-label="Market scan"'));
  assert.ok(member.includes('aria-label="Market scan"'));
  assert.ok(!member.includes("Next Scan"), "must not invent a live scan countdown");
  assert.ok(!member.includes("showCertGallery"));
  assert.ok(!member.includes("DEMO ENGINE"));
});

test("TickwireAccounts hides raw webhook diagnostics and internal backend names on client dashboard by default", () => {
  const tickwire = read("artifacts/coyn-booster/src/components/cb/TickwireAccounts.tsx");
  assert.ok(tickwire.includes("showDiagnostics = false"));
  assert.ok(tickwire.includes("{showDiagnostics && ("));
  assert.ok(tickwire.includes("Reveal account number"));
  assert.ok(tickwire.includes("CurrencyBadgeIcon"));
  assert.ok(tickwire.includes("4_000"));
  assert.ok(!tickwire.includes("Add this account to Tickwire"));
  assert.ok(!tickwire.includes("No Tickwire accounts yet"));
  assert.ok(!tickwire.includes("1-trade test in Admin"));
});

test("Admin Portal separates administration sections and wires clickable AdminHelpTip popovers", () => {
  const consoleSrc = read("artifacts/coyn-booster/src/components/cb/ControlConsole.tsx");
  const tabsBlock = consoleSrc.split("const tabs = [")[1].split("] as const")[0];
  for (const label of [
    "Overview",
    "Users & Accounts",
    "Subscriptions",
    "Risk & Execution Settings",
    "Broker Connection",
    "Website Settings",
    "AI Models & API Keys",
    "Support",
  ]) {
    assert.ok(tabsBlock.includes(`label: "${label}"`), `missing admin tab ${label}`);
  }
  assert.ok(consoleSrc.includes("Open Client Dashboard"));
  const helpCount = (consoleSrc.match(/<AdminHelpTip/g) || []).length;
  assert.ok(helpCount >= 10, `expected at least 10 AdminHelpTip popovers, found ${helpCount}`);

  const tip = read("artifacts/coyn-booster/src/components/cb/AdminHelpTip.tsx");
  assert.ok(tip.includes("What it does"));
  assert.ok(tip.includes("What it controls"));
  assert.ok(tip.includes("When changed"));
});

test("BrokerLogo renders inline SVG marks and auto-detects broker from server name", async () => {
  const { detectBrokerId } = await import("../artifacts/coyn-booster/src/components/cb/BrokerLogo");
  assert.equal(detectBrokerId("Exness-MT5Trial10"), "exness");
  assert.equal(detectBrokerId("Deriv-Demo"), "deriv");
  assert.equal(detectBrokerId("Weltrade-Real"), "weltrade");
  assert.equal(detectBrokerId("VantageInternational-Demo"), "vantage");
  assert.equal(detectBrokerId("SomeOtherBroker-MT5"), null);
  const tickwire = read("artifacts/coyn-booster/src/components/cb/TickwireAccounts.tsx");
  const member = read("artifacts/coyn-booster/src/components/cb/MemberWorkspace.tsx");
  assert.ok(tickwire.includes("<BrokerLogo"));
  assert.ok(member.includes("<BrokerLogo"));
  const execSrc = read("artifacts/coyn-booster/src/lib/tickwire-execution.server.ts");
  assert.ok(execSrc.includes("leverage: Number(info.leverage)"));
  const workerSrc = read("artifacts/coyn-booster/src/lib/tickwire-worker.server.ts");
  assert.ok(!workerSrc.includes("acct.leverage : Number.NaN"));
});

test("server boot and read-only tickwire GET never auto-start the trading bot", () => {
  const api = read("artifacts/coyn-booster/src/lib/site-api.server.ts");
  assert.ok(api.includes("Bot disarmed automatically after server restart"));
  assert.ok(api.includes("Never auto-start the worker loop from a read-only GET"));
  const loopCalls = (api.match(/ensureTickwireWorkerLoop\(/g) || []).length;
  assert.equal(loopCalls, 1, "ensureTickwireWorkerLoop should only be called on explicit Start");
});

test("worker routes demo decisions through validated AI Brain schema with no legacy signal fallback", async () => {
  const { runAiBrainDecision } = await import("../artifacts/coyn-booster/src/lib/ai-brain.server");
  const baseSnap = {
    symbol: "FX Vol 20", timeframe: "M5", observedAtMs: Date.now(),
    quote: { bid: 100, ask: 100.2, spreadPoints: 20, timeMs: Date.now(), fresh: true },
    candles: Array.from({ length: 8 }, (_, i) => ({ time: Math.floor(Date.now() / 1000) - (8 - i) * 300, open: 100, high: 101, low: 99, close: 100.5 })),
    contractSpec: { digits: 2, tickSize: 0.01, tickValue: 0.01, volumeMin: 0.01, volumeMax: 10, volumeStep: 0.01 },
    account: { currency: "USD", balance: 500, equity: 500, freeMargin: 500, demoMode: true },
    openPositions: [], robotState: "READY_DEMO",
  };
  const now = Date.now();
  const transport: typeof fetch = async () => Response.json({ model: "openai/gpt-5.5", choices: [{ message: { content: JSON.stringify({ decision: "BUY", symbol: "WRONG_SYMBOL", timeframe: "M5", reason: "Cross-symbol contamination test payload.", confidence: 80, stopLoss: 99, takeProfit: 102, timestampMs: now, expiresAtMs: now + 20000, invalidation: "invalid" }) } }] });
  const res = await runAiBrainDecision({ snapshot: baseSnap, selection: { enabled: true, primaryModelId: "openai/gpt-5.5", reviewerModelIds: [], modelRoles: {}, reviewMode: "primary_only", dailySpendCapUsd: 2, monthlySpendCapUsd: 20, lowBalanceWarnUsd: 1, requestTimeoutMs: 5000, maxRetries: 0 }, usage: { dailySpendUsd: 0, monthlySpendUsd: 0, reportedBalanceUsd: null, callsToday: 0 }, env: { OPENROUTER_API_KEY: "sk-or-unit-test-key" }, transport, nowMs: now });
  assert.equal(res.decision, "WAIT", "wrong-symbol AI output must never authorize a trade");
  assert.equal(res.usedLegacyStrategy, false);
});

test("quickScalpProfitTargetUsd scales with lot size, Exness SVG is centered, and RouterLab uses compact candles + 30s timeout", async () => {
  const { quickScalpProfitTargetUsd } = await import(
    "../artifacts/coyn-booster/src/lib/tickwire-worker.server"
  );
  assert.equal(quickScalpProfitTargetUsd(0.01), 0.8);
  assert.equal(quickScalpProfitTargetUsd(0.05), 2);
  assert.equal(quickScalpProfitTargetUsd(0.1), 4);
  assert.equal(quickScalpProfitTargetUsd(1), 40);

  const logoSrc = read("artifacts/coyn-booster/src/components/cb/BrokerLogo.tsx");
  assert.ok(logoSrc.includes('translate(-2.1 0)'), "Exness ex mark should be centered");
  assert.ok(logoSrc.includes("export function CurrencyBadgeIcon"));

  const routerlabSrc = read("artifacts/coyn-booster/src/lib/routerlab-trading.server.ts");
  assert.ok(routerlabSrc.includes("m1: m1.slice(-20), m5: m5.slice(-25), m15: m15.slice(-12)"));
  assert.ok(routerlabSrc.includes("positiveInteger(env.AI_TIMEOUT_SECONDS, 30, 45)"));
});


