import { passwordConnectionIntent } from "../../lib/broker-connection-intent";
import { workerConnectionStatus } from "../../lib/vps-health";
import type { ExecutionBlock } from "../../lib/vps-start-status";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CircleHelp,
  CreditCard,
  Eye,
  Menu,
  RefreshCw,
  ShieldCheck,
  User,
  X,
  Zap,
} from "lucide-react";
import { AccountActions } from "./AccountActions";
import { CBMark } from "./shared";
import { AnimatedMascot } from "./AnimatedMascot";
import { CBSupportQuickActions } from "./SocialLinks";
import { memberFetch } from "./SiteAuth";
import type { ClientBotState } from "./CBMemberPages";
import type { WorkerCommandLog } from "./RobotLogsPanel";
import "./workspace.css";

export type WorkspaceSection =
  | "dashboard"
  | "plans"
  | "support"
  | "account"
  | "connection"
  | "scanner"
  | "bot"
  | "logs"
  | "settings"
  | "certificates";

type WorkerState = {
  online: boolean;
  serverTimeMs?: number;
  startBlock?: ExecutionBlock | null;
  worker: null | {
    account_number: string;
    server: string;
    symbol: string;
    received_at: string | null;
    report: null | {
      mt5Connected: boolean;
      localOrdersEnabled: boolean;
      capabilities?: string[];
      snapshot?: { balance:number;equity:number;currency:string;freeMargin:number;positions:unknown[] } | null;
    };
  };
  scanSession: null | {
    state: string;
    expires_at: string;
    last_reason: string | null;
  };
  commands: WorkerCommandLog[];
};

type BillingState = {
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
};

const BROKERS = ["Exness", "XM", "Deriv", "IC Markets", "FBS", "Other"] as const;
const SYMBOLS = ["XAUUSD", "BTCUSD", "EURUSD", "GBPUSD", "US30", "USTEC"] as const;
const LOT_SIZES = [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1.0] as const;

const navItems = [
  { id: "dashboard", label: "Bot", icon: Zap },
  { id: "plans", label: "Plans", icon: CreditCard },
  { id: "support", label: "Support", icon: CircleHelp },
  { id: "account", label: "Account", icon: User },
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

function normalizeSection(raw?: WorkspaceSection): "dashboard" | "plans" | "support" | "account" {
  if (raw === "plans") return "plans";
  if (raw === "support") return "support";
  if (raw === "account" || raw === "settings") return "account";
  return "dashboard";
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
  const [section, setSection] = useState<"dashboard" | "plans" | "support" | "account">(
    normalizeSection(initialSection),
  );
  const [mobileOpen, setMobileOpen] = useState(false);
  const [ownerAccess, setOwnerAccess] = useState(false);

  // Single-page MT5 form fields
  const [broker, setBroker] = useState<string>("Exness");
  const [login, setLogin] = useState<string>(account.accountNumber || "");
  const [password, setPassword] = useState<string>("");
  const [server, setServer] = useState<string>(account.server || "");
  const [symbol, setSymbol] = useState<string>(account.activeSymbol || "XAUUSD");
  const [lotSize, setLotSize] = useState<number>(account.lotSize && account.lotSize >= 0.01 ? account.lotSize : 0.01);
  const [passwordReady, setPasswordReady] = useState(false);
  const [verificationBinding, setVerificationBinding] = useState<null | { account_number: string; server: string; symbol: string }>(null);
  const [connectBusy, setConnectBusy] = useState(false);
  const [connectMsg, setConnectMsg] = useState("");
  const [showAccountInfo, setShowAccountInfo] = useState(false);
  const [switchingAccount, setSwitchingAccount] = useState(false);
  const [automaticSizing, setAutomaticSizing] = useState(true);
  const [riskModalOpen, setRiskModalOpen] = useState(false);

  // Live worker & billing state
  const [workerState, setWorkerState] = useState<WorkerState | null>(null);
  const workerRequest = useRef<number | null>(null);
  const workerInFlight = useRef(false);
  const [workerFetchError, setWorkerFetchError] = useState("");
  const [monotonicNow, setMonotonicNow] = useState(0);
  const [workerBusy, setWorkerBusy] = useState(false);
  const [workerNotice, setWorkerNotice] = useState("");
  const [clock, setClock] = useState(0);
  const [billing, setBilling] = useState<BillingState | null>(null);
  const [checkoutBusy, setCheckoutBusy] = useState<string | null>(null);
  const [checkoutError, setCheckoutError] = useState("");

  useEffect(() => {
    if (account.accountNumber) setLogin(account.accountNumber);
    if (account.server) setServer(account.server);
    if (account.activeSymbol) setSymbol(account.activeSymbol);
  }, [account.accountNumber, account.server, account.activeSymbol]);

  useEffect(() => {
    try {
      const savedLot = window.localStorage.getItem(`cb-lot-v1:${user.id}`);
      const savedSym = window.localStorage.getItem(`cb-sym-v1:${user.id}`);
      const savedBroker = window.localStorage.getItem(`cb-broker-v1:${user.id}`);
      if (savedLot && Number.isFinite(Number(savedLot)) && Number(savedLot) >= 0.01) setLotSize(Number(savedLot));
      if (savedSym) setSymbol(savedSym);
      if (savedBroker) setBroker(savedBroker);
    } catch {
      // ignore storage restrictions
    }
  }, [user.id]);

  function updateLot(next: number) {
    setLotSize(next);
    try {
      window.localStorage.setItem(`cb-lot-v1:${user.id}`, String(next));
    } catch {
      // ignore
    }
  }

  function updateSymbol(next: string) {
    setSymbol(next);
    try {
      window.localStorage.setItem(`cb-sym-v1:${user.id}`, next);
    } catch {
      // ignore
    }
  }

  function updateBroker(next: string) {
    setBroker(next);
    try {
      window.localStorage.setItem(`cb-broker-v1:${user.id}`, next);
    } catch {
      // ignore
    }
  }

  const refreshBilling = useCallback(async () => {
    if (preview) return;
    try {
      const r = await memberFetch(api("/billing/status"));
      if (r.ok) setBilling(await r.json());
    } catch {
      // non-fatal
    }
  }, [preview]);

  const refreshWorker = useCallback(async () => {
    if (preview || workerInFlight.current) return null;
    workerInFlight.current = true;
    const started = performance.now();
    try {
      const r = await memberFetch(api("/owner/vps"), { signal: AbortSignal.timeout(10000) });
      if (!r.ok) throw new Error(r.status === 403
        ? "Execution-worker status needs administrator access in this personal rollout."
        : `Worker status could not be loaded (HTTP ${r.status}). Saved account details have not been removed.`);
      const value: WorkerState = await r.json();
      workerRequest.current = started;
      setWorkerState(value);
      setMonotonicNow(performance.now());
      setWorkerFetchError("");
      return value;
    } catch (error) {
      setWorkerFetchError(error instanceof Error ? error.message : "Worker status unavailable. Try Refresh; do not replace your token.");
      return null;
    } finally { workerInFlight.current = false; }
  }, [preview]);

  useEffect(() => {
    setClock(Date.now());
    setMonotonicNow(performance.now());
    void refreshWorker();
    void refreshBilling();
    const id = window.setInterval(() => {
      setClock(Date.now());
      setMonotonicNow(performance.now());
      void refreshWorker();
    }, 5000);
    return () => window.clearInterval(id);
  }, [refreshWorker, refreshBilling]);

  useEffect(() => {
    setPassword("");
    setPasswordReady(false);
    setVerificationBinding(null);
    if (preview) return;
    let active = true;
    memberFetch(api("/account/access"))
      .then((r) => r.json())
      .then((value) => {
        if (active) setOwnerAccess(["owner", "admin"].includes(value.role));
      })
      .catch(() => {});
    memberFetch(api("/client/connection-options"))
      .then((r) => r.json())
      .then((value) => {
        if (active) {
          setPasswordReady(value.passwordVerificationConfigured === true);
          setVerificationBinding(value.verificationBinding ?? null);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [preview, user.id]);

  const connected = !preview && account.connected && account.bridgeLive;
  const w = workerState?.worker;
  const report = w?.report;
  const workerConnection = workerConnectionStatus(workerState, workerRequest.current, monotonicNow, clock, Boolean(workerFetchError));
  const workerOnline = workerConnection.online;
  const isConnected = connected || workerOnline;
  const botRunning =
    workerState?.scanSession?.state === "scanning" &&
    Date.parse(workerState.scanSession.expires_at) > (workerState.serverTimeMs === undefined ? clock : workerState.serverTimeMs + monotonicNow - (workerRequest.current ?? monotonicNow)) &&
    workerOnline;
  const workerCompatible = report?.capabilities?.includes("bounded-scan-v1") === true;
  const isRealServer = /real/i.test(server) || account.isDemo === false;

  const canStartBot =
    !preview &&
    !workerBusy &&
    !botRunning &&
    workerOnline &&
    workerCompatible &&
    Boolean(report?.localOrdersEnabled) &&
    !workerState?.startBlock &&
    lotSize >= 0.01 &&
    lotSize <= 1;

  function formatCooldown(untilIso: string | null): string | null {
    if (!untilIso) return null;
    const diff = Math.max(0, Math.floor((Date.parse(untilIso) - clock) / 1000));
    if (diff <= 0) return "Resetting now...";
    const h = Math.floor(diff / 3600);
    const m = Math.floor((diff % 3600) / 60);
    const s = diff % 60;
    return `${String(h).padStart(2, "0")}h ${String(m).padStart(2, "0")}m ${String(s).padStart(2, "0")}s`;
  }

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

  async function refreshSavedConnection() {
    if (preview) { setConnectMsg("Layout preview; no connection checked."); return; }
    setConnectBusy(true); setConnectMsg("");
    try {
      const response = await memberFetch(api("/client/state"), { signal: AbortSignal.timeout(10000) });
      if (!response.ok) throw new Error("Could not refresh saved account. No password was checked or account switched.");
      const value = await response.json();
      onStateUpdated?.(value);
      const freshWorker = await refreshWorker();
      setConnectMsg(freshWorker?.online && freshWorker.worker?.report?.mt5Connected
        ? "Existing execution worker reports MT5 connected. This refreshed status only; it did not verify a password or switch accounts."
        : value.bridgeLive ? "Account monitor connected; execution-worker connection is not confirmed. No password checked."
        : "No fresh worker report confirmed. Saved settings and tokens remain unchanged.");
    } catch (error) { setConnectMsg(error instanceof Error ? error.message : "Saved-account refresh failed."); }
    finally { setConnectBusy(false); }
  }

  async function handlePasswordVerification(event: FormEvent) {
    event.preventDefault();
    if (preview) { setPassword(""); setConnectMsg("Layout preview; no password or account was verified."); return; }
    setConnectBusy(true); setConnectMsg("");
    // Detach the input immediately. Request-scoped password is not saved in app
    // storage/logs; JS immutable strings are not a secure-erasure guarantee.
    const submittedPassword = password;
    setPassword("");
    try {
      const payload = passwordConnectionIntent({ configured: passwordReady, broker, login, password: submittedPassword, server, symbol, binding: verificationBinding });
      const response = await memberFetch(api("/client/connect"), {
        method: "POST", headers: { "content-type": "application/json" },
        signal: AbortSignal.timeout(25000), body: JSON.stringify(payload),
      });
      const value = await response.json();
      if (!response.ok || value.verified !== true) throw new Error(value.error || "Password verification was not confirmed. Existing connection unchanged.");
      setConnectMsg(`Password verified for your assigned demo account (${value.specifications?.symbol || symbol}). This does not switch the execution terminal or activate trading.`);
    } catch (error) { setConnectMsg(error instanceof Error ? error.message : "Account verification failed."); }
    finally { setPassword(""); setConnectBusy(false); }
  }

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
                requestedLots: automaticSizing ? 1 : lotSize,
                confirmDemo: true,
                sessionAndNewsReviewed: true,
              }
            : {},
        ),
      });
      const v = await r.json();
      if (!r.ok) throw new Error(v.error || "Worker request was not confirmed.");
      setWorkerNotice(v.notice || (kind === "session" ? "Bot started — analysing market." : "Bot stopped."));
      await refreshWorker();
    } catch (err) {
      setWorkerNotice(err instanceof Error ? err.message : "Worker command failed.");
      await refreshWorker();
    } finally {
      setWorkerBusy(false);
    }
  }

  async function reconcileClosedTrade() {
    const target=workerState?.startBlock?.commandId;
    if(!target || preview)return;
    setWorkerBusy(true);setWorkerNotice("");
    try {
      const response=await memberFetch(api('/owner/vps/reconcile'),{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({targetCommandId:target})});
      const value=await response.json();
      if(!response.ok)throw new Error(value.error||'Closed-trade check not confirmed.');
      setWorkerNotice(value.notice);await refreshWorker();
    }catch(error){setWorkerNotice(error instanceof Error?error.message:'Closed-trade check failed.');}
    finally{setWorkerBusy(false);}
  }

  function handleBotToggle() {
    if (workerBusy || preview) return;
    if (botRunning) {
      void triggerBot("stop");
      return;
    }
    if (workerState?.startBlock) { setWorkerNotice(workerState.startBlock.message); return; }
    if (!canStartBot) {
      setWorkerNotice(
        !workerOnline
          ? "Connect your Windows VPS worker first (wait for MT5=connected)."
          : !workerCompatible
            ? "Update outbound_worker.py on your Windows VPS to enable Start."
            : !report?.localOrdersEnabled
              ? "Start your VPS worker with -AllowOneShotDemoOrders to arm trading."
              : "Check your lot size (0.01 – 1.00) and try again.",
      );
      return;
    }
    if (!window.confirm("Start a bounded demo session after reviewing the current broker session and relevant news? It may place one qualifying order. Stop prevents new dispatch, not closure of existing positions.")) return;
    if (!automaticSizing && lotSize >= 0.1) {
      setRiskModalOpen(true);
      return;
    }
    void triggerBot("session");
  }

  const go = (next: "dashboard" | "plans" | "support" | "account") => {
    setSection(next);
    setMobileOpen(false);
    window.scrollTo({ top: 0, behavior: "auto" });
  };

  const displayedSnapshot = workerOnline ? report?.snapshot : (!w || account.accountNumber === w.account_number) && connected ? account : null;
  const money = (value: number | null) =>
    isConnected && value !== null && Number.isFinite(value)
      ? `${value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${(workerOnline ? report?.snapshot?.currency : account.currency) ?? "USD"}`
      : "—";

  return (
    <div className="cw-shell cw-theme-red">
      {/* Clean Minimal Sidebar (4 items only — zero duplicates) */}
      <aside
        className={`cw-sidebar ${mobileOpen ? "cw-sidebar-open" : ""}`}
        aria-label="Workspace navigation"
      >
        <div className="cw-brand">
          <CBMark compact />
          <div>
            <strong className="whitespace-nowrap">COYN BOOSTER</strong>
          </div>
          <button
            className="cw-mobile-close"
            aria-label="Close navigation"
            onClick={() => setMobileOpen(false)}
          >
            <X size={20} />
          </button>
        </div>

        <p className="cw-nav-label">MENU</p>
        <nav aria-label="Main navigation">
          {navItems.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              aria-current={section === id ? "page" : undefined}
              onClick={() => go(id)}
              className={section === id ? "cw-nav-active" : ""}
            >
              <Icon size={17} />
              <span>{label}</span>
            </button>
          ))}
          {ownerAccess && (
            <a href="/cb-control-10111-no-access" className="cw-secondary mt-3 text-center">
              Admin Portal
            </a>
          )}
        </nav>

        <div className="cw-sidebar-bottom">
          <div className="cw-preview-card">
            <ShieldCheck size={16} />
            <strong>{isRealServer ? "Real Server Entered" : "Demo Protected"}</strong>
            <p>Demo connection and execution are separate checks. Real-money automation remains locked.</p>
          </div>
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
            <strong className="whitespace-nowrap">COYN BOOSTER</strong>
          </div>

          <div className="cw-topbar-right">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                isConnected
                  ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                  : "border-red-500/35 bg-red-500/10 text-red-300"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  isConnected ? "bg-emerald-400" : "bg-red-400"
                }`}
              />
              {botRunning ? "BOT ON" : workerOnline ? "WORKER CONNECTED" : connected ? "MONITOR ONLY" : workerConnection.label}
            </span>
            <AccountActions preview={preview} />
          </div>
        </header>

        <main className="mx-auto w-full max-w-lg px-4 pt-5 sm:px-6 sm:pt-7" id="workspace-content">
          {preview && (
            <div className="mb-4 flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-950/25 p-3 text-xs text-red-200">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
              <p>
                <strong>Layout preview</strong> — sign in to connect your live MT5 account and run Coyn Booster.
              </p>
            </div>
          )}

          {/* SINGLE-PAGE ALL-IN-ONE BOT SCREEN */}
          {section === "dashboard" && (
            <div className="space-y-4 cb-fade-in">
              {/* Brand & Connection Banner */}
              <section className="rounded-3xl border border-red-500/30 bg-gradient-to-b from-[#17090d] via-[#0e0d11] to-[#0a0a0d] p-5 shadow-[0_24px_70px_-32px_rgba(220,38,38,0.45)]">
                <div className="flex flex-col items-center text-center">
                  <AnimatedMascot variant="workspace" />
                  <h1 className="mt-3 font-display text-xl font-black tracking-tight text-white">
                    COYN BOOSTER
                  </h1>
                  <p className="mt-0.5 text-xs text-zinc-400">
                    Smart MT5 Connector · One-Page Bot
                  </p>
                </div>

                {/* Status Bar */}
                <div className="mt-4 flex items-center justify-between rounded-2xl border border-white/10 bg-black/55 px-4 py-3">
                  <div className="flex items-center gap-2">
                    <span
                      className={`h-2.5 w-2.5 rounded-full ${
                        isConnected
                          ? "bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.85)]"
                          : "bg-red-500"
                      }`}
                    />
                    <span className="text-xs font-extrabold tracking-wide text-white">
                      {workerOnline ? "WORKER CONNECTED" : connected ? "MONITOR ONLY" : workerConnection.label}
                    </span>
                  </div>
                  <span className="font-mono text-[11px] text-zinc-400">
                    {w?.symbol || symbol} · {isRealServer ? "Real" : "Demo"}
                  </span>
                </div>

                {(w || account.accountNumber) && !switchingAccount && <div className="mt-4 rounded-2xl border border-white/10 bg-black/40 p-4">
                  <p className="text-sm font-semibold">Account ••••{(w?.account_number || account.accountNumber || '').slice(-4)} · {w?.server || account.server}</p>
                  <div className="mt-3 grid grid-cols-2 gap-3 text-xs"><p>Balance<br/><strong>{money(displayedSnapshot?.balance ?? null)}</strong></p><p>Equity<br/><strong>{money(displayedSnapshot?.equity ?? null)}</strong></p></div>
                  <button type="button" disabled={botRunning || workerBusy} className="cw-secondary cw-full mt-3" onClick={()=>{setPassword('');setSwitchingAccount(true);}}>Switch account</button>
                </div>}
                {/* Saved accounts do not repeatedly ask for broker credentials. */}
                {(!(w || account.accountNumber) || switchingAccount) && <form onSubmit={handlePasswordVerification} className="mt-4 space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <label className="grid gap-1 text-[11px] font-semibold text-zinc-300">
                      Broker
                      <select
                        value={broker}
                        onChange={(e) => updateBroker(e.target.value)}
                        className="h-11 rounded-xl border border-white/15 bg-black/80 px-3 text-sm text-white outline-none focus:border-red-500"
                      >
                        {BROKERS.map((b) => (
                          <option key={b} value={b}>
                            {b}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="grid gap-1 text-[11px] font-semibold text-zinc-300">
                      MT5 Login Number
                      <input
                        value={login}
                        required
                        pattern="[0-9]{1,20}"
                        onChange={(e) => setLogin(e.target.value)}
                        inputMode="numeric"
                        placeholder="e.g. 2709839"
                        autoComplete="off"
                        className="h-11 rounded-xl border border-white/15 bg-black/80 px-3 text-sm text-white outline-none focus:border-red-500"
                      />
                    </label>
                  </div>

                  <label className="grid gap-1 text-[11px] font-semibold text-zinc-300">
                    MT5 Password
                    <input
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                      disabled={!passwordReady || preview}
                      maxLength={128}
                      placeholder={passwordReady ? "Required for password verification" : "Verification service not configured"}
                      autoComplete="new-password"
                      className="h-11 rounded-xl border border-white/15 bg-black/80 px-3 text-sm text-white outline-none focus:border-red-500"
                    />
                  </label>

                  <label className="grid gap-1 text-[11px] font-semibold text-zinc-300">
                    Server
                    <input
                      value={server}
                      required
                      minLength={2}
                      maxLength={128}
                      onChange={(e) => setServer(e.target.value)}
                      placeholder="e.g. Exness-MT5Trial10 or Exness-MT5Real"
                      autoComplete="off"
                      className="h-11 rounded-xl border border-white/15 bg-black/80 px-3 text-sm text-white outline-none focus:border-red-500"
                    />
                  </label>

                  {/* Symbol & Lot Size side by side */}
                  <div className="grid grid-cols-2 gap-3">
                    <label className="grid gap-1 text-[11px] font-semibold text-zinc-300">
                      Symbol
                      <select
                        value={symbol}
                        disabled={botRunning}
                        onChange={(e) => updateSymbol(e.target.value)}
                        className="h-11 rounded-xl border border-white/15 bg-black/80 px-3 text-sm font-semibold text-white outline-none focus:border-red-500 disabled:opacity-50"
                      >
                        {SYMBOLS.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="grid gap-1 text-[11px] font-semibold text-zinc-300">
                      Lot Size
                      <select
                        value={String(lotSize)}
                        disabled={botRunning}
                        onChange={(e) => updateLot(Number(e.target.value))}
                        className="h-11 rounded-xl border border-white/15 bg-black/80 px-3 text-sm font-semibold text-white outline-none focus:border-red-500 disabled:opacity-50"
                      >
                        {LOT_SIZES.map((l) => (
                          <option key={l} value={String(l)}>
                            {l.toFixed(2)}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  {/* Connect / Refresh Primary Button */}
                  <button
                    type="submit"
                    disabled={connectBusy || !passwordReady || preview}
                    className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-red-600 text-xs font-extrabold uppercase tracking-wider text-white shadow-[0_10px_28px_-10px_rgba(239,68,68,0.85)] transition hover:bg-red-500 disabled:opacity-50"
                  >
                    <RefreshCw className={`h-4 w-4 ${connectBusy ? "animate-spin" : ""}`} />
                    {connectBusy ? "Checking..." : "Verify MT5 password"}
                  </button>

                  {!passwordReady && <p role="status" className="text-xs text-amber-300">Password verification for new accounts is not enabled here. Your saved MT5 connection is unchanged.</p>}
                  <details className="text-[11px] text-zinc-400"><summary>Password privacy &amp; account access</summary><p>Verification is private to your signed-in account. The app does not save the password; it passes over the secure connection to your assigned verification terminal, not other members. Another broker account needs its own isolated assignment. Verification alone does not activate trading.</p></details>
                  <button type="button" disabled={connectBusy || preview} onClick={() => void refreshSavedConnection()} className="cw-secondary cw-full">Refresh saved worker connection — no password</button>
                  {connectMsg && (
                    <p
                      role="status"
                      className="rounded-xl border border-white/10 bg-black/60 px-3 py-2 text-xs text-zinc-200"
                    >
                      {connectMsg}
                    </p>
                  )}
                  {switchingAccount && <button type="button" className="cw-secondary cw-full" onClick={()=>{setPassword('');setSwitchingAccount(false);setConnectMsg('');}}>Keep current account</button>}
                </form>}

                {/* View Account Info Toggle */}
                <button
                  type="button"
                  onClick={() => setShowAccountInfo((prev) => !prev)}
                  className="mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/[0.04] text-xs font-semibold text-zinc-200 transition hover:border-red-500/45 hover:text-white"
                >
                  <Eye className="h-4 w-4 text-red-400" />
                  View Account Info
                  {showAccountInfo ? (
                    <ChevronUp className="h-4 w-4 text-zinc-400" />
                  ) : (
                    <ChevronDown className="h-4 w-4 text-zinc-400" />
                  )}
                </button>

                {showAccountInfo && (
                  <div className="mt-3 space-y-3 rounded-2xl border border-white/10 bg-black/60 p-4">
                    <div className="grid grid-cols-2 gap-2.5">
                      {[
                        ["Balance", money(account.balance)],
                        ["Equity", money(account.equity)],
                        ["Floating P&L", money(account.floatingProfit)],
                        ["Open Trades", isConnected ? String(account.positions.length) : "—"],
                      ].map(([label, val]) => (
                        <div
                          key={label}
                          className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-2.5"
                        >
                          <p className="text-[10px] uppercase tracking-wider text-zinc-500">{label}</p>
                          <p className="mt-1 font-display text-sm font-bold text-white">{val}</p>
                        </div>
                      ))}
                    </div>
                    {account.accountNumber && (
                      <p className="font-mono text-[11px] text-zinc-400">
                        Account: ••••{account.accountNumber.slice(-4)} · {account.server || server || "Saved server"}
                      </p>
                    )}
                    {workerState?.commands && workerState.commands.length > 0 && (
                      <div className="border-t border-white/10 pt-2.5">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                          Latest Activity
                        </p>
                        <div className="mt-1.5 space-y-1">
                          {workerState.commands.slice(0, 3).map((cmd) => (
                            <div
                              key={cmd.id}
                              className="flex items-center justify-between text-[11px] text-zinc-300"
                            >
                              <span className="truncate">{cmd.kind}</span>
                              <span className="font-mono text-zinc-400">{cmd.result?.status || cmd.state}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* COYN BOOSTER BOT: ON / OFF Card (Right on the same page!) */}
                <div
                  className={`mt-4 rounded-2xl border p-4 transition ${
                    botRunning
                      ? "border-emerald-500/55 bg-emerald-950/20 shadow-[0_0_30px_-12px_rgba(16,185,129,0.55)]"
                      : "border-red-500/35 bg-black/65"
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div>
                        <p className="text-sm font-black tracking-wide text-white">
                          COYN BOOSTER BOT:{" "}
                          <span className={botRunning ? "text-emerald-400" : "text-red-400"}>
                            {botRunning ? "ON" : "OFF"}
                          </span>
                        </p>
                        <p className="text-[11px] text-zinc-400">
                          {automaticSizing ? "Automatic risk-based size" : `${lotSize.toFixed(2)} lot ceiling`} · {w?.symbol || symbol}
                        </p>
                      </div>
                    </div>

                    {billing && (
                      <button
                        type="button"
                        onClick={() => go("plans")}
                        className="rounded-full border border-white/15 bg-white/[0.04] px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-zinc-200 hover:border-red-500/45"
                      >
                        {billing.plan.tier === "pro"
                          ? "Pro"
                          : `${billing.plan.trialCreditsRemaining} Credits`}
                      </button>
                    )}
                  </div>

                  <label className="mt-4 flex items-center gap-2 text-xs text-zinc-300"><input type="checkbox" checked={automaticSizing} disabled={botRunning} onChange={e=>setAutomaticSizing(e.target.checked)}/>Automatic risk-based sizing</label>
                  <p className="mt-1 text-[11px] text-zinc-400">The worker calculates size from equity, stop distance, costs and free margin. It never increases size to force an unaffordable trade.</p>
                  {!automaticSizing && <label className="cw-field mt-3"><span>Maximum requested lot</span><select value={String(lotSize)} disabled={botRunning} onChange={e=>updateLot(Number(e.target.value))}>{LOT_SIZES.map(v=><option key={v} value={v}>{v.toFixed(2)}</option>)}</select></label>}
                  <div className="mt-4 grid grid-cols-2 gap-2"><button type="button" className="cw-primary" disabled={workerBusy || preview || botRunning || !canStartBot} onClick={handleBotToggle}>Start bot</button><button type="button" className="cw-secondary" disabled={workerBusy || preview || !w} onClick={()=>void triggerBot('stop')}>Stop bot</button></div>
                  <p className="mt-3 text-xs leading-5 text-zinc-300">
                    Start requests bounded scanning on the connected worker’s saved symbol, stopping after the first entry or rejection. Stop prevents new dispatch; it does not close an existing position.
                  </p>

                  <p
                    className={`mt-2 text-xs font-semibold ${
                      botRunning
                        ? "text-emerald-400"
                        : isConnected
                          ? "text-amber-300"
                          : "text-zinc-400"
                    }`}
                  >
                    {botRunning
                      ? `Bot is analysing ${symbol}...`
                      : !workerOnline
                        ? "Waiting for Windows VPS worker connection..."
                        : !report?.localOrdersEnabled
                          ? "Worker connected · Start with -AllowOneShotDemoOrders to arm"
                          : workerState?.startBlock ? "Start blocked — see the reason below" : "Worker connected · Toggle ON to start"}
                  </p>

                  {billing?.plan.tier === "free" && billing.plan.trialCooldownUntil && (
                    <p className="mt-2 font-mono text-[11px] font-bold text-amber-300">
                      Free Trial resets in {formatCooldown(billing.plan.trialCooldownUntil)}
                    </p>
                  )}

                  {workerFetchError && <p role="alert" className="mt-3 text-xs text-amber-300">{workerFetchError}</p>}
                  <p className="mt-2 text-xs text-zinc-400">Execution worker: {workerConnection.label}. Last report: {w?.received_at ? new Date(w.received_at).toLocaleString() : "None"}.</p>
                  {workerState?.startBlock && <div role="alert" className="mt-3 rounded-xl border border-amber-500/30 p-3 text-xs text-amber-200"><p>{workerState.startBlock.message}</p>{workerState.startBlock.order && <p>Order: {workerState.startBlock.order} · Deal: {workerState.startBlock.deal || "not reported"}</p>}<p className="break-all">Reference: {workerState.startBlock.commandId || workerState.startBlock.code}</p></div>}
                  {workerState?.startBlock?.code==='ONE_SHOT_COMPLETE' && <button type="button" disabled={workerBusy||!workerOnline||!report?.capabilities?.includes('closed-trade-v1')} className="cw-secondary cw-full mt-3" onClick={()=>void reconcileClosedTrade()}>Verify closed test in MT5 history</button>}
                  {workerState?.startBlock?.code==='ONE_SHOT_COMPLETE' && !report?.capabilities?.includes('closed-trade-v1') && <p className="mt-2 text-xs text-amber-300">Your Windows worker needs the closed-trade update to perform this check. No new key or account setup is needed.</p>}
                  {workerNotice && workerNotice !== workerState?.startBlock?.message && (
                    <p
                      role="status"
                      className="mt-3 rounded-xl border border-red-500/35 bg-red-950/35 px-3 py-2 text-xs text-red-200"
                    >
                      {workerNotice}
                    </p>
                  )}
                </div>
              </section>

              {/* Quick Admin Shortcut for Owners */}
              {ownerAccess && (
                <a
                  href="/cb-control-10111-no-access"
                  className="flex items-center justify-between rounded-2xl border border-red-500/30 bg-[#140a0d] px-4 py-3 text-xs font-semibold text-zinc-200 transition hover:border-red-500/60 hover:text-white"
                >
                  <span className="flex items-center gap-2">
                    <ShieldCheck className="h-4 w-4 text-red-400" />
                    Admin Portal · VPS Tokens, Users &amp; Site Controls
                  </span>
                  <span className="text-red-400">Open →</span>
                </a>
              )}
            </div>
          )}

          {/* PLANS & BILLING */}
          {section === "plans" && (
            <div className="space-y-4 cb-fade-in">
              <section className="rounded-2xl border border-white/10 bg-[#0e0e12] p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-display text-xl font-bold text-white">Plans &amp; Free Trial</h2>
                  {billing && (
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                        billing.plan.tier === "pro"
                          ? "border border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                          : "border border-red-500/40 bg-red-500/15 text-red-300"
                      }`}
                    >
                      {billing.plan.tier === "pro"
                        ? "Pro Active"
                        : `${billing.plan.trialCreditsRemaining} / ${billing.plan.trialCreditsTotal} Credits`}
                    </span>
                  )}
                </div>

                {billing ? (
                  <>
                    <p className="mt-2 text-xs leading-5 text-zinc-400">
                      {billing.plan.tier === "pro"
                        ? "Unlimited Coyn Booster sessions with no 5-hour cooldown."
                        : `100 Free Trial credits (${billing.controls.freeTrialMinutes}m cumulative runtime) reset automatically every ${billing.controls.freeTrialCooldownHours}h. Upgrade anytime below — charged in ZAR via Paystack.`}
                    </p>
                    {billing.plan.tier === "free" && billing.plan.trialCooldownUntil && (
                      <p className="mt-2 inline-block rounded-full border border-amber-500/40 bg-amber-500/15 px-3 py-1 font-mono text-xs font-bold text-amber-200">
                        Resets in {formatCooldown(billing.plan.trialCooldownUntil)}
                      </p>
                    )}

                    {billing.controls.subscriptionsPaused ? (
                      <p className="mt-4 rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5 text-xs text-zinc-400">
                        Subscriptions are temporarily paused by the administrator.
                      </p>
                    ) : (
                      <div className="mt-4 grid gap-3">
                        {billing.plans.map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            disabled={checkoutBusy !== null}
                            onClick={() => void startProCheckout(p.id)}
                            className={`flex items-center justify-between rounded-2xl border p-4 text-left transition disabled:opacity-50 ${
                              p.popular
                                ? "border-red-500/60 bg-gradient-to-r from-red-600/20 to-black/70 hover:border-red-400"
                                : "border-white/15 bg-black/50 hover:border-red-500/45"
                            }`}
                          >
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="text-sm font-black uppercase tracking-wider text-white">
                                  {p.name}
                                </span>
                                <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-zinc-300">
                                  {p.durationLabel}
                                </span>
                              </div>
                              <p className="mt-1 font-display text-lg font-bold text-white">
                                R{p.priceZar.toLocaleString()}{" "}
                                <span className="text-xs font-normal text-zinc-400">(~${p.priceUsd})</span>
                              </p>
                            </div>
                            <span className="rounded-xl bg-red-600 px-3.5 py-2 text-xs font-bold text-white">
                              {checkoutBusy === p.id ? "Opening..." : "Pay ZAR →"}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                    {checkoutError && (
                      <p role="alert" className="mt-3 text-xs text-red-300">
                        {checkoutError}
                      </p>
                    )}
                  </>
                ) : (
                  <p className="mt-3 text-xs text-zinc-400">
                    Sign in to view your Free Trial credits and Paystack ZAR plans (LITE R1,000 · PRO R2,500 · UNLIMITED R10,000).
                  </p>
                )}
              </section>
            </div>
          )}

          {/* SUPPORT */}
          {section === "support" && <SupportCard preview={preview} onBack={() => go("dashboard")} />}

          {/* ACCOUNT */}
          {section === "account" && (
            <div className="space-y-4 cb-fade-in">
              <ProfileCard
                preview={preview}
                user={user}
                onSaveName={onSaveName}
                onManageAccount={onManageAccount}
              />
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
                      <p className="text-sm font-semibold text-white">Admin Portal</p>
                      <p className="text-xs text-zinc-400">VPS tokens, members &amp; website controls</p>
                    </div>
                  </div>
                  <span className="text-xs font-bold text-red-400">Open →</span>
                </a>
              )}
            </div>
          )}

          <footer className="mt-8 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-4 text-[11px] text-zinc-500">
            <span>Copyright © 2026 Coyn Booster (Pty) Ltd. All rights reserved.</span>
            <span>Trading involves risk.</span>
          </footer>
        </main>
      </div>

      {/* High-Risk Lot Size Warning Modal */}
      {riskModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="risk-modal-title"
          className="fixed inset-0 z-50 grid place-items-center bg-black/80 px-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-sm rounded-3xl border border-red-500/45 bg-[#120a0c] p-6 shadow-2xl">
            <div className="flex items-center gap-2.5 text-red-400">
              <AlertTriangle className="h-5 w-5 shrink-0" />
              <h2 id="risk-modal-title" className="font-display text-base font-bold text-white">
                High Lot Size Risk Warning
              </h2>
            </div>
            <p className="mt-3 text-xs leading-5 text-zinc-300">
              You selected <strong>{lotSize.toFixed(2)} lots</strong> on <strong>{symbol}</strong>. Larger lot sizes increase drawdown and potential losses quickly. Do you accept this risk?
            </p>
            <div className="mt-5 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setRiskModalOpen(false)}
                className="h-11 rounded-xl border border-white/15 bg-white/[0.04] text-xs font-bold text-zinc-200 hover:text-white"
              >
                Decline
              </button>
              <button
                type="button"
                onClick={() => {
                  setRiskModalOpen(false);
                  void triggerBot("session");
                }}
                className="h-11 rounded-xl bg-red-600 text-xs font-extrabold text-white hover:bg-red-500"
              >
                Accept &amp; Start
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Clean 3-Item Mobile Bottom Bar (BOT · PLANS · ACCOUNT) */}
      <nav
        aria-label="Mobile workspace navigation"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-red-500/25 bg-[#0c0c10]/95 px-4 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl md:hidden"
      >
        <div className="mx-auto grid max-w-md grid-cols-3 items-center py-2">
          <button
            type="button"
            onClick={() => go("plans")}
            className={`flex flex-col items-center gap-1 py-1 text-[10px] font-bold uppercase tracking-wider transition ${
              section === "plans" ? "text-red-400" : "text-zinc-400 hover:text-white"
            }`}
          >
            <CreditCard className="h-5 w-5" />
            <span>Plans</span>
          </button>

          <button
            type="button"
            onClick={() => go("dashboard")}
            className="flex flex-col items-center gap-1"
          >
            <span
              className={`-mt-6 grid h-12 w-12 place-items-center rounded-full border-2 transition ${
                section === "dashboard"
                  ? "border-red-400 bg-red-600 text-white shadow-[0_0_24px_-4px_rgba(239,68,68,0.9)]"
                  : "border-white/15 bg-[#141418] text-zinc-300"
              }`}
            >
              <Zap className="h-5 w-5" />
            </span>
            <span
              className={`text-[10px] font-bold uppercase tracking-wider ${
                section === "dashboard" ? "text-red-400" : "text-zinc-400"
              }`}
            >
              Bot
            </span>
          </button>

          <button
            type="button"
            onClick={() => go("account")}
            className={`flex flex-col items-center gap-1 py-1 text-[10px] font-bold uppercase tracking-wider transition ${
              section === "account" || section === "support"
                ? "text-red-400"
                : "text-zinc-400 hover:text-white"
            }`}
          >
            <User className="h-5 w-5" />
            <span>Account</span>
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
      <h3 className="text-sm font-semibold text-white">Your Account</h3>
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
          <p role="status" className="flex items-center gap-1.5 text-xs text-emerald-300">
            <CheckCircle2 className="h-3.5 w-3.5" />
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
        ← Back to Bot
      </button>
      <section className="space-y-5 rounded-2xl border border-white/10 bg-[#0e0e12] p-5">
        <div>
          <h2 className="font-display text-xl font-bold text-white">Support &amp; Help</h2>
          <p className="mt-1 text-xs text-zinc-400">
            Chat with us on Telegram for fast help, or send an email below for billing or account questions. Never share broker passwords or private tokens.
          </p>
        </div>
        <CBSupportQuickActions />
        <div className="border-t border-white/10 pt-5">
          <p className="text-xs font-bold uppercase tracking-wider text-zinc-400">
            Or send an in-app support message
          </p>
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
