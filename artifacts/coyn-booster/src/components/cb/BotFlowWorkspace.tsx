import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Bot,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  LogOut,
  PlugZap,
  Power,
  RefreshCw,
  Search,
  ShieldCheck,
  Square,
  TrendingDown,
  TrendingUp,
  XCircle,
  Zap,
} from "lucide-react";
import { memberFetch, useSiteAuth } from "./SiteAuth";
import { BrokerLogo, CurrencyBadgeIcon } from "./BrokerLogo";
import { ModelProviderMark } from "./ModelProviderMark";
import { CBMark } from "./shared";
import { modelIdentity } from "../../lib/model-identity";
import { AI_ROLE_LABELS, type AiModelRole } from "../../lib/ai-brain-config";
import {
  STARTUP_STEP_LABELS,
  type StartupStepEvent,
  type StartupStepId,
  type StartupStreamEvent,
  type VerifiedSymbolSummary,
  type WorkspaceStateDto,
  type WorkspaceStep,
} from "../../lib/bot-workspace";
import { createNdjsonParser } from "../../lib/ndjson-stream";
import "./workspace.css";

type ChecklistRowState = { status: "pending" | "active" | "passed" | "warning" | "failed"; detail?: string };

const MODEL_STATUS_LABELS: Record<string, { label: string; cls: string }> = {
  test_passed: { label: "Test passed", cls: "border-emerald-400/40 bg-emerald-500/10 text-emerald-200" },
  available: { label: "Available", cls: "border-sky-400/40 bg-sky-500/10 text-sky-200" },
  key_configured: { label: "Key configured (untested)", cls: "border-amber-400/35 bg-amber-500/10 text-amber-200" },
  selected: { label: "Selected (no key)", cls: "border-white/15 bg-white/5 text-zinc-300" },
  not_selected: { label: "Not selected", cls: "border-white/10 bg-white/[0.03] text-zinc-400" },
  rate_limited: { label: "Rate limited", cls: "border-amber-400/35 bg-amber-500/10 text-amber-200" },
  unavailable: { label: "Unavailable", cls: "border-red-400/35 bg-red-500/10 text-red-200" },
  error: { label: "Test failed", cls: "border-red-400/35 bg-red-500/10 text-red-200" },
};

function shortModelName(modelId: string, displayName?: string): string {
  const ident = modelIdentity(modelId);
  if (ident.label === "OpenAI") return "ChatGPT";
  if (ident.label === "Anthropic") return "Claude";
  if (ident.label === "xAI") return "Grok";
  if (ident.label === "Google") return displayName?.toLowerCase().includes("pro") ? "Gemini Pro" : "Gemini";
  return displayName || ident.label;
}

function moneyValue(value: number | null | undefined, currency: string, digits = 2): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "—";
  return `${value.toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits })} ${currency}`;
}

/** Loss values are ALWAYS black text on a light pill so they stay readable on dark cards. */
export function MoneyPnl({ value, currency, hidden = false }: { value: number | null | undefined; currency: string; hidden?: boolean }) {
  if (hidden) return <span className="font-mono font-bold text-slate-200">••••</span>;
  if (typeof value !== "number" || !Number.isFinite(value)) return <span className="font-mono font-bold text-slate-200">—</span>;
  const abs = Math.abs(value).toFixed(2);
  if (value < 0) return <span className="cb-loss-pill">-{abs} {currency}</span>;
  const sign = value > 0 ? "+" : "";
  return <span className={value > 0 ? "font-mono font-bold text-sky-300" : "font-mono font-bold text-slate-100"}>{sign}{abs} {currency}</span>;
}

function SideBadge({ side }: { side: "BUY" | "SELL" }) {
  return side === "BUY" ? (
    <span className="cb-buy-pill">BUY</span>
  ) : (
    <span className="cb-sell-pill">SELL</span>
  );
}

function ModelChip({ id, label }: { id: string; label: string }) {
  const ident = modelIdentity(id);
  return (
    <span className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#040d1b] px-2.5 py-1 text-xs font-medium text-slate-100">
      {ident.mark ? (
        <img src={`${import.meta.env.BASE_URL}model-providers/${ident.mark}.svg`} alt="" width={14} height={14} className="h-3.5 w-3.5" />
      ) : (
        <span className="text-[10px] font-bold text-sky-300">{ident.badge}</span>
      )}
      {label}
      <span className="h-1.5 w-1.5 rounded-full bg-sky-400" aria-hidden="true" />
    </span>
  );
}

class BrokerActionError extends Error {
  constructor(
    message: string,
    readonly needsConfirmation: boolean,
    readonly previousAccountRef?: string,
    readonly configuredAccountId?: string,
  ) {
    super(message);
  }
}

export function BotFlowWorkspace({ onSignOut, previewState }: { onSignOut: () => void; previewState?: WorkspaceStateDto }) {
  const { user } = useSiteAuth();
  const [state, setState] = useState<WorkspaceStateDto | null>(previewState ?? null);
  const [loading, setLoading] = useState(!previewState);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [stickyStep, setStickyStep] = useState<WorkspaceStep | null>(null);

  // Model selection draft
  const [draftPrimary, setDraftPrimary] = useState<string | null>(null);
  const [draftReviewers, setDraftReviewers] = useState<string[]>([]);
  const [modelsDirty, setModelsDirty] = useState(false);
  const [savingModels, setSavingModels] = useState(false);

  // Broker form
  const [loginInput, setLoginInput] = useState("");
  const [passwordInput, setPasswordInput] = useState("");
  const [serverInput, setServerInput] = useState("");
  const [showBrokerPassword, setShowBrokerPassword] = useState(false);
  const [brokerBusy, setBrokerBusy] = useState(false);
  const [brokerWaiting, setBrokerWaiting] = useState(false);
  const [showAccountNumber, setShowAccountNumber] = useState(false);

  // Symbol verify
  const [symbolInput, setSymbolInput] = useState("");
  const [symbolBusy, setSymbolBusy] = useState(false);
  const [verifyResult, setVerifyResult] = useState<{
    ok: boolean;
    requested: string;
    exact: string | null;
    candidates: string[];
    verified: VerifiedSymbolSummary | null;
    message: string;
    slippageWarning: string;
  } | null>(null);
  const [candidatePick, setCandidatePick] = useState<string | null>(null);
  const [confirmingSymbol, setConfirmingSymbol] = useState(false);
  const [showChangeSymbol, setShowChangeSymbol] = useState(false);

  // Bot start / live
  const [starting, setStarting] = useState(false);
  const [startupRows, setStartupRows] = useState<Record<StartupStepId, ChecklistRowState>>(() => initialChecklistRows());
  const [startupError, setStartupError] = useState<string | null>(null);
  const [botBusy, setBotBusy] = useState(false);
  const [hideProfit, setHideProfit] = useState(false);
  const [liveTab, setLiveTab] = useState<"open" | "history">("open");
  const [acceptBusy, setAcceptBusy] = useState(false);
  const [acceptSteps, setAcceptSteps] = useState<string[]>([]);
  const [reconcileBusy, setReconcileBusy] = useState(false);

  const syncModelDraftFromServer = useCallback((next: WorkspaceStateDto) => {
    setDraftPrimary(next.models.primaryModelId);
    setDraftReviewers(next.models.reviewerModelIds);
    setModelsDirty(false);
  }, []);

  const loadState = useCallback(async (initial = false, adoptStep = false) => {
    if (previewState) {
      setState(previewState);
      setLoadError(null);
      if (initial) syncModelDraftFromServer(previewState);
      setLoading(false);
      return previewState;
    }
    try {
      const res = await memberFetch("/api/cb/workspace/state", { cache: "no-store" });
      const data = (await res.json().catch(() => ({}))) as WorkspaceStateDto & { error?: string };
      if (!res.ok) throw new Error(data.error || "Workspace status could not be loaded.");
      setState(data);
      setLoadError(null);
      if (initial) { syncModelDraftFromServer(data); setStickyStep(data.step); }
      else if (adoptStep) setStickyStep(data.step);
      return data;
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Workspace status unavailable.");
      return null;
    } finally {
      if (initial) setLoading(false);
    }
  }, [previewState, syncModelDraftFromServer]);

  useEffect(() => {
    if (previewState) { syncModelDraftFromServer(previewState); setStickyStep(null); setVerifyResult(null); setNotice(null); setSymbolInput(previewState.verifiedSymbol ?? ""); }
  }, [previewState, syncModelDraftFromServer]);

  useEffect(() => {
    void loadState(true);
    let timer: number | null = null;
    const tick = () => { if (document.visibilityState === "visible") void loadState(false); };
    timer = window.setInterval(tick, 3_500);
    const onFocus = () => void loadState(false);
    window.addEventListener("focus", onFocus);
    return () => {
      if (timer) window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
    };
  }, [loadState]);

  // Step is pinned on initial load and only changes on explicit user navigation or confirmed actions.
  // Background 3.5s polls and tab-focus refreshes update figures without yanking the user to another screen.
  const activeStep: WorkspaceStep = stickyStep ?? state?.step ?? "models";
  const primaryModelMeta = useMemo(
    () => state?.models.allowlist.find((m) => m.id === (modelsDirty ? draftPrimary : state?.models.primaryModelId)) ?? null,
    [state, modelsDirty, draftPrimary],
  );

  const selectedCount = (draftPrimary ? 1 : 0) + draftReviewers.length;

  function toggleModel(modelId: string) {
    setModelsDirty(true);
    setNotice(null);
    if (modelId === "gpt-6-luna-trial" && draftPrimary !== modelId) {
      setDraftPrimary(modelId);
      setDraftReviewers([]);
      return;
    }
    if (draftPrimary === modelId) {
      const [nextPrimary, ...rest] = draftReviewers;
      setDraftPrimary(nextPrimary ?? null);
      setDraftReviewers(rest);
      return;
    }
    if (draftReviewers.includes(modelId)) {
      setDraftReviewers(draftReviewers.filter((id) => id !== modelId));
      return;
    }
    if (!draftPrimary) setDraftPrimary(modelId);
    else if (draftReviewers.length < 4) setDraftReviewers([...draftReviewers, modelId]);
  }

  function makePrimary(modelId: string) {
    setModelsDirty(true);
    if (!draftReviewers.includes(modelId) && draftPrimary !== modelId) return;
    const nextReviewers = [draftPrimary, ...draftReviewers].filter((id): id is string => Boolean(id) && id !== modelId);
    setDraftPrimary(modelId);
    setDraftReviewers(Array.from(new Set(nextReviewers)));
  }

  async function saveModelsAndContinue() {
    if (!draftPrimary) return;
    setSavingModels(true);
    setNotice(null);
    try {
      const res = await memberFetch("/api/cb/workspace/models", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ primaryModelId: draftPrimary, reviewerModelIds: draftReviewers }),
      });
      const data = (await res.json().catch(() => ({}))) as WorkspaceStateDto & { error?: string };
      if (!res.ok) throw new Error(data.error || "Could not save model selection.");
      setState(data);
      syncModelDraftFromServer(data);
      setStickyStep(data.step);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Model selection could not be saved.");
    } finally {
      setSavingModels(false);
    }
  }

  async function brokerAction(payload: Record<string, unknown>) {
    const res = await memberFetch("/api/cb/workspace/broker", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean; error?: string; message?: string; accountId?: string;
      needsConfirmation?: boolean; previousAccountRef?: string; configuredAccountId?: string;
    };
    if (!res.ok || !data.ok) throw new BrokerActionError(
      data.error || "Broker action was not confirmed.",
      data.needsConfirmation === true,
      data.previousAccountRef,
      data.configuredAccountId,
    );
    return data;
  }

  async function syncEnvironmentAccount() {
    if (previewState) {
      setNotice("Layout preview only — no account binding is changed.");
      return;
    }
    setBrokerBusy(true);
    setNotice(null);
    try {
      let data;
      try {
        data = await brokerAction({ action: "syncEnvironmentAccount" });
      } catch (err) {
        if (!(err instanceof BrokerActionError) || !err.needsConfirmation || !err.previousAccountRef || !err.configuredAccountId) throw err;
        if (!window.confirm(`${err.message}\n\nHave you reviewed the old account in MT5 and want to switch anyway?`)) return;
        data = await brokerAction({
          action: "syncEnvironmentAccount",
          confirmOpenPositions: true,
          previousAccountRef: err.previousAccountRef,
          configuredAccountId: err.configuredAccountId,
        });
      }
      setNotice(data.message || "The Tickwire account binding was synchronized.");
      await loadState(false, true);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "The Tickwire account binding could not be synchronized.");
    } finally {
      setBrokerBusy(false);
    }
  }

  async function waitForBrokerConnection(accountId?: string) {
    setBrokerWaiting(true);
    try {
      const deadline = Date.now() + 90_000;
      while (Date.now() < deadline) {
        const latest = await loadState(false);
        if (latest?.brokerConnected && !latest.accountBindingConflict && (!accountId || latest.account?.accountId === accountId)) {
          setStickyStep(latest.step);
          setSymbolInput("");
          setVerifyResult(null);
          return;
        }
        await new Promise((resolve) => setTimeout(resolve, 3_000));
      }
      setNotice("Broker terminal did not confirm a connection within 90 seconds. Check its status in Tickwire and retry.");
    } finally {
      setBrokerWaiting(false);
    }
  }

  async function selectExistingAccount(account: WorkspaceStateDto["accounts"][number]) {
    if (previewState) { setNotice("Layout preview only — no account binding is changed."); return; }
    if (state?.accountBindingConflict && account.accountId === state.accountBindingConflict.configuredAccountId) {
      await syncEnvironmentAccount();
      return;
    }
    setBrokerBusy(true);
    setNotice(null);
    try {
      await brokerAction({ action: account.connectionStatus === "CONNECTED" ? "select" : "connect", accountId: account.accountId });
      await waitForBrokerConnection(account.accountId);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Account selection failed.");
    } finally {
      setBrokerBusy(false);
    }
  }

  async function connectBroker(event: React.FormEvent) {
    if (previewState) { setNotice("Layout preview only — no broker, AI provider or order action is called."); return; }
    event.preventDefault();
    const existing = state?.accounts.find((account) => account.login === loginInput.trim() && account.server === serverInput.trim());
    if (existing) {
      setPasswordInput("");
      await selectExistingAccount(existing);
      return;
    }
    setBrokerBusy(true);
    setBrokerWaiting(false);
    setNotice(null);
    try {
      const data = await brokerAction({ action: "addAndConnect", login: loginInput.trim(), password: passwordInput, server: serverInput.trim() });
      setPasswordInput("");
      await waitForBrokerConnection(data.accountId);
    } catch (err) {
      setBrokerWaiting(false);
      setNotice(err instanceof Error ? err.message : "Broker connection failed.");
    } finally {
      setBrokerBusy(false);
    }
  }

  async function disconnectBroker() {
    if (previewState) { setNotice("Layout preview only — no account is disconnected."); return; }
    const acct = state?.account;
    if (!acct) return;
    const confirmed = window.confirm(
      `Disconnect MT5 account #${acct.login} (${acct.server})?\n\nThe bot will be stopped. Any already-open positions are NOT force-closed and stay open in your MT5 app.`,
    );
    if (!confirmed) return;
    setBrokerBusy(true);
    setNotice(null);
    try {
      const data = await brokerAction({ action: "disconnect", accountId: acct.accountId });
      setNotice(data.message || "Account disconnected.");
      setVerifyResult(null);
      await loadState(false, true);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Disconnect failed.");
    } finally {
      setBrokerBusy(false);
    }
  }

  async function verifySymbol(targetCandidate?: string) {
    if (previewState) { setNotice("Layout preview only — no broker, AI provider or order action is called."); return; }
    const typed = (targetCandidate ? verifyResult?.requested || symbolInput : symbolInput).trim();
    if (!typed) return;
    if (targetCandidate) setSymbolInput(typed);
    setSymbolBusy(true);
    setNotice(null);
    try {
      const res = await memberFetch("/api/cb/workspace/symbol/verify", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ symbol: typed, ...(targetCandidate ? { candidate: targetCandidate } : {}) }),
      });
      const data = (await res.json().catch(() => ({}))) as NonNullable<typeof verifyResult> & { error?: string };
      if (!res.ok && !data.message) throw new Error(data.error || "Symbol check failed.");
      setVerifyResult({
        ok: Boolean(data.ok),
        requested: data.requested || typed,
        exact: data.exact ?? null,
        candidates: Array.isArray(data.candidates) ? data.candidates : [],
        verified: data.verified ?? null,
        message: data.message || data.error || "Symbol verification failed.",
        slippageWarning: data.slippageWarning || "Stop-loss execution can slip worse than requested price. Stop loss is not a guaranteed maximum loss.",
      });
      setCandidatePick(null);
    } catch (err) {
      setVerifyResult(null);
      setNotice(err instanceof Error ? err.message : "Symbol verification failed.");
    } finally {
      setSymbolBusy(false);
    }
  }

  async function confirmSymbol() {
    if (previewState) { setNotice("Layout preview only — no broker, AI provider or order action is called."); return; }
    const brokerSymbol = verifyResult?.verified?.brokerSymbol;
    if (!brokerSymbol) return;
    setConfirmingSymbol(true);
    setNotice(null);
    try {
      const res = await memberFetch("/api/cb/workspace/symbol/confirm", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ brokerSymbol }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error || "Symbol confirmation failed.");
      setVerifyResult(null);
      setShowChangeSymbol(false);
      await loadState(false, true);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Symbol confirmation failed.");
    } finally {
      setConfirmingSymbol(false);
    }
  }

  async function runAcceptanceTest() {
    if (previewState) { setNotice("Layout preview only — no broker, AI provider or order action is called."); return; }
    setAcceptBusy(true);
    setAcceptSteps([]);
    setNotice(null);
    try {
      const res = await memberFetch("/api/cb/workspace/accept-demo", { method: "POST" });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; steps?: string[]; message?: string; error?: string };
      setAcceptSteps(Array.isArray(data.steps) ? data.steps : []);
      setNotice(data.message || data.error || (data.ok ? "Demo safety check passed." : "Demo safety check did not complete."));
      await loadState(false);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Demo safety check failed.");
    } finally {
      setAcceptBusy(false);
    }
  }

  async function reconcileAccount() {
    if (previewState) { setNotice("Layout preview only — no broker, AI provider or order action is called."); return; }
    setReconcileBusy(true);
    setNotice(null);
    try {
      const res = await memberFetch("/api/cb/owner/tickwire-engine/reconcile", { method: "POST" });
      const data = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
      setNotice(res.ok ? "Broker account reconciled with MT5 positions." : data.error || data.message || "Reconciliation could not be confirmed.");
      await loadState(false);
    } catch {
      setNotice("Reconciliation request failed. Check connection and retry.");
    } finally {
      setReconcileBusy(false);
    }
  }

  async function startBotWithRealSteps() {
    if (previewState) { setNotice("Layout preview only — no broker, AI provider or order action is called."); return; }
    setStarting(true);
    setStartupError(null);
    setStartupRows(initialChecklistRows());
    setNotice(null);
    try {
      const res = await memberFetch("/api/cb/workspace/start", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
      });
      const contentType = res.headers.get("content-type") || "";
      if (!contentType.includes("ndjson") || !res.body) {
        const data = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
        throw new Error(data.error || data.message || "Bot start was rejected by the server.");
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      const order: StartupStepId[] = ["broker_connect", "account_sync", "market_data", "ai_models", "engine_online"];
      let doneStarted = false;
      let doneMessage = "";
      const parser = createNdjsonParser<StartupStreamEvent>((event) => {
        if (event.type === "step") {
          const nextIdx = order.findIndex((id) => id === event.step) + 1;
          const nextPending = order[nextIdx] ?? null;
          setStartupRows((prev) => ({
            ...prev,
            [event.step]: { status: event.status, detail: event.detail },
            ...(event.status !== "failed" && nextPending && prev[nextPending].status === "pending"
              ? { [nextPending]: { status: "active" as const } }
              : {}),
          }));
        } else if (event.type === "done") {
          doneStarted = event.started;
          doneMessage = event.message;
        }
      });

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        parser.push(decoder.decode(value, { stream: true }));
      }
      parser.push(decoder.decode());
      parser.end();
      if (doneStarted) {
        await loadState(false, true);
        setStarting(false);
      } else {
        setStartupRows((prev) => Object.fromEntries(Object.entries(prev).map(([k, v]) => [k, v.status === "active" ? { status: "pending" } : v])) as Record<StartupStepId, ChecklistRowState>);
        setStartupError(doneMessage || "Startup stopped before the bot was confirmed online.");
      }
    } catch (err) {
      setStartupError(err instanceof Error ? err.message : "Could not start the bot.");
    }
  }

  async function stopBot() {
    if (previewState) { setNotice("Layout preview only — no broker, AI provider or order action is called."); return; }
    setBotBusy(true);
    setNotice(null);
    try {
      const res = await memberFetch("/api/cb/workspace/stop", { method: "POST" });
      const data = (await res.json().catch(() => ({}))) as { error?: string; session?: { running?: boolean } };
      if (!res.ok) throw new Error(data.error || "Stop request was not confirmed.");
      if (data.session?.running === false) {
        setNotice("Bot stopped. New entries are disabled; open positions remain open at your broker.");
      }
      await loadState(false);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Could not stop the bot.");
    } finally {
      setBotBusy(false);
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-[#040a14] text-white">
        <WorkspaceHeader canAdmin={false} onSignOut={onSignOut} />
        <div className="mx-auto flex max-w-2xl flex-col items-center px-4 py-24 text-center">
          <Loader2 className="h-8 w-8 animate-spin text-sky-400" />
          <p className="mt-4 text-sm text-slate-300">Loading your real workspace state…</p>
        </div>
      </div>
    );
  }

  const running = Boolean(state?.bot.running);
  const brokerConnected = Boolean(state?.brokerConnected);
  const canAdmin = state?.access.role === "owner" || state?.access.role === "admin";

  return (
    <div className="min-h-screen bg-[#040a14] text-white antialiased">
      <div className="pointer-events-none fixed inset-0" aria-hidden="true" style={{ background: "radial-gradient(60% 40% at 50% 0%, rgba(14,165,233,0.16), transparent 100%)" }} />
      <WorkspaceHeader canAdmin={Boolean(canAdmin)} onSignOut={onSignOut} />
      {previewState && <div className="relative bg-sky-500/15 border-b border-sky-400/25 px-4 py-2 text-center text-xs font-semibold text-sky-200">LAYOUT PREVIEW — sample figures only, not live broker or AI data</div>}

      <main className="relative mx-auto max-w-2xl px-4 pb-20 pt-6 sm:pt-8">
        <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-sky-400">Your trading workspace</p>
        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-3xl font-semibold tracking-tight text-white">Welcome back.</h1>
          <button
            type="button"
            onClick={() => void loadState(false)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-xs font-medium text-slate-300 hover:border-sky-400/40 hover:text-white"
          >
            <RefreshCw size={13} /> Refresh
          </button>
        </div>
        <div className="mt-3 inline-flex items-center gap-2 rounded-full border border-sky-400/25 bg-sky-500/10 px-3 py-1.5 text-xs font-medium text-sky-200">
          <ShieldCheck size={14} className="text-sky-300" />
          {running ? "Demo session active — reporting broker data" : "Demo accounts only · Your funds stay with your broker"}
        </div>

        {/* Summary cards: models selected, platform (MT5), real access status */}
        <section className="mt-5 grid grid-cols-3 gap-2.5 sm:gap-3" aria-label="Workspace summary">
          <div className="rounded-2xl border border-white/10 bg-[#0a1424] p-3 sm:p-4">
            <div className="flex items-center justify-between gap-1 text-[9px] font-bold uppercase tracking-wider text-slate-400 sm:text-[10px]">
              <span>AI Models</span>
              <Bot size={14} className="shrink-0 text-sky-400" />
            </div>
            <p className="mt-2 text-xl font-bold text-white sm:text-2xl">{(state?.models.primaryModelId ? 1 : 0) + (state?.models.reviewerModelIds.length ?? 0)}</p>
            <p className="mt-0.5 text-[10px] text-slate-400 sm:text-xs">Selected</p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-[#0a1424] p-3 sm:p-4">
            <div className="flex items-center justify-between gap-1 text-[9px] font-bold uppercase tracking-wider text-slate-400 sm:text-[10px]">
              <span>Platform</span>
              <Zap size={14} className="shrink-0 text-sky-400" />
            </div>
            <p className="mt-2 text-xl font-bold text-white sm:text-2xl">MT5</p>
            <p className="mt-0.5 text-[10px] text-slate-400 sm:text-xs">Demo platform</p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-[#0a1424] p-3 sm:p-4">
            <div className="flex items-center justify-between gap-1 text-[9px] font-bold uppercase tracking-wider text-slate-400 sm:text-[10px]">
              <span>Access</span>
              <ShieldCheck size={14} className="shrink-0 text-sky-400" />
            </div>
            <p className="mt-2 truncate text-lg font-bold capitalize text-white sm:text-2xl">
              {running ? "Live" : state?.access.tier || "—"}
            </p>
            <p className="mt-0.5 text-[10px] text-slate-400 sm:text-xs">{running ? "Bot running" : "Real account tier"}</p>
          </div>
        </section>

        {loadError && (
          <div role="alert" className="mt-4 rounded-xl border border-red-400/30 bg-red-500/10 p-3 text-xs text-red-100">
            {loadError}
            <button type="button" className="ml-3 underline" onClick={() => void loadState(false)}>Retry</button>
          </div>
        )}
        {(notice || state?.notice) && (
          <p role="status" className="mt-4 rounded-xl border border-sky-400/20 bg-sky-500/[0.07] p-3 text-xs leading-5 text-sky-100">
            {notice || state?.notice}
          </p>
        )}

        {/* Step bar */}
        {!running && !starting && (
          <nav aria-label="Setup steps" className="mt-6 flex items-center gap-1.5 overflow-x-auto rounded-2xl border border-white/10 bg-[#070f1d] p-1.5 text-xs">
            {(
              [
                ["models", "1 Models"],
                ["connect", "2 Broker"],
                ["symbol", "3 Symbol"],
                ["ready", "4 Start"],
              ] as Array<[WorkspaceStep, string]>
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => { setStickyStep(id); if (id !== "symbol") setShowChangeSymbol(false); }}
                className={`flex-1 whitespace-nowrap rounded-xl px-2.5 py-2 font-semibold transition ${
                  activeStep === id ? "bg-sky-500/20 text-sky-200" : "text-slate-400 hover:text-white"
                }`}
              >
                {label}
              </button>
            ))}
          </nav>
        )}

        {/* STEP 1: MODEL SELECTION */}
        {activeStep === "models" && !running && !starting && (
          <section className="mt-4 rounded-3xl border border-sky-400/20 bg-[#081324]/95 p-5 shadow-[0_24px_70px_-30px_rgba(14,165,233,0.4)]" aria-label="Choose your AI models">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xl font-semibold text-white">Choose your AI models</h2>
              <span className="rounded-full border border-sky-400/30 bg-sky-500/15 px-3 py-1 text-xs font-bold text-sky-200">
                {selectedCount} selected
              </span>
            </div>
            <p className="mt-2 text-xs leading-5 text-slate-300">
              Pick a primary model for candidate analysis and optional reviewers. Reviewers run only when a setup is uncertain or disagreement is checked — never on every market tick.
            </p>
            <p className="mt-2 text-[11px] leading-5 text-slate-400">
              Role descriptions describe intended use only; they are not proven trading abilities or profit guarantees. Model availability is shown from real server checks only.
            </p>
            <p className="mt-1 text-[11px] leading-5 text-slate-400">
              Selecting GPT 6 Luna switches to that RouterLab model alone. Stop the bot before changing to it.
            </p>
            {draftPrimary === "gpt-6-luna-trial" && (
              <p className="mt-1 text-[11px] leading-5 text-amber-200">
                Usage caps here depend on costs reported by RouterLab and may be incomplete. Set a spending limit in RouterLab too.
              </p>
            )}

            <div className="mt-4 space-y-3" role="group" aria-label="Selectable AI models">
              {(state?.models.allowlist ?? []).map((model) => {
                const isPrimary = draftPrimary === model.id;
                const isReviewer = draftReviewers.includes(model.id);
                const isSelected = isPrimary || isReviewer;
                const roleKey: AiModelRole = isPrimary ? "primary_analyst" : model.suggestedRole as AiModelRole;
                const mState = state?.models.modelStates?.[model.id];
                const rawState = mState?.state ?? (isSelected ? (state?.models.keyConfigured ? "key_configured" : "selected") : "not_selected");
                const effectiveState = rawState === "selected" && !isSelected ? "not_selected" : rawState;
                const statusBadge = MODEL_STATUS_LABELS[effectiveState] ?? MODEL_STATUS_LABELS.not_selected;
                return (
                  <div
                    key={model.id}
                    className={`w-full rounded-2xl border p-4 text-left transition ${
                      isSelected ? "border-sky-400/60 bg-sky-500/[0.09]" : "border-white/10 bg-[#050d1a] hover:border-sky-400/30"
                    }`}
                  >
                    <div className="flex items-start gap-3.5">
                      <button
                        type="button"
                        onClick={() => toggleModel(model.id)}
                        aria-pressed={isSelected}
                        aria-label={`${isSelected ? "Remove" : "Select"} ${model.displayName}`}
                        className="flex min-w-0 flex-1 items-start gap-3.5 text-left"
                      >
                        <span className="mt-0.5 shrink-0"><ModelProviderMark model={model.id} /></span>
                        <span className="min-w-0 flex-1">
                          <span className="flex flex-wrap items-center gap-2">
                            <strong className="text-sm font-semibold text-white">{model.displayName}</strong>
                            {isPrimary && <span className="rounded-md bg-sky-400 px-2 py-0.5 text-[10px] font-bold text-[#031020]">Primary</span>}
                            {isReviewer && <span className="rounded-md border border-sky-400/35 px-2 py-0.5 text-[10px] font-semibold text-sky-200">Reviewer</span>}
                          </span>
                          <span className="mt-0.5 block font-mono text-[10px] text-slate-500">{model.id}</span>
                          <span className="mt-1.5 block text-xs leading-5 text-slate-300">
                            <strong className="font-medium text-sky-200">{AI_ROLE_LABELS[roleKey]}:</strong> {model.roleGuidance}
                          </span>
                          <span className={`mt-2 inline-flex rounded-full border px-2 py-0.5 text-[10px] font-medium ${statusBadge.cls}`}>{statusBadge.label}</span>
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleModel(model.id)}
                        aria-pressed={isSelected}
                        aria-label={`Toggle ${model.displayName}`}
                        className={`grid h-7 w-7 shrink-0 place-items-center rounded-full border transition ${
                          isSelected ? "border-sky-300 bg-sky-400 text-[#031020]" : "border-white/25 bg-transparent"
                        }`}
                      >
                        {isSelected && <Check size={15} strokeWidth={3} />}
                      </button>
                    </div>
                    {isReviewer && (
                      <div className="mt-3 flex justify-end">
                        <button
                          type="button"
                          onClick={() => makePrimary(model.id)}
                          className="text-[11px] font-semibold text-sky-300 hover:text-sky-200"
                        >
                          Make primary model →
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Real usage pricing summary — never lifetime prices or fake checkout */}
            <div className="mt-5 space-y-2 rounded-2xl border border-white/10 bg-[#040b17] p-4 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-300">Primary analysis</span>
                <span className="font-semibold text-white">{draftPrimary ? shortModelName(draftPrimary, primaryModelMeta?.displayName) : "None selected"}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-300">Optional reviewers</span>
                <span className="font-semibold text-white">{draftReviewers.length ? draftReviewers.map((id) => shortModelName(id)).join(", ") : "None (lowest API cost)"}</span>
              </div>
              <div className="flex items-center justify-between gap-2 border-t border-white/10 pt-2.5">
                <span className="text-slate-300">API token pricing (primary)</span>
                <span className="font-semibold text-sky-200">
                  {draftPrimary && state?.models.pricing[draftPrimary]
                    ? `$${state.models.pricing[draftPrimary]!.input} in / $${state.models.pricing[draftPrimary]!.output} out per 1M tokens`
                    : "pricing unavailable"}
                </span>
              </div>
              {(!draftPrimary || !state?.models.pricing[draftPrimary]) && (
                <p className="text-[11px] text-slate-400">
                  Live token pricing was not retrieved. Check official rates at{" "}
                  <a href={primaryModelMeta?.pricingUrl || "https://openrouter.ai/models"} target="_blank" rel="noopener noreferrer" className="text-sky-300 underline">
                    Provider pricing ↗
                  </a>. Never estimated here.
                </p>
              )}
              <p className="text-[11px] leading-5 text-slate-400">{state?.models.billingNotice}</p>
              <p className="text-[11px] leading-5 text-slate-400">
                OpenRouter pay-as-you-go is metered per token and is not unlimited — provider rate limits, outages and credit balance still apply.
              </p>
            </div>

            <button
              type="button"
              disabled={selectedCount === 0 || savingModels}
              onClick={() => void saveModelsAndContinue()}
              className="mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-sky-400 via-sky-500 to-blue-600 text-sm font-bold text-[#031020] shadow-[0_10px_30px_-8px_rgba(56,189,248,0.65)] transition hover:brightness-110 disabled:opacity-40"
            >
              {savingModels ? "Saving models…" : "Continue to broker connection"}
              {!savingModels && <ArrowRight size={16} />}
            </button>
          </section>
        )}

        {/* STEP 2: BROKER CONNECT */}
        {activeStep === "connect" && !running && !starting && state?.canControlBroker && (
          <section className="mt-4 space-y-4" aria-label="Connect MT5 broker">
            <div className="rounded-3xl border border-sky-400/20 bg-[#081324]/95 p-5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Zap size={18} className="text-sky-400" />
                  <h2 className="font-semibold text-white">Coyn Booster AI Bot</h2>
                </div>
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300">
                  <span className={`h-2 w-2 rounded-full ${brokerWaiting ? "animate-pulse bg-sky-400" : "bg-zinc-500"}`} />
                  {brokerWaiting ? "Connecting" : "Idle"}
                </span>
              </div>
              <ModelChipsRow state={state} />

              {state.accountBindingConflict && (
                <div className="mt-4 rounded-2xl border border-amber-400/30 bg-amber-500/10 p-3.5" role="alert">
                  <p className="text-xs font-bold text-amber-200">Tickwire account binding mismatch</p>
                  <p className="mt-1 text-[11px] leading-4 text-amber-100/80">
                    The server is configured for a different Tickwire account than the saved workspace selection. Starting is blocked until the binding is synchronized safely.
                  </p>
                  {state.canManageAccounts && (
                    <button
                      type="button"
                      disabled={brokerBusy}
                      onClick={() => void syncEnvironmentAccount()}
                      className="mt-3 min-h-10 rounded-xl border border-amber-300/40 bg-amber-400/15 px-3 text-xs font-bold text-amber-100 hover:bg-amber-400/20 disabled:opacity-50"
                    >
                      {brokerBusy ? "Synchronizing…" : "Synchronize configured account"}
                    </button>
                  )}
                </div>
              )}

              {!brokerConnected ? (
                <form onSubmit={(e) => void connectBroker(e)} className="mt-5 space-y-3.5">
                  <label className="block text-xs font-medium text-slate-300">
                    MT5 account number
                    <input
                      className="mt-1.5 h-12 w-full rounded-xl border border-white/15 bg-[#030a14] px-3.5 text-sm text-white outline-none focus:border-sky-400"
                      inputMode="numeric"
                      autoComplete="off"
                      required
                      placeholder="Account login number"
                      value={loginInput}
                      onChange={(e) => setLoginInput(e.target.value.replace(/[^0-9]/g, "").slice(0, 20))}
                    />
                  </label>
                  <label className="block text-xs font-medium text-slate-300">
                    MT5 password
                    <span className="relative mt-1.5 block">
                      <input
                        className="h-12 w-full rounded-xl border border-white/15 bg-[#030a14] pl-3.5 pr-12 text-sm text-white outline-none focus:border-sky-400"
                        type={showBrokerPassword ? "text" : "password"}
                        autoComplete="new-password"
                        required
                        placeholder="MT5 password"
                        value={passwordInput}
                        onChange={(e) => setPasswordInput(e.target.value)}
                      />
                      <button
                        type="button"
                        aria-label={showBrokerPassword ? "Hide password" : "Show password"}
                        onClick={() => setShowBrokerPassword((v) => !v)}
                        className="absolute right-2.5 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center text-slate-400 hover:text-sky-300"
                      >
                        {showBrokerPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                      </button>
                    </span>
                  </label>
                  <label className="block text-xs font-medium text-slate-300">
                    Broker server (exact name)
                    <input
                      className="mt-1.5 h-12 w-full rounded-xl border border-white/15 bg-[#030a14] px-3.5 text-sm text-white outline-none focus:border-sky-400"
                      required
                      autoComplete="off"
                      placeholder="Exact server (e.g. Weltrade-Demo)"
                      value={serverInput}
                      onChange={(e) => setServerInput(e.target.value)}
                    />
                  </label>

                  <p className="text-[11px] leading-4 text-slate-400">Your broker password goes straight to the MT5 terminal provider and is never stored by Coyn Booster.</p>

                  <button
                    type="submit"
                    disabled={brokerBusy || !state.canManageAccounts}
                    className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-sky-400 via-sky-500 to-blue-600 text-sm font-bold text-[#031020] transition hover:brightness-110 disabled:opacity-50"
                  >
                    {brokerBusy || brokerWaiting ? <Loader2 size={16} className="animate-spin" /> : <Power size={16} />}
                    {brokerWaiting ? "Connecting to MT5 demo…" : brokerBusy ? "Adding demo account…" : "Connect MT5 demo account"}
                  </button>
                  {!state.canManageAccounts && <p className="text-xs text-amber-200">Only the top owner can add or connect trading accounts.</p>}

                  {(state.accounts.length > 0 || (brokerConnected && state.account)) && state.accounts.length > 0 && (
                    <div className="pt-2">
                      <p className="text-xs font-semibold text-slate-300">Already added on Tickwire (tap to connect without retyping password)</p>
                      <div className="mt-2 space-y-2">
                        {state.accounts.map((a) => (
                          <div key={a.accountId} className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#040b17] p-3 text-xs">
                            <div className="flex min-w-0 items-center gap-2.5">
                              <BrokerLogo broker={a.broker || a.name} server={a.server} size="sm" />
                              <div className="min-w-0">
                                <p className="truncate font-semibold text-white">••••{a.login.slice(-4)} · {a.server}</p>
                                <p className="text-[11px] text-slate-400">{a.kind === "demo" ? "DEMO" : a.kind === "live" ? "REAL (blocked)" : "Unverified"} · {a.connectionStatus}</p>
                              </div>
                            </div>
                            {a.kind !== "live" && (
                              <button
                                type="button"
                                disabled={brokerBusy}
                                onClick={() => void selectExistingAccount(a)}
                                className="shrink-0 rounded-lg border border-sky-400/30 bg-sky-500/10 px-3 py-1.5 font-semibold text-sky-200 hover:bg-sky-500/20"
                              >
                                Select
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </form>
              ) : (
                <div className="mt-5 space-y-4">
                  <BrokerAccountCard state={state} showAccountNumber={showAccountNumber} onToggleNumber={() => setShowAccountNumber((v) => !v)} onDisconnect={() => void disconnectBroker()} disconnectBusy={brokerBusy} />
                  <button
                    type="button"
                    onClick={() => { void loadState(false, true); }}
                    className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-sky-400 text-sm font-bold text-[#031020]"
                  >
                    Continue to symbol verification <ArrowRight size={16} />
                  </button>
                </div>
              )}
            </div>
          </section>
        )}

        {/* Non-owner state on connect step */}
        {activeStep === "connect" && !running && !starting && state && !state.canControlBroker && (
          <section className="mt-4 rounded-3xl border border-sky-400/20 bg-[#081324] p-5">
            <h2 className="text-lg font-semibold text-white">AI models saved</h2>
            <p className="mt-2 text-xs leading-5 text-slate-300">{state.notice || "Your model selection is saved."}</p>
            <ModelChipsRow state={state} />
            <Link to="/" className="mt-4 inline-flex rounded-xl border border-white/15 px-4 py-2 text-xs font-semibold text-sky-200">Back to homepage</Link>
          </section>
        )}

        {/* STEP 3: SYMBOL VERIFY (also shown as change-symbol editor) */}
        {(activeStep === "symbol" || (activeStep === "ready" && showChangeSymbol)) && !running && !starting && brokerConnected && state && state.account && (
          <div className="mt-4 space-y-4">
            <BrokerAccountCard state={state} showAccountNumber={showAccountNumber} onToggleNumber={() => setShowAccountNumber((v) => !v)} onDisconnect={() => void disconnectBroker()} disconnectBusy={brokerBusy} />
            <section className="rounded-3xl border border-sky-400/20 bg-[#081324]/95 p-5" aria-label="Verify trading symbol">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-lg font-semibold text-white">Verify trading symbol</h2>
                {state.verifiedSymbol && (
                  <button type="button" onClick={() => { setShowChangeSymbol(false); setVerifyResult(null); }} className="text-xs font-medium text-sky-300 hover:text-sky-200">
                    Cancel
                  </button>
                )}
              </div>
              <p className="mt-1.5 text-xs leading-5 text-slate-300">
                Works with any symbol your broker offers once verified. Type the symbol name, tap Verify, confirm the detected broker symbol, then connect.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                {["XAUUSD", "BTCUSD", "FX Vol 20", "FlipX 1", "FlipX 2"].map((hint) => (
                  <button
                    key={hint}
                    type="button"
                    onClick={() => { setSymbolInput(hint); setVerifyResult(null); setCandidatePick(null); }}
                    className="rounded-lg border border-sky-400/25 bg-sky-500/[0.06] px-2.5 py-1 text-[11px] font-medium text-sky-200 hover:bg-sky-500/15"
                  >
                    {hint}
                  </button>
                ))}
              </div>
              <form
                onSubmit={(e) => { e.preventDefault(); void verifySymbol(); }}
                className="mt-3 flex flex-col gap-2 sm:flex-row"
              >
                <input
                  className="h-12 min-w-0 flex-1 rounded-xl border border-white/15 bg-[#030a14] px-3.5 text-sm font-semibold text-white outline-none focus:border-sky-400"
                  placeholder="Type symbol (e.g. XAUUSD, BTCUSD, FX Vol 20)"
                  value={symbolInput}
                  onChange={(e) => { setSymbolInput(e.target.value); setVerifyResult(null); setCandidatePick(null); }}
                  autoComplete="off"
                />
                <button
                  type="submit"
                  disabled={symbolBusy || symbolInput.trim().length < 1}
                  className="flex h-12 shrink-0 items-center justify-center gap-2 rounded-xl bg-sky-400 px-5 text-sm font-bold text-[#031020] transition hover:bg-sky-300 disabled:opacity-40"
                >
                  {symbolBusy ? <Loader2 size={16} className="animate-spin" /> : <Search size={16} />}
                  Verify
                </button>
              </form>

              {verifyResult && (
                <div className="mt-4 rounded-2xl border border-white/10 bg-[#050d1a] p-4" role="status">
                  {verifyResult.verified ? (
                    <div className="space-y-3">
                      <div className="flex items-start gap-2.5">
                        <CheckCircle2 size={20} className="mt-0.5 shrink-0 text-sky-300" />
                        <div>
                          <p className="text-xs text-slate-300">Detected broker symbol</p>
                          <p className="text-lg font-bold text-sky-300">{verifyResult.verified.brokerSymbol}</p>
                          {verifyResult.requested !== verifyResult.verified.brokerSymbol && (
                            <p className="mt-1 text-xs text-amber-200">
                              You typed “{verifyResult.requested}”. Confirm that “{verifyResult.verified.brokerSymbol}” is the exact instrument you want.
                            </p>
                          )}
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                        <SpecTile label="Min lot" value={String(verifyResult.verified.minVolume)} />
                        <SpecTile label="Lot step" value={String(verifyResult.verified.volumeStep)} />
                        <SpecTile label="Spread" value={`${verifyResult.verified.spreadPoints} pts`} />
                        <SpecTile label="Contract" value={String(verifyResult.verified.contractSize)} />
                      </div>
                      <p className="text-xs text-slate-300">
                        Bid {verifyResult.verified.bid} · Ask {verifyResult.verified.ask}
                      </p>
                      <p className="rounded-xl border border-amber-400/25 bg-amber-500/10 p-2.5 text-[11px] leading-5 text-amber-100">
                        {verifyResult.slippageWarning}
                      </p>
                      <button
                        type="button"
                        disabled={confirmingSymbol}
                        onClick={() => void confirmSymbol()}
                        className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-sky-400 to-blue-600 text-sm font-bold text-[#031020] disabled:opacity-50"
                      >
                        {confirmingSymbol ? <Loader2 size={16} className="animate-spin" /> : <PlugZap size={16} />}
                        {confirmingSymbol ? "Confirming on broker…" : `Confirm ${verifyResult.verified.brokerSymbol} & connect`}
                      </button>
                    </div>
                  ) : verifyResult.candidates.length > 0 ? (
                    <div className="space-y-3">
                      <p className="text-xs leading-5 text-amber-100">{verifyResult.message}</p>
                      <div className="space-y-2" role="radiogroup" aria-label="Candidate broker symbols">
                        {verifyResult.candidates.map((cand) => (
                          <button
                            key={cand}
                            type="button"
                            role="radio"
                            aria-checked={candidatePick === cand}
                            onClick={() => setCandidatePick(cand)}
                            className={`flex w-full items-center justify-between rounded-xl border px-3.5 py-3 text-left text-sm font-semibold transition ${
                              candidatePick === cand ? "border-sky-400 bg-sky-500/15 text-sky-100" : "border-white/10 bg-black/30 text-white"
                            }`}
                          >
                            {cand}
                            <span className={`h-4 w-4 rounded-full border ${candidatePick === cand ? "border-sky-300 bg-sky-400" : "border-white/30"}`} />
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        disabled={!candidatePick || symbolBusy}
                        onClick={() => candidatePick && void verifySymbol(candidatePick)}
                        className="min-h-11 w-full rounded-xl bg-sky-400 text-sm font-bold text-[#031020] disabled:opacity-40"
                      >
                        {symbolBusy ? "Verifying…" : "Verify selected symbol"}
                      </button>
                    </div>
                  ) : (
                    <p className="text-xs leading-5 text-red-200">{verifyResult.message}</p>
                  )}
                </div>
              )}
            </section>
          </div>
        )}

        {/* STEP 4: READY TO START */}
        {activeStep === "ready" && !running && !starting && !showChangeSymbol && brokerConnected && state && (
          <div className="mt-4 space-y-4">
            <section className="rounded-3xl border border-sky-400/25 bg-[#081324]/95 p-5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Zap size={18} className="text-sky-400" />
                  <h2 className="font-semibold text-white">Coyn Booster AI Bot</h2>
                </div>
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300"><span className="h-2 w-2 rounded-full bg-zinc-500" />Idle</span>
              </div>
              <ModelChipsRow state={state} />

              <div className="mt-4 rounded-2xl border border-sky-400/25 bg-sky-500/[0.07] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-[11px] uppercase tracking-wider text-slate-400">Verified symbol</p>
                    <p className="text-xl font-bold text-sky-200">{state.verifiedSymbol}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowChangeSymbol(true)}
                    className="rounded-lg border border-white/15 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-sky-400/40"
                  >
                    Change symbol
                  </button>
                </div>
                <p className="mt-2 text-xs leading-5 text-slate-300">
                  Lot size is automatically calculated from balance, equity, and stop-loss risk within broker volume limits. Only this verified symbol is traded in this session.
                </p>
              </div>

              {state.accountBindingConflict && (
                <div className="mt-4 rounded-2xl border border-amber-400/30 bg-amber-500/10 p-4" role="alert">
                  <p className="text-xs font-bold text-amber-200">Tickwire account binding mismatch</p>
                  <p className="mt-1 text-[11px] leading-4 text-amber-100/80">
                    Starting is blocked until the saved workspace account matches the server-configured replacement account.
                  </p>
                  {state.canManageAccounts && (
                    <button
                      type="button"
                      disabled={brokerBusy}
                      onClick={() => void syncEnvironmentAccount()}
                      className="mt-3 min-h-11 rounded-xl border border-amber-300/40 bg-amber-400/15 px-4 text-xs font-bold text-amber-100 hover:bg-amber-400/20 disabled:opacity-50"
                    >
                      {brokerBusy ? "Synchronizing…" : "Synchronize configured account"}
                    </button>
                  )}
                </div>
              )}

              {/* Readiness & real 1-trade demo safety check — backend safety checks only */}
              {(!state.bot.brokerDemoAccepted || state.bot.safetyReviewCount > 0) && (
                <div className="mt-4 rounded-2xl border border-amber-400/25 bg-amber-500/[0.06] p-4 text-xs text-amber-50">
                  <p className="font-semibold text-amber-200">Pre-start requirements</p>
                  {state.bot.readinessBlockers.length > 0 && (
                    <ul className="mt-2 list-disc space-y-1 pl-4 text-amber-100/90">
                      {state.bot.readinessBlockers.map((b) => <li key={b}>{b}</li>)}
                    </ul>
                  )}
                  <p className="mt-2 text-[11px] text-slate-300">
                    A 1-trade demo safety check opens and closes one minimum-lot trade with a stop loss on your verified symbol to prove broker execution before live sessions.
                  </p>
                  <button
                    type="button"
                    disabled={acceptBusy}
                    onClick={() => void runAcceptanceTest()}
                    className="mt-3 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-sky-400/40 bg-sky-500/15 px-3 text-xs font-bold text-sky-100 hover:bg-sky-500/25 disabled:opacity-50"
                  >
                    {acceptBusy ? <Loader2 size={14} className="animate-spin" /> : <ShieldCheck size={14} />}
                    {acceptBusy ? "Running 1-trade demo check (open → SL modify → close)…" : "Run 1-trade demo safety check"}
                  </button>
                  {acceptSteps.length > 0 && (
                    <ul className="mt-3 space-y-1 rounded-lg bg-black/30 p-2.5 text-[11px] text-slate-200">
                      {acceptSteps.map((s, i) => <li key={i}>✓ {s}</li>)}
                    </ul>
                  )}
                </div>
              )}

              {state.bot.safetyReviewCount > 0 && (
                <div className="mt-4 rounded-2xl border border-white/15 bg-black/30 p-4 text-xs">
                  <p className="font-semibold text-white">Previous execution requires reconciliation ({state.bot.safetyReviewCount})</p>
                  <p className="mt-1 text-slate-400">We reconcile broker positions and orders before allowing new entries — never resend an uncertain order.</p>
                  <button type="button" disabled={reconcileBusy} onClick={() => void reconcileAccount()} className="mt-3 rounded-xl bg-white/10 px-4 py-2 text-xs font-semibold text-white hover:bg-white/15">
                    {reconcileBusy ? "Reconciling…" : "Reconcile with broker"}
                  </button>
                </div>
              )}

              <button
                type="button"
                disabled={botBusy || Boolean(state.accountBindingConflict)}
                onClick={() => void startBotWithRealSteps()}
                className="mt-5 flex min-h-13 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-sky-400 via-sky-500 to-blue-600 py-3.5 text-base font-bold text-[#031020] shadow-[0_12px_32px_-10px_rgba(56,189,248,0.7)] transition hover:brightness-110 disabled:opacity-50"
              >
                <Power size={18} /> Start Bot
              </button>
            </section>

            <BrokerAccountCard state={state} showAccountNumber={showAccountNumber} onToggleNumber={() => setShowAccountNumber((v) => !v)} onDisconnect={() => void disconnectBroker()} disconnectBusy={brokerBusy} />
          </div>
        )}

        {/* STARTING CHECKLIST — real streamed steps only */}
        {starting && (
          <section className="mt-4 space-y-4" aria-label="Starting bot">
            <div className="rounded-3xl border border-sky-400/25 bg-[#081324] p-5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Zap size={18} className="text-sky-400" />
                  <span className="font-semibold text-white">Coyn Booster AI Bot</span>
                </div>
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-200"><span className="h-2 w-2 animate-pulse rounded-full bg-sky-400" />Starting</span>
              </div>
              {state && <ModelChipsRow state={state} />}

              <div className="mt-5 rounded-2xl border border-sky-400/20 bg-[#050e1c] p-4">
                <div className="flex items-center gap-2.5">
                  <span className="grid h-8 w-8 place-items-center rounded-lg bg-sky-500/15 text-sky-300"><Bot size={18} /></span>
                  <h2 className="text-base font-bold text-white">Starting bot</h2>
                </div>
                <ul className="mt-4 space-y-3">
                  {(Object.keys(STARTUP_STEP_LABELS) as StartupStepId[]).map((id) => {
                    const row = startupRows[id];
                    return (
                      <li key={id} className="flex items-start gap-2.5 text-sm">
                        <span className="mt-0.5 shrink-0">
                          {row.status === "passed" ? <Check size={16} strokeWidth={3} className="text-sky-300" />
                            : row.status === "warning" ? <AlertTriangle size={16} className="text-amber-300" />
                            : row.status === "failed" ? <XCircle size={16} className="text-red-300" />
                            : row.status === "active" ? <Loader2 size={16} className="animate-spin text-sky-300" />
                            : <span className="block h-4 w-4 rounded-full border border-white/20" />}
                        </span>
                        <div className="min-w-0">
                          <p className={row.status === "pending" ? "text-slate-400" : row.status === "warning" ? "font-medium text-amber-200" : row.status === "failed" ? "font-medium text-red-200" : "font-medium text-sky-100"}>
                            {STARTUP_STEP_LABELS[id]}
                          </p>
                          {row.detail && <p className="mt-0.5 break-words text-[11px] leading-4 text-slate-400">{row.detail}</p>}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>

              {startupError && (
                <div role="alert" className="mt-4 rounded-2xl border border-red-400/30 bg-red-500/10 p-4">
                  <p className="text-sm font-semibold text-red-100">Bot was not started</p>
                  <p className="mt-1 break-words text-xs leading-5 text-red-200">{startupError}</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button type="button" onClick={() => void startBotWithRealSteps()} className="rounded-xl bg-sky-400 px-4 py-2 text-xs font-bold text-[#031020]">Try again</button>
                    <button type="button" onClick={() => { setStarting(false); void loadState(false); }} className="rounded-xl border border-white/15 px-4 py-2 text-xs font-semibold text-white">Back to setup</button>
                  </div>
                </div>
              )}
            </div>
          </section>
        )}

        {/* LIVE DASHBOARD */}
        {running && !starting && state && (
          <section className="mt-4 space-y-4" aria-label="Live bot dashboard">
            <div className="rounded-3xl border border-sky-400/35 bg-[#081324]/95 p-5 shadow-[0_24px_70px_-30px_rgba(14,165,233,0.45)]">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Zap size={18} className="text-sky-400" />
                  <h2 className="font-semibold text-white">Coyn Booster AI Bot</h2>
                </div>
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-sky-300" role="status"><span className="h-2 w-2 animate-pulse rounded-full bg-sky-400" />Live</span>
              </div>
              <ModelChipsRow state={state} />

              {/* Profit (hideable) / Open trades / Win rate (real only) */}
              <div className="mt-4 grid grid-cols-3 gap-2.5">
                <div className="rounded-2xl border border-white/10 bg-[#050e1c] p-3">
                  <div className="flex items-center justify-between gap-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    <span>Profit</span>
                    <button
                      type="button"
                      aria-label={hideProfit ? "Show profit" : "Hide profit"}
                      onClick={() => setHideProfit((v) => !v)}
                      className="text-slate-400 hover:text-sky-300"
                    >
                      {hideProfit ? <EyeOff size={14} /> : <Eye size={14} />}
                    </button>
                  </div>
                  <p className="mt-2 whitespace-nowrap text-xs font-bold sm:text-sm">
                    <MoneyPnl value={state.bot.positionsReported ? state.bot.floatingProfit : null} currency={state.bot.currency} hidden={hideProfit} />
                  </p>
                  <p className="mt-1 text-[10px] text-slate-400">Floating P&amp;L</p>
                </div>
                <div className="rounded-2xl border border-white/10 bg-[#050e1c] p-3">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Trades</p>
                  <p className="mt-2 font-mono text-xl font-bold text-white">{state.bot.positionsReported ? state.bot.openPositions.length : "—"}</p>
                  <p className="mt-1 text-[10px] text-slate-400">Open positions</p>
                </div>
                <div className="rounded-2xl border border-white/10 bg-[#050e1c] p-3">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Win rate</p>
                  <p className="mt-2 font-mono text-xl font-bold text-white">
                    {state.bot.wins !== null && state.bot.losses !== null && state.bot.wins + state.bot.losses > 0
                      ? `${Math.round((state.bot.wins / (state.bot.wins + state.bot.losses)) * 100)}%`
                      : "—"}
                  </p>
                  <p className="mt-1 text-[10px] text-slate-400">
                    {state.bot.wins !== null && state.bot.losses !== null && state.bot.wins + state.bot.losses > 0
                      ? `${state.bot.wins + state.bot.losses} closed trades`
                      : "No closed results"}
                  </p>
                </div>
              </div>

              {/* Account balance strip */}
              <div className="mt-3 rounded-xl border border-white/10 bg-[#050e1c] px-3.5 py-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-slate-300">
                    <CurrencyBadgeIcon currency={state.bot.currency} size={16} />
                    Balance <strong className="font-mono text-white">{moneyValue(state.bot.balance, state.bot.currency)}</strong>
                  </span>
                  <span className="text-slate-400">Equity <strong className="font-mono text-slate-200">{moneyValue(state.bot.equity, state.bot.currency)}</strong></span>
                </div>
                <div className="mt-2.5 grid grid-cols-3 gap-2 border-t border-white/5 pt-2.5 text-[11px]">
                  <span className="text-slate-400">Free margin<br /><strong className="font-mono text-slate-100">{moneyValue(state.bot.freeMargin, state.bot.currency)}</strong></span>
                  <span className="text-slate-400">Margin<br /><strong className="font-mono text-slate-100">{state.account?.margin != null ? moneyValue(state.account.margin, state.bot.currency) : "—"}</strong></span>
                  <span className="text-slate-400">Margin level<br /><strong className="font-mono text-slate-100">{state.account?.margin && state.account.margin > 0 && state.bot.equity != null ? `${((state.bot.equity / state.account.margin) * 100).toFixed(1)}%` : "—"}</strong></span>
                </div>
              </div>

              {/* Market scan */}
              <div className="mt-4 rounded-2xl border border-sky-400/15 bg-[#050e1c] p-3.5" aria-label="Market scan">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-sky-300"><Activity size={14} /> Market scan</span>
                  <span className="rounded-full bg-sky-500/15 px-2 py-0.5 text-[10px] font-semibold text-sky-200">Session active</span>
                </div>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-sm">
                  <strong className="font-mono text-white">{state.verifiedSymbol || state.bot.symbol || "—"}</strong>
                  <span className="text-xs text-sky-200">{state.bot.positionsReported ? "Monitoring broker data" : "Position feed delayed"}</span>
                </div>
                <p role="status" className="mt-1.5 break-words text-xs leading-5 text-slate-300">
                  {state.bot.lastSignalSummary || "Waiting for the worker's first reported market analysis."}
                </p>
              </div>

              {/* Open trades / History tabs */}
              <div className="mt-4 flex gap-2 rounded-xl border border-white/10 bg-[#040b17] p-1">
                <button
                  type="button"
                  onClick={() => setLiveTab("open")}
                  className={`flex-1 rounded-lg py-2 text-xs font-bold ${liveTab === "open" ? "bg-sky-500/20 text-sky-200" : "text-slate-400"}`}
                >
                  Live trades ({state.bot.positionsReported ? state.bot.openPositions.length : "—"})
                </button>
                <button
                  type="button"
                  onClick={() => setLiveTab("history")}
                  className={`flex-1 rounded-lg py-2 text-xs font-bold ${liveTab === "history" ? "bg-sky-500/20 text-sky-200" : "text-slate-400"}`}
                >
                  History ({state.bot.closedHistoryAvailable ? state.bot.closedTrades.length : "—"})
                </button>
              </div>

              {liveTab === "open" ? (
                <div className="mt-3 space-y-2" aria-label="Open positions">
                  {!state.bot.positionsReported ? (
                    <p className="rounded-xl border border-amber-400/25 bg-amber-500/10 p-3 text-xs text-amber-100">
                      Open positions cannot be confirmed from the broker right now. Values are hidden rather than shown as zero.
                    </p>
                  ) : state.bot.openPositions.length === 0 ? (
                    <p className="rounded-xl border border-white/10 bg-[#050e1c] p-4 text-center text-xs text-slate-400">
                      No open positions reported by the broker. Bot is monitoring {state.verifiedSymbol || "the verified symbol"}.
                    </p>
                  ) : (
                    state.bot.openPositions.map((p) => (
                      <div key={p.id} className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#050e1c] p-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            {p.side === "BUY" ? <TrendingUp size={14} className="text-sky-300" /> : <TrendingDown size={14} className="text-violet-300" />}
                            <strong className="truncate font-mono text-sm text-white">{p.symbol}</strong>
                            <SideBadge side={p.side} />
                          </div>
                          <p className="mt-1 text-[11px] text-slate-400">
                            <span className="font-semibold text-slate-200">{p.volume}</span> lots · {p.openPrice} → {p.currentPrice}
                          </p>
                          <p className="mt-0.5 text-[10px] text-slate-500">{p.ownedByBot ? "Bot trade" : "Manual account position"}</p>
                        </div>
                        <div className="shrink-0 text-right">
                          <p className="text-sm"><MoneyPnl value={p.profit} currency={state.bot.currency} hidden={hideProfit} /></p>
                          <p className="mt-1 text-[10px] font-medium text-sky-300">● Open</p>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              ) : (
                <div className="mt-3 space-y-2" aria-label="Trade history">
                  {!state.bot.closedHistoryAvailable ? (
                    <p className="rounded-xl border border-amber-400/25 bg-amber-500/10 p-3 text-xs text-amber-100">Closed broker history is unavailable right now.</p>
                  ) : state.bot.closedTrades.length === 0 ? (
                    <p className="rounded-xl border border-white/10 bg-[#050e1c] p-4 text-center text-xs text-slate-400">No closed exit deals reported in the last 7 days.</p>
                  ) : (
                    state.bot.closedTrades.map((h) => (
                      <div key={h.id} className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#050e1c] p-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <strong className="truncate font-mono text-xs text-white">{h.symbol}</strong>
                            <SideBadge side={h.side} />
                          </div>
                          <p className="mt-1 text-[10px] text-slate-400">{h.volume} lots · {h.closeTime ? new Date(h.closeTime).toLocaleString() : "Close time unavailable"}</p>
                        </div>
                        <p className="shrink-0 text-xs"><MoneyPnl value={h.profit} currency={state.bot.currency} hidden={hideProfit} /></p>
                      </div>
                    ))
                  )}
                  <p className="text-[10px] leading-4 text-slate-500">Broker exit deals from the last 7 days (up to 40 shown; commission and swap included). Profit is not guaranteed.</p>
                </div>
              )}

              {/* Bottom bar: account info, clear Stop Bot, Disconnect */}
              <div className="mt-5 space-y-3 border-t border-white/10 pt-4">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300">
                  <span className="font-mono">MT5 #{state.bot.login ? `••••${state.bot.login.slice(-4)}` : "—"}</span>
                  <span className="text-slate-400">{state.bot.server || "—"}</span>
                </div>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <button
                    type="button"
                    disabled={botBusy}
                    onClick={() => void stopBot()}
                    className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-white text-sm font-extrabold text-[#040a14] shadow-[0_8px_24px_-8px_rgba(255,255,255,0.35)] transition hover:bg-sky-50 disabled:opacity-50"
                  >
                    {botBusy ? <Loader2 size={16} className="animate-spin" /> : <Square size={15} />}
                    Stop Bot
                  </button>
                  <button
                    type="button"
                    disabled={brokerBusy || !state.canManageAccounts}
                    onClick={() => void disconnectBroker()}
                    className="flex min-h-12 items-center justify-center gap-2 rounded-xl border border-sky-400/30 bg-sky-500/10 text-sm font-bold text-sky-200 transition hover:bg-sky-500/20 disabled:opacity-40"
                  >
                    <Power size={15} /> Disconnect
                  </button>
                </div>
                <p className="text-center text-[10px] leading-4 text-slate-400">Stop Bot halts new entries only. Open positions remain open and protected in MT5.</p>
              </div>
            </div>
          </section>
        )}

        {/* Footer with consistent blue logo */}
        <footer className="mt-10 flex flex-col items-center gap-3 border-t border-sky-400/15 pt-6 text-center">
          <div className="flex items-center gap-2">
            <CBMark compact />
            <span className="text-xs font-bold tracking-[0.14em] text-white">COYN BOOSTER</span>
          </div>
          <p className="text-[11px] text-slate-500">Demo accounts only · No guaranteed returns · Trading involves risk</p>
          <Link to="/" className="inline-flex items-center gap-1 text-xs font-medium text-sky-300 hover:text-sky-200">
            <ArrowLeft size={12} /> Public home page
          </Link>
        </footer>
      </main>
    </div>
  );
}

function initialChecklistRows(): Record<StartupStepId, ChecklistRowState> {
  return {
    broker_connect: { status: "pending" },
    account_sync: { status: "pending" },
    market_data: { status: "pending" },
    ai_models: { status: "pending" },
    engine_online: { status: "pending" },
  };
}

function WorkspaceHeader({ canAdmin, onSignOut }: { canAdmin: boolean; onSignOut: () => void }) {
  return (
    <header className="sticky top-0 z-30 border-b border-sky-400/15 bg-[#040a14]/90 backdrop-blur-xl">
      <div className="mx-auto flex max-w-2xl items-center justify-between gap-3 px-4 py-3">
        <Link to="/" className="flex items-center gap-2.5">
          <img src={`${import.meta.env.BASE_URL}coyn-booster-logo-blue.svg`} alt="Coyn Booster logo" className="h-10 w-10 rounded-xl shadow-[0_0_20px_-4px_rgba(56,189,248,0.6)]" />
          <span>
            <strong className="block text-sm font-extrabold tracking-[0.12em] text-white">COYN BOOSTER</strong>
            <span className="block text-[9px] font-semibold tracking-[0.2em] text-sky-300/80">AI TRADING WORKSPACE</span>
          </span>
        </Link>
        <div className="flex items-center gap-2">
          {canAdmin && (
            <Link to="/cb-control-10111-no-access" className="rounded-xl border border-sky-400/25 bg-sky-500/10 px-3 py-2 text-xs font-semibold text-sky-200 hover:bg-sky-500/20">
              Admin
            </Link>
          )}
          <button type="button" onClick={onSignOut} className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-xs font-medium text-slate-200 hover:text-white">
            <LogOut size={14} /> <span className="hidden sm:inline">Sign out</span>
          </button>
        </div>
      </div>
    </header>
  );
}

function ModelChipsRow({ state }: { state: WorkspaceStateDto }) {
  const ids = [state.models.primaryModelId, ...state.models.reviewerModelIds].filter((id): id is string => Boolean(id));
  return (
    <div className="mt-3 flex flex-wrap items-center gap-1.5" aria-label="Selected AI models">
      {ids.length === 0 ? (
        <span className="text-xs text-slate-400">No AI models selected — bot will not open new AI trades.</span>
      ) : (
        ids.map((id, idx) => {
          const meta = state.models.allowlist.find((m) => m.id === id);
          return (
            <span key={id} className="inline-flex items-center gap-1.5">
              <ModelChip id={id} label={shortModelName(id, meta?.displayName)} />
              {idx === 0 && <span className="text-[9px] font-semibold uppercase tracking-wider text-sky-300">primary</span>}
            </span>
          );
        })
      )}
    </div>
  );
}

function SpecTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-white/10 bg-black/30 p-2.5">
      <p className="text-[10px] text-slate-400">{label}</p>
      <p className="mt-0.5 font-mono font-semibold text-white">{value}</p>
    </div>
  );
}

function detectBrokerName(_login: string, server: string): string {
  const s = server.trim();
  if (/exness/i.test(s)) return "Exness";
  if (/weltrade/i.test(s)) return "Weltrade";
  if (/deriv/i.test(s)) return "Deriv";
  if (/vantage/i.test(s)) return "Vantage";
  return s || "MT5";
}

function BrokerAccountCard({
  state,
  showAccountNumber,
  onToggleNumber,
  onDisconnect,
  disconnectBusy,
  compact = false,
}: {
  state: WorkspaceStateDto;
  showAccountNumber: boolean;
  onToggleNumber: () => void;
  onDisconnect: () => void;
  disconnectBusy: boolean;
  compact?: boolean;
}) {
  const acct = state.account;
  if (!acct) return null;
  const brokerLabel = acct.broker || acct.name || "MT5 Broker";
  const currency = acct.currency || state.bot.currency || "USD";
  const balance = state.bot.balance ?? acct.balance;
  const equity = state.bot.equity ?? acct.equity;
  const freeMargin = state.bot.freeMargin ?? acct.freeMargin;
  const login = state.bot.login || acct.login;
  return (
    <section aria-label="Trading account summary" className="rounded-3xl border border-sky-400/20 bg-[#081324] p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-sky-400/15 bg-[#050d1a] p-3.5">
        <div className="flex min-w-0 items-center gap-3">
          <BrokerLogo broker={brokerLabel} server={acct.server} size="lg" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <strong className="text-sm font-bold text-white">{brokerLabel}</strong>
              <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10px] font-semibold text-sky-200">
                <CurrencyBadgeIcon currency={currency} size={14} /> {currency}
              </span>
              <span className="rounded-full border border-sky-400/35 bg-sky-500/15 px-2 py-0.5 text-[10px] font-bold text-sky-200">Demo</span>
            </div>
            <p className="mt-0.5 break-words font-mono text-xs text-slate-400">{acct.server}</p>
          </div>
        </div>
        <button
          type="button"
          disabled={disconnectBusy}
          onClick={onDisconnect}
          className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white"
        >
          Disconnect
        </button>
      </div>

      <div className="mt-2.5 flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-black/30 px-3.5 py-2.5">
        <div className="min-w-0">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Account name</p>
          <p className="truncate text-xs font-semibold text-white">{acct.holderName || acct.name || "MT5 Account"}</p>
        </div>
        <div className="flex items-center gap-2 rounded-lg border border-white/10 bg-black/40 px-2.5 py-1">
          <span className="font-mono text-xs font-semibold text-slate-100">{showAccountNumber ? login : `••••${login.slice(-4)}`}</span>
          <button
            type="button"
            aria-label={showAccountNumber ? "Hide account number" : "Reveal account number"}
            onClick={onToggleNumber}
            className="text-slate-400 hover:text-sky-300"
          >
            {showAccountNumber ? <EyeOff size={15} /> : <Eye size={15} />}
          </button>
        </div>
      </div>

      {!compact && (
        <dl className="mt-2.5 grid grid-cols-2 gap-2">
          {([
            ["Balance", moneyValue(balance, currency)],
            ["Equity", moneyValue(equity, currency)],
            ["Free margin", moneyValue(freeMargin, currency)],
            ["Server", acct.server],
          ] as Array<[string, string]>).map(([label, value]) => (
            <div key={label} className="rounded-xl border border-white/10 bg-[#040b17] p-3">
              <dt className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">{label}</dt>
              <dd className="mt-1 break-words font-mono text-xs font-bold text-white">{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {acct.kind === "live" && (
        <p className="mt-3 rounded-xl border border-red-400/30 bg-red-500/10 p-2.5 text-xs text-red-100">Real-money account detected — blocked from bot execution.</p>
      )}
    </section>
  );
}
