import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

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
  assert.ok(member.includes("active trading pair"));
  assert.ok(member.includes("Next Scan"));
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
    "The Bot & Policies",
    "Strategies",
    "Connections & Monitor",
    "Website Config",
    "AI status",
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

test("strategy switches, profit exits, and worker arbitration remain separate and owner-only", () => {
  const consoleSrc = read("artifacts/coyn-booster/src/components/cb/ControlConsole.tsx");
  assert.ok(consoleSrc.includes("data-testid={`switch-strategy-${key}`}"));
  assert.ok(consoleSrc.includes("data-testid=\"button-pause-all-strategies\""));
  assert.ok(consoleSrc.includes("data-testid=\"button-save-strategy-selection\""));
  assert.ok(consoleSrc.includes("It does not enable or disable any entry strategy"));

  const apiSrc = read("artifacts/coyn-booster/src/lib/site-api.server.ts");
  const exitRoute = apiSrc.split('if (path === "/api/cb/owner/execution-mode")')[1]
    .split('if (path === "/api/cb/owner/trade-policy")')[0];
  assert.match(exitRoute, /if \(!permanentOwner\)/);

  const workerSrc = read("artifacts/coyn-booster/src/lib/tickwire-worker.server.ts");
  assert.match(workerSrc, /SELECT mode FROM public\.cb_owner_execution_modes/);
  assert.match(workerSrc, /const entryExecutionMode: "standard_scalping" = "standard_scalping"/);
  assert.match(workerSrc, /executionMode: entryExecutionMode/);
  assert.match(workerSrc, /if \(!switches\[strategyId\]\) return/);
  assert.match(workerSrc, /resolveStrategyCandidates/);
  assert.match(workerSrc, /topDownBlockReason/);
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

test("HFT Fast Market mode detects confirmed pullback continuation while still blocking counter-trend M15 entries", async () => {
  const { evaluateDeterministicM1Signal, trendAlignmentBlockReason } = await import(
    "../artifacts/coyn-booster/src/lib/tickwire-worker.server"
  );
  const nowSec = Math.floor(Date.now() / 60_000) * 60;
  const candles = Array.from({ length: 24 }, (_, i) => {
    const base = 50000 + i * 20;
    return { time: nowSec - (24 - i) * 60, open: base, high: base + 18, low: base - 10, close: base + 12 };
  });
  // Pullback bar touching EMA(5), then bullish resume bar closing above EMA(5) & prior bar high
  const last = candles[candles.length - 1];
  const prev = candles[candles.length - 2];
  prev.open = 50430;
  prev.close = 50410;
  prev.high = 50435;
  prev.low = 50395;
  last.open = 50410;
  last.low = 50400;
  last.high = 50470;
  last.close = 50465;

  const sig = evaluateDeterministicM1Signal(candles, "RANGE_MEAN_REVERSION", {
    executionMode: "hft_tick",
    atr: 40,
  });
  assert.ok(sig && sig.side === "BUY", "expected BUY signal in hft_tick mode");

  const rising = (count: number, stepSec: number) =>
    Array.from({ length: count }, (_, i) => {
      const base = 49000 + i * 50;
      return { time: nowSec - (count - i) * stepSec, open: base, high: base + 40, low: base - 15, close: base + 35 };
    });
  const m5 = rising(30, 300);
  const m15 = rising(15, 900);
  assert.equal(
    trendAlignmentBlockReason(sig, candles, m5, m15, (nowSec + 10) * 1000, "hft_tick"),
    null,
  );
  assert.match(
    trendAlignmentBlockReason({ ...sig, side: "SELL" }, candles, m5, m15, (nowSec + 10) * 1000, "hft_tick") || "",
    /opposes the M15/,
  );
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
