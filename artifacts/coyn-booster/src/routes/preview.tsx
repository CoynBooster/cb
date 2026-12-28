import { useState } from "react";
import { ControlConsole } from "@/components/cb/ControlConsole";
import { createFileRoute } from "@tanstack/react-router";
import { MemberWorkspace, disconnectedWorkspaceState } from "@/components/cb/MemberWorkspace";
import { BotFlowWorkspace } from "@/components/cb/BotFlowWorkspace";
import { OPENROUTER_ALLOWLISTED_MODELS } from "@/lib/ai-brain-config";
import type { WorkspaceStateDto } from "@/lib/bot-workspace";

export const Route = createFileRoute("/preview")({ component: PreviewShowcase });

const modelStates: WorkspaceStateDto["models"]["modelStates"] = Object.fromEntries(
  OPENROUTER_ALLOWLISTED_MODELS.map((m, i) => [m.id, { state: i === 0 ? "test_passed" : i === 1 ? "available" : "not_selected", lastCheckedAt: null, lastTestPassedAt: null, lastErrorCode: null }]),
);
const allowlist = OPENROUTER_ALLOWLISTED_MODELS.map((m) => ({ ...m, suggestedRole: String(m.suggestedRole) }));
const pricing = Object.fromEntries(OPENROUTER_ALLOWLISTED_MODELS.map((m) => [m.id, null]));

function scenarioState(kind: "models" | "connect" | "symbol" | "ready" | "live"): WorkspaceStateDto {
  const account = {
    accountId: "preview-acc",
    name: "Demo Trading Account",
    holderName: "Demo Account Holder",
    login: "20248817",
    server: "Weltrade-Demo",
    broker: "Weltrade",
    currency: "USD",
    balance: 1250.4,
    equity: 1254.1,
    freeMargin: 1230.8,
    margin: 23.3,
    connectionStatus: "CONNECTED",
    kind: "demo",
    selected: true,
  };
  const step = kind === "models" ? "models" : kind === "connect" ? "connect" : kind === "symbol" ? "symbol" : "ready";
  const primary = kind === "models" ? null : OPENROUTER_ALLOWLISTED_MODELS[0].id;
  return {
    canControlBroker: true,
    canManageAccounts: true,
    notice: null,
    models: {
      primaryModelId: primary,
      reviewerModelIds: primary ? [OPENROUTER_ALLOWLISTED_MODELS[1].id, OPENROUTER_ALLOWLISTED_MODELS[2].id] : [],
      allowlist,
      pricing,
      keyConfigured: false,
      modelStates,
      billingNotice: "Coyn Booster platform access and OpenRouter API usage are separate. OpenRouter calls are metered per token at each model's published rate.",
    },
    account: kind === "connect" || kind === "models" ? null : account,
    accounts: kind === "connect" || kind === "models" ? [] : [account],
    brokerConnected: kind !== "connect" && kind !== "models",
    accountError: null,
    verifiedSymbol: kind === "ready" || kind === "live" ? "XAUUSD" : null,
    step,
    bot: {
      running: kind === "live",
      lastSignalSummary: kind === "live" ? "AI WAIT: spread within limit, confidence below entry threshold — holding without new orders." : null,
      lastCycleAt: null,
      lastReason: null,
      symbol: "XAUUSD",
      openPositions: kind === "live" ? [
        { id: "1", symbol: "XAUUSD", side: "BUY", volume: 0.02, openPrice: 4320.4, currentPrice: 4322.15, profit: 3.5, stopLoss: 4305, takeProfit: 4350, ownedByBot: true },
        { id: "2", symbol: "BTCUSD", side: "SELL", volume: 0.04, openPrice: 97020, currentPrice: 97057.5, profit: -2.3, stopLoss: 97250, takeProfit: 96300, ownedByBot: true },
      ] : [],
      positionsReported: kind === "live",
      floatingProfit: kind === "live" ? 1.2 : null,
      balance: kind === "symbol" || kind === "ready" || kind === "live" ? 1250.4 : null,
      equity: kind === "symbol" || kind === "ready" || kind === "live" ? 1254.1 : null,
      freeMargin: kind === "symbol" || kind === "ready" || kind === "live" ? 1230.8 : null,
      currency: "USD",
      server: kind === "connect" || kind === "models" ? null : "Weltrade-Demo",
      login: kind === "connect" || kind === "models" ? null : "20248817",
      wins: kind === "live" ? 6 : null,
      losses: kind === "live" ? 3 : null,
      netClosedProfit: null,
      closedTrades: kind === "live" ? [
        { id: "c1", closeTime: new Date("2026-12-27T14:22:00Z").toISOString(), symbol: "BTCUSD", side: "BUY", volume: 0.02, profit: 4.6 },
        { id: "c2", closeTime: new Date("2026-12-27T14:10:00Z").toISOString(), symbol: "FX Vol 20", side: "BUY", volume: 0.02, profit: -1.4 },
      ] : [],
      closedHistoryAvailable: kind === "live",
      brokerDemoAccepted: true,
      tradingKeyConfigured: true,
      readinessBlockers: [],
      safetyReviewCount: 0,
    },
    access: { tier: "pro", role: "owner" },
  };
}

function PreviewShowcase() {
  const [mode, setMode] = useState<"member" | "control" | "flow">("member");
  const [flowKind, setFlowKind] = useState<"models" | "connect" | "symbol" | "ready" | "live">("models");
  return <>
    <div style={{ background: "#071324", padding: 12, color: "#fff", borderBottom: "1px solid rgba(56,189,248,0.25)" }}>
      <div className="flex flex-wrap items-center gap-2">
        <button style={{ padding: 8, border: "1px solid #334155", borderRadius: 6 }} onClick={() => setMode(mode === "member" ? "control" : "member")}>{mode === "control" ? "View member layout" : "View legacy admin layout"}</button>
        <button style={{ padding: 8, border: "1px solid #38bdf8", borderRadius: 6, background: mode === "flow" ? "#0ea5e9" : "transparent", color: mode === "flow" ? "#031020" : "#7dd3fc" }} onClick={() => setMode("flow")}>View AI bot flow</button>
        {mode === "flow" && (["models", "connect", "symbol", "ready", "live"] as const).map((k) => (
          <button key={k} style={{ padding: "6px 10px", border: "1px solid rgba(56,189,248,0.35)", borderRadius: 6, background: flowKind === k ? "rgba(56,189,248,0.22)" : "transparent" }} onClick={() => setFlowKind(k)}>
            {k}
          </button>
        ))}
      </div>
      <p style={{ marginTop: 6, fontSize: 11, color: "#94a3b8" }}>Layout preview only · sample figures shown solely in this isolated showcase · no real admin session or broker connection</p>
    </div>
    {mode === "control" ? <ControlConsole preview /> : mode === "flow" ? <BotFlowWorkspace onSignOut={() => {}} previewState={scenarioState(flowKind)} /> : <MemberWorkspace preview state={disconnectedWorkspaceState}
    user={{ id: "preview", displayName: "Preview member", email: "" }} />}
  </>;
}
