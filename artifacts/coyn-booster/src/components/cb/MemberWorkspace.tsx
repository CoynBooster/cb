import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import {
  Activity,
  Bot,
  ChevronRight,
  CircleHelp,
  Database,
  FileText,
  Home,
  LayoutDashboard,
  Link2,
  Menu,
  Play,
  Plus,
  Radio,
  RefreshCw,
  ScanLine,
  Settings,
  Settings2,
  ShieldCheck,
  SlidersHorizontal,
  Square,
  Trash2,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import { AccountActions } from "./AccountActions";
import { CBMark } from "./shared";
import { AnimatedMascot } from "./AnimatedMascot";
import { CBSupportQuickActions } from "./SocialLinks";
import { memberFetch } from "./SiteAuth";
import type { ClientBotState } from "./CBMemberPages";
import { ExnessConnectionFlow } from "./ExnessConnectionFlow";
import { LiveMarketScanner } from "./LiveMarketScanner";
import { DEFAULT_ROBOTS, RobotSettingsPanel, type RobotConfig } from "./RobotSettingsPanel";
import { RobotLogsPanel, type WorkerCommandLog } from "./RobotLogsPanel";
import "./workspace.css";

export type WorkspaceSection =
  | "dashboard"
  | "connection"
  | "scanner"
  | "bot"
  | "logs"
  | "settings"
  | "support"
  | "certificates";

type WorkerState = {
  online: boolean;
  worker: null | {
    account_number: string;
    server: string;
    symbol: string;
    received_at: string | null;
    report: null | {
      mt5Connected: boolean;
      localOrdersEnabled: boolean;
      capabilities?: string[];
    };
  };
  scanSession: null | {
    state: string;
    expires_at: string;
    last_reason: string | null;
  };
  commands: WorkerCommandLog[];
};

const desktopNav = [
  { id: "dashboard", label: "Robot Home", icon: Home },
  { id: "connection", label: "MetaTrader", icon: Database },
  { id: "scanner", label: "Live Scanner", icon: ScanLine },
  { id: "bot", label: "Bot Settings", icon: SlidersHorizontal },
  { id: "logs", label: "Trading Logs", icon: FileText },
  { id: "settings", label: "Settings", icon: Settings },
  { id: "support", label: "Support", icon: CircleHelp },
] as const;

export const disconnectedWorkspaceState: ClientBotState = {
  connected: false,
  bridgeMode: "bridge-pending",
  bridgeLive: false,
  bridgeNotice: "No verified broker account connected.",
  liveQuote: null,
  analysis: null,
  accountNumber: null,
  accountIdLastFour: null,
  server: null,
  isDemo: null,
  botRunning: false,
  marketMode: "metals_crypto",
  activeSymbol: "XAUUSD",
  lotSize: 0.01,
  stakeAmount: 1,
  takeProfitUsd: 5,
  currency: null,
  balance: null,
  equity: null,
  freeMargin: null,
  usedMargin: null,
  floatingProfit: null,
  positions: [],
  history: [],
  stats: { wins: 0, losses: 0, winRate: null, netClosedProfit: 0 },
  lastCommandResult: null,
};

type Props = {
  state: ClientBotState | null;
  preview?: boolean;
  user: { id: string; displayName: string; email: string };
  initialSection?: WorkspaceSection;
  onStateUpdated?: (state: ClientBotState) => void;
  onSignOut?: () => void;
  onSaveName?: (name: string) => Promise<void>;
  onManageAccount?: () => void;
};

const api = (path: string) => `${import.meta.env.BASE_URL.replace(/\/$/, "")}/api/cb${path}`;

function loadRobots(userId: string): RobotConfig[] {
  try {
    const raw = window.localStorage.getItem(`cb-robots-v1:${userId}`);
    if (!raw) return DEFAULT_ROBOTS;
    const parsed = JSON.parse(raw) as RobotConfig[];
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : DEFAULT_ROBOTS;
  } catch {
    return DEFAULT_ROBOTS;
  }
}

export function MemberWorkspace({
  state,
  preview = false,
  user,
  initialSection = "dashboard",
  onStateUpdated,
  onSaveName,
  onManageAccount,
}: Props) {
  const account = state ?? disconnectedWorkspaceState;
  const [section, setSection] = useState<WorkspaceSection>(initialSection);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [ownerAccess, setOwnerAccess] = useState(false);

  // Single unified robot configuration
  const [robots, setRobots] = useState<RobotConfig[]>(DEFAULT_ROBOTS);
  const [selectedRobotId, setSelectedRobotId] = useState<string>(DEFAULT_ROBOTS[0].id);

  // Live worker state (for real Start / Stop & Logs)
  const [workerState, setWorkerState] = useState<WorkerState | null>(null);
  const [workerBusy, setWorkerBusy] = useState(false);
  const [workerNotice, setWorkerNotice] = useState("");
  const [clock, setClock] = useState(0);
  const [billing, setBilling] = useState<{
    plan: {
      tier: "free" | "pro";
      trialRemainingSeconds: number;
      trialLimitSeconds: number;
      trialCreditsRemaining: number;
      trialCreditsTotal: number;
      trialCooldownUntil: string | null;
      trialExhausted: boolean;
      canRunBot: boolean;
      blockReason: string | null;
    };
    controls: {
      subscriptionsPaused: boolean;
      freeTrialEnabled: boolean;
      freeTrialMinutes: number;
      freeTrialCooldownHours: number;
    };
    plans: {
      id: "lite" | "pro" | "unlimited";
      name: string;
      priceUsd: number;
      priceZar: number;
      durationLabel: string;
      billingCurrency: string;
      popular?: boolean;
    }[];
  } | null>(null);
  const [checkoutBusy, setCheckoutBusy] = useState<string | null>(null);
  const [checkoutError, setCheckoutError] = useState("");

  const refreshBilling = useCallback(async () => {
    if (preview) return;
    try {
      const r = await memberFetch(api("/billing/status"));
      if (r.ok) setBilling(await r.json());
    } catch { /* Non-fatal if billing endpoint is momentarily unreachable. */ }
  }, [preview]);

  async function startProCheckout(planId: "lite" | "pro" | "unlimited" = "pro") {
    if (preview) return;
    setCheckoutBusy(planId);
    setCheckoutError("");
    try {
      const r = await memberFetch(api("/billing/checkout"), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ planId }),
      });
      const data = await r.json();
      if (!r.ok || !data.authorizationUrl) throw new Error(data.error || "Could not start Paystack ZAR checkout.");
      window.location.href = data.authorizationUrl;
    } catch (err) {
      setCheckoutError(err instanceof Error ? err.message : "Could not start Paystack checkout.");
      setCheckoutBusy(null);
    }
  }

  function formatCooldown(untilIso: string | null): string | null {
    if (!untilIso) return null;
    const diff = Math.max(0, Math.floor((Date.parse(untilIso) - clock) / 1000));
    if (diff <= 0) return "Resetting now...";
    const h = Math.floor(diff / 3600);
    const m = Math.floor((diff % 3600) / 60);
    const s = diff % 60;
    return `${String(h).padStart(2, "0")}h ${String(m).padStart(2, "0")}m ${String(s).padStart(2, "0")}s`;
  }

  const connected = !preview && account.connected && account.bridgeLive;
  const selectedRobot = robots.find((r) => r.id === selectedRobotId) ?? robots[0];

  useEffect(() => {
    const stored = loadRobots(user.id);
    setRobots(stored);
    setSelectedRobotId((prev) => (stored.some((r) => r.id === prev) ? prev : stored[0].id));
  }, [user.id]);

  function saveRobots(next: RobotConfig[]) {
    setRobots(next);
    try {
      window.localStorage.setItem(`cb-robots-v1:${user.id}`, JSON.stringify(next));
    } catch {
      // ignore storage quota
    }
  }

  const refreshWorker = useCallback(async () => {
    if (preview) return;
    try {
      const r = await memberFetch(api("/owner/vps"), { signal: AbortSignal.timeout(10000) });
      if (!r.ok) {
        setWorkerState(null);
        return;
      }
      setWorkerState(await r.json());
    } catch {
      setWorkerState((prev) => (prev ? { ...prev, online: false } : null));
    }
  }, [preview]);

  useEffect(() => {
    setClock(Date.now());
    void refreshWorker();
    void refreshBilling();
    const id = window.setInterval(() => {
      setClock(Date.now());
      void refreshWorker();
    }, 5000);
    return () => window.clearInterval(id);
  }, [refreshWorker, refreshBilling]);

  useEffect(() => {
    if (preview) return;
    let active = true;
    memberFetch(api("/account/access"))
      .then((r) => r.json())
      .then((value) => {
        if (active) setOwnerAccess(["owner", "admin"].includes(value.role));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [preview, user.id]);

  const go = (next: WorkspaceSection) => {
    setSection(next);
    setMobileOpen(false);
    window.scrollTo({ top: 0, behavior: "auto" });
  };

  const w = workerState?.worker;
  const report = w?.report;
  const workerOnline =
    workerState?.online === true &&
    Boolean(w?.received_at) &&
    clock - new Date(w!.received_at!).getTime() >= 0 &&
    clock - new Date(w!.received_at!).getTime() < 45000 &&
    report?.mt5Connected === true;
  const botRunning =
    workerState?.scanSession?.state === "scanning" &&
    Date.parse(workerState.scanSession.expires_at) > clock &&
    workerOnline;
  const workerCompatible = report?.capabilities?.includes("bounded-scan-v1") === true;
  const canStartBot =
    !preview &&
    !workerBusy &&
    !botRunning &&
    workerOnline &&
    workerCompatible &&
    Boolean(report?.localOrdersEnabled) &&
    selectedRobot.lotSize >= 0.01 &&
    selectedRobot.lotSize <= 1;

  async function triggerBot(kind: "session" | "stop") {
    if (preview) {
      setWorkerNotice("Preview mode: no command sent to your Windows MT5 worker.");
      return;
    }
    setWorkerBusy(true);
    setWorkerNotice("");
    try {
      const r = await memberFetch(api(`/owner/vps/${kind}`), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(
          kind === "session"
            ? {
                requestedLots: selectedRobot.lotSize,
                confirmDemo: true,
                sessionAndNewsReviewed: true,
              }
            : {},
        ),
      });
      const v = await r.json();
      if (!r.ok) throw new Error(v.error || "Worker request was not confirmed.");
      setWorkerNotice(v.notice || "Request accepted; waiting for worker acknowledgment.");
      await refreshWorker();
    } catch (err) {
      setWorkerNotice(err instanceof Error ? err.message : "Worker command failed.");
    } finally {
      setWorkerBusy(false);
    }
  }

  function handleSaveRobot(updated: RobotConfig) {
    const next = robots.map((r) => (r.id === updated.id ? updated : r));
    saveRobots(next);
  }

  const money = (value: number | null) =>
    connected && value !== null && Number.isFinite(value)
      ? `${value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${account.currency ?? ""}`
      : "—";

  const activeNavTab =
    section === "connection"
      ? "connection"
      : section === "settings" || section === "support"
        ? "settings"
        : "dashboard";

  return (
    <div className="cw-shell cw-theme-red">
      {/* Desktop Sidebar */}
      <aside
        className={`cw-sidebar ${mobileOpen ? "cw-sidebar-open" : ""}`}
        aria-label="Workspace navigation"
      >
        <div className="cw-brand">
          <CBMark compact />
          <div>
            <strong>COYN BOOSTER</strong>
          </div>
          <button
            className="cw-mobile-close"
            aria-label="Close navigation"
            onClick={() => setMobileOpen(false)}
          >
            <X size={20} />
          </button>
        </div>

        <p className="cw-nav-label">CONTROL</p>
        <nav aria-label="Main navigation">
          {desktopNav.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              aria-current={section === id ? "page" : undefined}
              onClick={() => go(id)}
              className={section === id ? "cw-nav-active" : ""}
            >
              <Icon size={17} />
              <span>{label}</span>
              {id === "scanner" && <i className="cw-nav-dot" />}
            </button>
          ))}
          {ownerAccess && (
            <a href="/cb-control-10111-no-access" className="cw-secondary mt-3 text-center">
              Administration
            </a>
          )}
        </nav>

        <div className="cw-sidebar-bottom">
          <div className="cw-preview-card">
            <ShieldCheck size={16} />
            <strong>Demo Protected</strong>
            <p>Real-money automation stays locked until demo validation passes.</p>
          </div>
          <button className="cw-account" onClick={() => go("settings")}>
            <span className="cw-avatar">
              {(user.displayName || "CB").slice(0, 2).toUpperCase()}
            </span>
            <span>
              <strong>{user.displayName || "Member"}</strong>
              <small>{preview ? "Preview mode" : user.email || "Signed in"}</small>
            </span>
            <ChevronRight size={15} />
          </button>
        </div>
      </aside>

      {mobileOpen && (
        <button
          className="cw-scrim"
          aria-label="Close navigation overlay"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Main Content */}
      <div className="cw-main pb-24 md:pb-10">
        <header className="cw-topbar">
          <div className="cw-breadcrumb">
            <button
              className="cw-menu"
              aria-label="Open navigation"
              onClick={() => setMobileOpen(true)}
            >
              <Menu size={20} />
            </button>
            <span className="hidden sm:inline">Coyn Booster</span>
            <ChevronRight size={14} className="hidden sm:inline" />
            <strong>
              {section === "dashboard"
                ? selectedRobot.name
                : section === "connection"
                  ? "MetaTrader · Exness"
                  : section === "scanner"
                    ? "Live Market Scanner"
                    : section === "bot"
                      ? "Bot Settings"
                      : section === "logs"
                        ? "Trading Logs"
                        : section === "support"
                          ? "Support"
                          : "Settings"}
            </strong>
          </div>

          <div className="cw-topbar-right">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                connected || workerOnline
                  ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                  : "border-red-500/35 bg-red-500/10 text-red-300"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  connected || workerOnline ? "bg-emerald-400" : "bg-red-400"
                }`}
              />
              {botRunning
                ? "Scanning"
                : connected || workerOnline
                  ? "MT5 Connected"
                  : "MT5 Offline"}
            </span>
            <AccountActions preview={preview} />
          </div>
        </header>

        <main className="mx-auto w-full max-w-4xl px-4 pt-5 sm:px-7 sm:pt-7" id="workspace-content">
          {preview && (
            <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-red-500/30 bg-red-950/25 p-3.5 text-xs leading-5 text-red-200">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
              <p>
                <strong>Development preview</strong> — interface navigation and layout only. Live MT5 connection and order commands require signing in.
              </p>
            </div>
          )}

          {/* MAIN ROBOT HOME DASHBOARD */}
          {section === "dashboard" && (
            <div className="space-y-6 cb-fade-in">
              {/* Hero Robot Control Stage */}
              <section className="relative overflow-hidden rounded-3xl border border-red-500/25 bg-gradient-to-b from-[#160a0d] via-[#0d0d11] to-[#09090c] px-5 py-7 text-center shadow-[0_24px_80px_-36px_rgba(220,38,38,0.45)] sm:px-8 sm:py-9">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -top-24 left-1/2 h-56 w-80 -translate-x-1/2 rounded-full bg-red-600/20 blur-3xl"
                />

                <div className="relative flex flex-col items-center">
                  {/* Robot Emblem */}
                  <div className="relative grid place-items-center">
                    <AnimatedMascot variant="workspace" />
                    <span
                      className={`absolute bottom-1 right-1 z-30 h-4 w-4 rounded-full border-2 border-[#0d0d11] ${
                        botRunning
                          ? "bg-emerald-400"
                          : workerOnline || connected
                            ? "bg-amber-400"
                            : "bg-red-500"
                      }`}
                    />
                  </div>

                  <h1 className="mt-4 font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
                    {selectedRobot.name}
                  </h1>

                  <div className="mt-2 flex flex-wrap items-center justify-center gap-2 text-xs">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-semibold ${
                        botRunning
                          ? "border-emerald-500/45 bg-emerald-500/15 text-emerald-300"
                          : workerOnline || connected
                            ? "border-amber-500/40 bg-amber-500/15 text-amber-200"
                            : "border-red-500/35 bg-red-500/10 text-red-300"
                      }`}
                    >
                      <Radio className="h-3 w-3" />
                      {botRunning
                        ? "SCANNING LIVE M1"
                        : workerOnline || connected
                          ? "CONNECTED · STOPPED"
                          : "WORKER OFFLINE"}
                    </span>
                    <span className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 font-mono text-zinc-300">
                      {selectedRobot.pairs.join(" · ")} · {selectedRobot.lotSize.toFixed(2)} lot · {selectedRobot.scanCadenceMinutes ?? 1}m scan
                      {selectedRobot.sessionProfitTargetUsd ? ` · Target $${selectedRobot.sessionProfitTargetUsd}` : ""}
                    </span>
                  </div>

                  {/* Primary Action Dock: SETTINGS · START/STOP · LOGS */}
                  <div className="mt-7 flex w-full max-w-sm items-center justify-between rounded-full border border-white/10 bg-black/75 px-5 py-2.5 backdrop-blur">
                    <button
                      type="button"
                      onClick={() => go("bot")}
                      className="flex flex-col items-center gap-1 px-2 py-1 text-zinc-300 transition hover:text-white"
                    >
                      <SlidersHorizontal className="h-5 w-5 text-red-400" />
                      <span className="text-[10px] font-bold uppercase tracking-wider">Settings</span>
                    </button>

                    {botRunning ? (
                      <button
                        type="button"
                        disabled={workerBusy || preview}
                        onClick={() => void triggerBot("stop")}
                        data-testid="button-stop-robot"
                        className="flex h-20 w-20 -my-5 flex-col items-center justify-center gap-1 rounded-full border-2 border-red-400 bg-gradient-to-b from-red-600 to-red-700 text-white shadow-[0_0_32px_-4px_rgba(239,68,68,0.9)] transition hover:scale-105 disabled:opacity-50"
                      >
                        <Square className="h-5 w-5 fill-current" />
                        <span className="text-[10px] font-extrabold uppercase tracking-widest">Stop</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={!canStartBot}
                        onClick={() => void triggerBot("session")}
                        data-testid="button-start-robot"
                        title={
                          !workerOnline
                            ? "Requires an online MT5 worker"
                            : !workerCompatible
                              ? "Worker needs bounded-scan-v1 update"
                              : !report?.localOrdersEnabled
                                ? "Local execution is disarmed on Windows VPS"
                                : "Start Coyn Booster"
                        }
                        className="flex h-20 w-20 -my-5 flex-col items-center justify-center gap-1 rounded-full border-2 border-red-500 bg-gradient-to-b from-[#1e0b0f] to-[#0a0a0d] text-white shadow-[0_0_30px_-6px_rgba(239,68,68,0.85)] transition hover:scale-105 hover:border-red-400 disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:scale-100"
                      >
                        <Play className="ml-0.5 h-5 w-5 fill-current text-red-400" />
                        <span className="text-[10px] font-extrabold uppercase tracking-widest">Start</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => go("logs")}
                      className="flex flex-col items-center gap-1 px-2 py-1 text-zinc-300 transition hover:text-white"
                    >
                      <FileText className="h-5 w-5 text-red-400" />
                      <span className="text-[10px] font-bold uppercase tracking-wider">Logs</span>
                    </button>
                  </div>

                  {/* Honest Worker Status Helper */}
                  <p className="mt-4 max-w-md text-[11px] leading-5 text-zinc-400">
                    {!workerOnline
                      ? "Your Windows MT5 worker is currently offline. Start unlocks automatically once fresh MT5 reports arrive."
                      : !workerCompatible
                        ? "Worker connected, but it needs the latest outbound_worker.py update before website Start can arm scanning."
                        : !report?.localOrdersEnabled
                          ? "Worker connected, but local execution is disarmed on your Windows VPS."
                          : botRunning
                            ? "Scanning live closed candles on your connected demo account. Press Stop anytime."
                            : "Worker connected and ready. Press Start to run Coyn Booster."}
                  </p>

                  {workerNotice && (
                    <p
                      role="status"
                      className="mt-3 max-w-md rounded-xl border border-red-500/35 bg-red-950/35 px-3.5 py-2 text-xs text-red-200"
                    >
                      {workerNotice}
                    </p>
                  )}
                </div>
              </section>

              {/* Plan & Free Trial Status Card */}
              {billing && (
                <section className="rounded-2xl border border-white/10 bg-[#0e0e12] p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                          billing.plan.tier === "pro"
                            ? "border border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                            : "border border-red-500/40 bg-red-500/15 text-red-300"
                        }`}>
                          {billing.plan.tier === "pro" ? "Pro Plan Active" : "Free Trial"}
                        </span>
                        {billing.plan.tier === "free" && billing.controls.freeTrialEnabled && (
                          <span className="font-mono text-xs font-semibold text-white">
                            {billing.plan.trialCreditsRemaining} / {billing.plan.trialCreditsTotal} Credits
                          </span>
                        )}
                        {billing.plan.tier === "free" && billing.plan.trialCooldownUntil && (
                          <span className="rounded-full border border-amber-500/40 bg-amber-500/15 px-2.5 py-0.5 font-mono text-[11px] font-bold text-amber-200">
                            Resets in {formatCooldown(billing.plan.trialCooldownUntil)}
                          </span>
                        )}
                      </div>
                      <p className="mt-1.5 text-xs text-zinc-400">
                        {billing.plan.tier === "pro"
                          ? "Unlimited Coyn Booster sessions with no 5-hour cooldown."
                          : billing.plan.blockReason
                            ? billing.plan.blockReason
                            : `100 Free Trial credits (${billing.controls.freeTrialMinutes}m cumulative runtime) — resets automatically every ${billing.controls.freeTrialCooldownHours}h after use.`}
                      </p>
                    </div>
                  </div>

                  {billing.plan.tier === "free" && (
                    billing.controls.subscriptionsPaused ? (
                      <p className="mt-3 rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2 text-xs text-zinc-400">
                        Subscriptions are temporarily paused by the administrator.
                      </p>
                    ) : (
                      <div className="mt-4 grid gap-2.5 sm:grid-cols-3">
                        {billing.plans.map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            disabled={checkoutBusy !== null}
                            onClick={() => void startProCheckout(p.id)}
                            className={`flex flex-col items-start rounded-xl border p-3 text-left transition disabled:opacity-50 ${
                              p.popular
                                ? "border-red-500/60 bg-gradient-to-b from-red-600/20 to-black/60 hover:border-red-400"
                                : "border-white/15 bg-black/45 hover:border-red-500/45"
                            }`}
                          >
                            <div className="flex w-full items-center justify-between gap-2">
                              <span className="text-xs font-extrabold uppercase tracking-wider text-white">{p.name}</span>
                              <span className="text-[10px] font-semibold text-zinc-400">{p.durationLabel}</span>
                            </div>
                            <p className="mt-1.5 font-display text-base font-bold text-white">
                              R{p.priceZar.toLocaleString()} <span className="text-xs font-normal text-zinc-400">(~${p.priceUsd})</span>
                            </p>
                            <span className="mt-1 text-[10px] font-semibold text-red-300">
                              {checkoutBusy === p.id ? "Opening Paystack..." : "Pay in ZAR →"}
                            </span>
                          </button>
                        ))}
                      </div>
                    )
                  )}
                  {checkoutError && (
                    <p role="alert" className="mt-3 text-xs text-red-300">{checkoutError}</p>
                  )}
                </section>
              )}

              {/* Inline Live Market Scanner Preview */}
              <section className="rounded-2xl border border-red-500/30 bg-gradient-to-b from-[#150b0e] to-[#0e0e12] p-5">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3.5">
                  <div className="flex items-center gap-3">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-red-500/40 bg-red-500/15 text-red-400">
                      <ScanLine className="h-5 w-5" />
                    </span>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="font-display text-base font-bold text-white">
                          Live Market Scanner
                        </h2>
                        <span className="rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                          6-Family Confluence
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-zinc-400">
                        Structure · Liquidity Sweep · Order Blocks · Break &amp; Retest · Failure Wave · OTE
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => go("scanner")}
                    data-testid="button-open-live-scanner"
                    className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-white/15 bg-white/[0.04] px-3 py-1.5 text-xs font-semibold text-zinc-200 transition hover:border-red-500/50 hover:text-white"
                  >
                    Full Scanner
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="rounded-xl border border-white/[0.07] bg-black/45 p-3">
                    <p className="text-[11px] text-zinc-500">Active Symbol</p>
                    <p className="mt-1 font-mono text-sm font-bold text-white">
                      {w?.symbol || selectedRobot.brokerSymbol || "XAUUSD"}
                    </p>
                  </div>
                  <div className="rounded-xl border border-white/[0.07] bg-black/45 p-3">
                    <p className="text-[11px] text-zinc-500">Bid / Ask</p>
                    <p className="mt-1 font-mono text-sm font-bold text-white">
                      {account.liveQuote
                        ? `${account.liveQuote.bid.toFixed(2)} / ${account.liveQuote.ask.toFixed(2)}`
                        : "Waiting for feed"}
                    </p>
                  </div>
                  <div className="rounded-xl border border-white/[0.07] bg-black/45 p-3">
                    <p className="text-[11px] text-zinc-500">Spread</p>
                    <p className="mt-1 font-mono text-sm font-bold text-zinc-200">
                      {account.liveQuote
                        ? `${(account.liveQuote.ask - account.liveQuote.bid).toFixed(2)}`
                        : "—"}
                    </p>
                  </div>
                  <div className="rounded-xl border border-white/[0.07] bg-black/45 p-3">
                    <p className="text-[11px] text-zinc-500">Engine State</p>
                    <p className="mt-1 text-sm font-bold text-red-300">
                      {botRunning ? "Scanning Live" : workerOnline ? "Standby · Ready" : "Offline"}
                    </p>
                  </div>
                </div>
              </section>

              {/* Connected Exness Account Summary */}
              <section className="rounded-2xl border border-white/10 bg-[#0e0e12] p-5">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
                  <div className="flex items-center gap-3">
                    <span className="grid h-9 w-9 place-items-center rounded-xl bg-[#FFCF01] font-display text-sm font-black text-black">
                      ex
                    </span>
                    <div>
                      <p className="text-sm font-semibold text-white">
                        Exness MT5 · {account.isDemo === false ? "Real" : "Demo"}
                      </p>
                      <p className="font-mono text-xs text-zinc-400">
                        {account.accountNumber
                          ? `••••${account.accountNumber.slice(-4)} · ${account.server || "Server saved"}`
                          : "No Exness account connected yet"}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => go("connection")}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-red-500/35 bg-red-500/10 px-3.5 py-1.5 text-xs font-semibold text-red-200 transition hover:bg-red-500/20"
                  >
                    {connected ? "Manage MT5" : "Connect Exness"}
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {[
                    ["Balance", money(account.balance)],
                    ["Equity", money(account.equity)],
                    ["Floating P&L", money(account.floatingProfit)],
                    ["Open Positions", connected ? String(account.positions.length) : "—"],
                  ].map(([label, val]) => (
                    <div
                      key={label}
                      className="rounded-xl border border-white/[0.07] bg-black/45 p-3"
                    >
                      <p className="text-[11px] text-zinc-500">{label}</p>
                      <p className="mt-1.5 font-display text-base font-bold text-white sm:text-lg">
                        {val}
                      </p>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          )}

          {/* EXNESS BROKER & MT5 SERVER CONNECTION */}
          {section === "connection" && (
            <ExnessConnectionFlow
              connected={connected || workerOnline}
              account={account}
              preview={preview}
              admin={ownerAccess}
              selectedRobotName={selectedRobot.name}
              onStateUpdated={onStateUpdated}
              onVerifiedNavigateHome={() => go("dashboard")}
            />
          )}

          {/* LIVE MARKET SCANNER */}
          {section === "scanner" && (
            <LiveMarketScanner
              preview={preview}
              onBack={() => go("dashboard")}
              onOpenConnection={() => go("connection")}
            />
          )}

          {/* EXPANDABLE ROBOT SETTINGS */}
          {section === "bot" && (
            <RobotSettingsPanel
              robot={selectedRobot}
              lockedByRunning={botRunning}
              onSave={handleSaveRobot}
              onBack={() => go("dashboard")}
            />
          )}

          {/* TRADING LOGS */}
          {section === "logs" && (
            <RobotLogsPanel
              commands={workerState?.commands ?? []}
              account={account}
              connected={connected || workerOnline}
              onRefresh={() => void refreshWorker()}
              onBack={() => go("dashboard")}
            />
          )}

          {/* SETTINGS & PROFILE */}
          {section === "settings" && (
            <div className="space-y-5 cb-fade-in">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-red-400">
                  Workspace Settings
                </p>
                <h2 className="mt-1 font-display text-2xl font-bold text-white">Settings</h2>
                <p className="mt-1 text-xs text-zinc-400">
                  Manage your profile, bot preferences, support, and administration.
                </p>
              </div>

              <div className="grid gap-3">
                <button
                  type="button"
                  onClick={() => go("bot")}
                  className="flex items-center justify-between rounded-2xl border border-red-500/25 bg-[#0e0e12] p-4 text-left transition hover:border-red-500/55"
                >
                  <div className="flex items-center gap-3">
                    <span className="grid h-10 w-10 place-items-center rounded-xl bg-red-500/15 text-red-400">
                      <SlidersHorizontal className="h-5 w-5" />
                    </span>
                    <div>
                      <p className="text-sm font-semibold text-white">Bot Settings</p>
                      <p className="text-xs text-zinc-400">
                        {selectedRobot.name} · {selectedRobot.lotSize.toFixed(2)} lots ·{" "}
                        {selectedRobot.pairs.join(", ")}
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="h-4 w-4 text-zinc-400" />
                </button>

                <button
                  type="button"
                  onClick={() => go("support")}
                  className="flex items-center justify-between rounded-2xl border border-white/10 bg-[#0e0e12] p-4 text-left transition hover:border-red-500/45"
                >
                  <div className="flex items-center gap-3">
                    <span className="grid h-10 w-10 place-items-center rounded-xl bg-white/[0.06] text-zinc-300">
                      <CircleHelp className="h-5 w-5" />
                    </span>
                    <div>
                      <p className="text-sm font-semibold text-white">Support Tickets</p>
                      <p className="text-xs text-zinc-400">Get help with setup and account questions</p>
                    </div>
                  </div>
                  <ChevronRight className="h-4 w-4 text-zinc-400" />
                </button>

                <div className="flex items-center justify-between rounded-2xl border border-white/10 bg-[#0e0e12] p-4 text-left opacity-80">
                  <div className="flex items-center gap-3">
                    <span className="grid h-10 w-10 place-items-center rounded-xl bg-white/[0.06] text-zinc-300">
                      <FileText className="h-5 w-5" />
                    </span>
                    <div>
                      <p className="text-sm font-semibold text-white">Session Certificates</p>
                      <p className="text-xs text-zinc-400">Downloadable session P&amp;L summaries</p>
                    </div>
                  </div>
                  <span className="rounded-full border border-red-500/35 bg-red-500/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-red-300">
                    Coming Soon
                  </span>
                </div>

                {ownerAccess && (
                  <a
                    href="/cb-control-10111-no-access"
                    className="flex items-center justify-between rounded-2xl border border-red-500/35 bg-[#150b0e] p-4 text-left transition hover:border-red-500/70"
                  >
                    <div className="flex items-center gap-3">
                      <span className="grid h-10 w-10 place-items-center rounded-xl bg-red-500/20 text-red-400">
                        <ShieldCheck className="h-5 w-5" />
                      </span>
                      <div>
                        <p className="text-sm font-semibold text-white">Administration Control Room</p>
                        <p className="text-xs text-zinc-400">VPS setup, members, delegation, and diagnostics</p>
                      </div>
                    </div>
                    <ChevronRight className="h-4 w-4 text-red-400" />
                  </a>
                )}
              </div>

              <ProfileCard
                preview={preview}
                user={user}
                onSaveName={onSaveName}
                onManageAccount={onManageAccount}
              />
            </div>
          )}

          {/* SUPPORT */}
          {section === "support" && <SupportCard preview={preview} onBack={() => go("settings")} />}

          <footer className="mt-10 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-5 text-[11px] text-zinc-500">
            <span>Copyright © 2026 Coyn Booster (Pty) Ltd. All rights reserved.</span>
            <span>Trading involves risk. Demo-only protection active.</span>
          </footer>
        </main>
      </div>

      {/* Persistent Mobile Bottom Navigation (METATRADER · HOME · SETTINGS) */}
      <nav
        aria-label="Mobile workspace navigation"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-red-500/25 bg-gradient-to-t from-[#16080b] via-[#0c0c10]/95 to-[#0c0c10]/90 px-4 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl md:hidden"
      >
        <div className="mx-auto grid max-w-md grid-cols-3 items-center py-2">
          <button
            type="button"
            onClick={() => go("connection")}
            className={`flex flex-col items-center gap-1 py-1 text-[10px] font-bold uppercase tracking-wider transition ${
              activeNavTab === "connection" ? "text-red-400" : "text-zinc-400 hover:text-white"
            }`}
          >
            <Database className="h-5 w-5" />
            <span>MetaTrader</span>
          </button>

          <button
            type="button"
            onClick={() => go("dashboard")}
            className="flex flex-col items-center gap-1"
          >
            <span
              className={`-mt-6 grid h-12 w-12 place-items-center rounded-full border-2 transition ${
                activeNavTab === "dashboard"
                  ? "border-red-400 bg-red-600 text-white shadow-[0_0_24px_-4px_rgba(239,68,68,0.9)]"
                  : "border-white/15 bg-[#141418] text-zinc-300"
              }`}
            >
              <Home className="h-5 w-5" />
            </span>
            <span
              className={`text-[10px] font-bold uppercase tracking-wider ${
                activeNavTab === "dashboard" ? "text-red-400" : "text-zinc-400"
              }`}
            >
              Home
            </span>
          </button>

          <button
            type="button"
            onClick={() => go("settings")}
            className={`flex flex-col items-center gap-1 py-1 text-[10px] font-bold uppercase tracking-wider transition ${
              activeNavTab === "settings" ? "text-red-400" : "text-zinc-400 hover:text-white"
            }`}
          >
            <Settings className="h-5 w-5" />
            <span>Settings</span>
          </button>
        </div>
      </nav>
    </div>
  );
}

function ProfileCard({
  preview,
  user,
  onSaveName,
  onManageAccount,
}: Pick<Props, "preview" | "user" | "onSaveName" | "onManageAccount">) {
  const [name, setName] = useState(user.displayName);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setName(user.displayName);
  }, [user.displayName]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const clean = name.trim();
    if (!clean || clean.length > 48) {
      setMessage("Enter a display name of 1–48 characters.");
      return;
    }
    setBusy(true);
    try {
      if (preview) {
        setMessage("Preview display name updated locally only.");
        return;
      }
      if (!onSaveName) throw new Error("Profile update requires configured authentication.");
      await onSaveName(clean);
      setMessage("Display name updated.");
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Profile could not be updated.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-2xl border border-white/10 bg-[#0e0e12] p-5">
      <h3 className="text-sm font-semibold text-white">Your Profile</h3>
      <p className="mt-0.5 text-xs text-zinc-400">{user.email || "Signed-in account"}</p>
      <form onSubmit={submit} className="mt-4 space-y-3">
        <label className="grid gap-1.5 text-xs font-semibold text-zinc-300">
          Display name
          <input
            value={name}
            maxLength={48}
            onChange={(e) => setName(e.target.value)}
            className="h-11 w-full rounded-xl border border-white/15 bg-black px-3.5 text-sm text-white outline-none focus:border-red-500"
          />
        </label>
        <div className="flex flex-wrap gap-2">
          <button
            type="submit"
            disabled={busy}
            className="min-h-10 rounded-xl bg-red-600 px-4 text-xs font-bold text-white transition hover:bg-red-500 disabled:opacity-50"
          >
            {busy ? "Saving..." : "Save display name"}
          </button>
          {onManageAccount && (
            <button
              type="button"
              onClick={onManageAccount}
              className="min-h-10 rounded-xl border border-white/15 px-4 text-xs font-semibold text-zinc-300 hover:text-white"
            >
              Reset password
            </button>
          )}
        </div>
        {message && (
          <p role="status" className="text-xs text-emerald-300">
            {message}
          </p>
        )}
      </form>
    </section>
  );
}

function SupportCard({ preview, onBack }: { preview: boolean; onBack: () => void }) {
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [tickets, setTickets] = useState<
    Array<{ id: string; subject: string; status: string; createdAt: string }>
  >([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (preview) return;
    memberFetch(api("/support/tickets"))
      .then((r) => (r.ok ? r.json() : { tickets: [] }))
      .then((v) => setTickets(v.tickets ?? []))
      .catch(() => {});
  }, [preview]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (preview) {
      setMessage("Preview mode: support tickets are disabled.");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const res = await memberFetch(api("/support/tickets"), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ subject: subject.trim(), message: description.trim() }),
      });
      const value = await res.json();
      if (!res.ok) throw new Error(value.error || "Ticket could not be submitted.");
      setTickets((prev) => [value.ticket, ...prev]);
      setSubject("");
      setDescription("");
      setMessage("Support ticket submitted.");
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Could not submit ticket.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4 cb-fade-in">
      <button
        type="button"
        onClick={onBack}
        className="text-xs font-semibold text-red-400 hover:text-red-300"
      >
        ← Back to Settings
      </button>
      <section className="space-y-5 rounded-2xl border border-white/10 bg-[#0e0e12] p-5">
        <div>
          <h2 className="font-display text-xl font-bold text-white">Support &amp; Help</h2>
          <p className="mt-1 text-xs text-zinc-400">
            Chat with us on Telegram for fast questions, or tap an email option below for refunds, cancellations, or billing. Never share broker passwords, API keys, or tokens.
          </p>
        </div>
        <CBSupportQuickActions />
        <div className="border-t border-white/10 pt-5">
          <p className="text-xs font-bold uppercase tracking-wider text-zinc-400">Or send an in-app support message</p>
        <form onSubmit={submit} className="mt-3 space-y-3">
          <input
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            required
            minLength={5}
            maxLength={120}
            placeholder="Subject (5–120 characters)"
            className="h-11 w-full rounded-xl border border-white/15 bg-black px-3.5 text-sm text-white outline-none focus:border-red-500"
          />
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            required
            minLength={15}
            maxLength={4000}
            rows={4}
            placeholder="Describe your setup or question..."
            className="w-full rounded-xl border border-white/15 bg-black p-3.5 text-sm text-white outline-none focus:border-red-500"
          />
          <button
            type="submit"
            disabled={busy}
            className="min-h-11 rounded-xl bg-red-600 px-5 text-xs font-bold text-white hover:bg-red-500 disabled:opacity-50"
          >
            {busy ? "Sending..." : "Submit ticket"}
          </button>
          {message && (
            <p role="status" className="text-xs text-zinc-200">
              {message}
            </p>
          )}
        </form>

        {tickets.length > 0 && (
          <div className="mt-6 space-y-2 border-t border-white/10 pt-4">
            <p className="text-xs font-bold uppercase tracking-wider text-zinc-500">Your tickets</p>
            {tickets.map((t) => (
              <div
                key={t.id}
                className="flex items-center justify-between rounded-xl border border-white/[0.08] bg-black/40 px-3.5 py-2.5 text-xs"
              >
                <span className="truncate font-medium text-white">{t.subject}</span>
                <span className="ml-2 uppercase text-zinc-400">{t.status}</span>
              </div>
            ))}
          </div>
        )}
        </div>
      </section>
    </div>
  );
}
