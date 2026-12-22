import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  RefreshCw,
  Search,
  Server,
  ShieldCheck,
  Sparkles,
  Wifi,
  WifiOff,
} from "lucide-react";
import { memberFetch } from "./SiteAuth";
import { connectionFeedback } from "@/lib/connection-status";
import {
  BROKER_OPTIONS,
  EXNESS_MT5_REFERENCE_SERVERS,
  filterExnessServers,
} from "@/lib/exness-servers";
import type { ClientBotState } from "./CBMemberPages";

type Props = {
  connected: boolean;
  account: ClientBotState;
  preview: boolean;
  admin: boolean;
  selectedRobotName: string;
  onStateUpdated?: (state: ClientBotState) => void;
  onVerifiedNavigateHome: () => void;
};

function ExnessLogoMark() {
  return (
    <span
      className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-amber-400/35 bg-[#FFCF01] font-display text-lg font-black tracking-tighter text-black shadow-[0_0_20px_-6px_rgba(255,207,1,0.6)]"
      aria-hidden="true"
    >
      ex
    </span>
  );
}

export function ExnessConnectionFlow({
  connected,
  account,
  preview,
  admin,
  selectedRobotName,
  onStateUpdated,
  onVerifiedNavigateHome,
}: Props) {
  const [selectedBroker, setSelectedBroker] = useState<"exness">("exness");
  const [platform, setPlatform] = useState<"MT5" | "MT4">("MT5");
  const [accountType, setAccountType] = useState<"demo" | "real">("demo");

  // Server selection — NEVER auto-select the first server
  const [serverQuery, setServerQuery] = useState("");
  const [selectedServer, setSelectedServer] = useState(account.server || "");
  const [customServerMode, setCustomServerMode] = useState(false);
  const [customServerInput, setCustomServerInput] = useState("");

  // Credentials
  const [login, setLogin] = useState(account.accountNumber || "");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [symbol, setSymbol] = useState(account.activeSymbol || "XAUUSD");

  // Backend state
  const [passwordReady, setPasswordReady] = useState(false);
  const [checkingOptions, setCheckingOptions] = useState(!preview);
  const [busy, setBusy] = useState(false);
  const [checkingLive, setCheckingLive] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: "success" | "error" | "info"; text: string } | null>(null);

  useEffect(() => {
    setLogin(account.accountNumber || "");
    if (account.server) {
      setSelectedServer(account.server);
      const isListed = (EXNESS_MT5_REFERENCE_SERVERS as readonly string[]).includes(account.server);
      if (!isListed) {
        setCustomServerMode(true);
        setCustomServerInput(account.server);
      }
    }
    setSymbol(account.activeSymbol || "XAUUSD");
    setPassword("");
  }, [account.accountNumber, account.server, account.activeSymbol]);

  useEffect(() => {
    if (preview) {
      setCheckingOptions(false);
      return;
    }
    let active = true;
    setCheckingOptions(true);
    memberFetch("/api/cb/client/connection-options")
      .then(async (res) => {
        const value = await res.json();
        if (active) setPasswordReady(res.ok && value.passwordVerificationConfigured === true);
      })
      .catch(() => {
        if (active) setPasswordReady(false);
      })
      .finally(() => {
        if (active) setCheckingOptions(false);
      });
    return () => {
      active = false;
    };
  }, [preview]);

  const filteredServers = useMemo(() => filterExnessServers(serverQuery), [serverQuery]);
  const effectiveServer = (customServerMode ? customServerInput : selectedServer).trim();

  async function checkExistingConnection() {
    if (preview) {
      setFeedback({ tone: "info", text: "Preview mode only: no live MT5 account was checked." });
      return;
    }
    setCheckingLive(true);
    setFeedback(null);
    try {
      const response = await memberFetch("/api/cb/client/state", {
        signal: AbortSignal.timeout(10000),
      });
      const data = (await response.json()) as ClientBotState;
      if (!response.ok) throw new Error((data as unknown as { error?: string }).error || "Connection check failed.");
      onStateUpdated?.(data);
      const msg = connectionFeedback(data);
      if (data.connected && data.bridgeLive) {
        setFeedback({ tone: "success", text: `${msg} Taking you to ${selectedRobotName}...` });
        window.setTimeout(() => onVerifiedNavigateHome(), 650);
      } else {
        setFeedback({ tone: "info", text: msg });
      }
    } catch (err) {
      setFeedback({
        tone: "error",
        text: err instanceof Error && err.name !== "TimeoutError"
          ? err.message
          : "Connection check timed out. Your saved setup has not changed.",
      });
    } finally {
      setCheckingLive(false);
    }
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setFeedback(null);

    if (accountType === "real") {
      setFeedback({
        tone: "error",
        text: "Real-money automation is locked until demo execution passes validation. Switch to Demo to verify.",
      });
      return;
    }
    if (!effectiveServer) {
      setFeedback({
        tone: "error",
        text: "Select your exact Exness MT5 server from the list or enter your custom exact server name.",
      });
      return;
    }
    if (!/^[0-9]{1,20}$/.test(login.trim())) {
      setFeedback({
        tone: "error",
        text: "Enter a valid numeric MT5 account login number.",
      });
      return;
    }
    if (preview) {
      setFeedback({
        tone: "info",
        text: "Preview mode: credentials are never submitted here. Sign in to verify against your live backend.",
      });
      return;
    }

    setBusy(true);
    try {
      const response = await memberFetch("/api/cb/client/connect", {
        method: "POST",
        headers: { "content-type": "application/json" },
        signal: AbortSignal.timeout(25000),
        body: JSON.stringify({
          broker: selectedBroker,
          accountId: login.trim(),
          password,
          server: effectiveServer,
          symbol: symbol.trim(),
          accountMode: "demo",
        }),
      });
      const value = await response.json();
      if (!response.ok || value.verified !== true) {
        throw new Error(value.error || "Account verification was not confirmed by the MT5 service.");
      }

      // Refresh saved state and navigate directly to the selected robot's dashboard
      try {
        const stateRes = await memberFetch("/api/cb/client/state", { signal: AbortSignal.timeout(10000) });
        if (stateRes.ok) onStateUpdated?.(await stateRes.json());
      } catch {
        // State polling will pick it up on the dashboard
      }

      setFeedback({
        tone: "success",
        text: `Exness Demo verified (${value.specifications.symbol} · 1:${value.specifications.leverage}). Opening ${selectedRobotName} dashboard...`,
      });
      window.setTimeout(() => onVerifiedNavigateHome(), 700);
    } catch (err) {
      setFeedback({
        tone: "error",
        text:
          err instanceof Error && err.name !== "TimeoutError"
            ? err.message
            : "Verification timed out. Check your Windows MT5 worker and exact server details.",
      });
    } finally {
      setPassword("");
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6 cb-fade-in">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-red-400">
            MetaTrader Connection
          </p>
          <h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-white">
            Connect your account.
          </h2>
          <p className="mt-1 text-xs leading-5 text-zinc-400">
            Select Exness, choose your exact MT5 server, and verify to jump straight to {selectedRobotName}.
          </p>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold ${
            connected
              ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
              : "border-red-500/35 bg-red-500/10 text-red-300"
          }`}
        >
          {connected ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
          {connected ? "MT5 Connected" : account.accountNumber ? "Saved · Offline" : "Not Connected"}
        </span>
      </div>

      {/* Existing Bound MT5 Quick Check Card */}
      <section className="rounded-2xl border border-white/10 bg-[#101014] p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-semibold text-white">
              {account.accountNumber
                ? `Saved Exness binding: ••••${account.accountNumber.slice(-4)} · ${account.server || "Server saved"} · ${account.activeSymbol}`
                : "Already running the Windows MT5 worker?"}
            </p>
            <p className="mt-1 text-xs text-zinc-400">
              {connected
                ? "Your Windows MT5 worker is sending fresh reports. No password re-entry needed."
                : "Check your existing MT5 worker status without rotating tokens or re-entering a password."}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void checkExistingConnection()}
              disabled={checkingLive}
              className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-red-500/35 bg-red-500/10 px-4 py-2 text-xs font-semibold text-red-200 transition hover:border-red-500/60 hover:bg-red-500/20 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${checkingLive ? "animate-spin" : ""}`} />
              {checkingLive ? "Checking..." : "Check MT5 status"}
            </button>
            {connected && (
              <button
                type="button"
                onClick={onVerifiedNavigateHome}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-red-600 px-4 py-2 text-xs font-bold text-white transition hover:bg-red-500"
              >
                Open Robot Dashboard
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
        {admin && (
          <div className="mt-3 border-t border-white/10 pt-3">
            <Link
              to="/cb-control-10111-no-access"
              className="text-xs font-semibold text-red-400 hover:text-red-300"
            >
              Administration · VPS worker &amp; monitor token setup →
            </Link>
          </div>
        )}
      </section>

      {/* Step 1: Broker Selection — Exness First */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold uppercase tracking-[0.16em] text-zinc-400">
            1. Select Broker
          </h3>
          <span className="text-[11px] font-medium text-red-400">Exness supported first</span>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          {BROKER_OPTIONS.map((broker) => {
            const active = broker.supported && selectedBroker === broker.id;
            return (
              <button
                key={broker.id}
                type="button"
                disabled={!broker.supported}
                onClick={() => broker.supported && setSelectedBroker("exness")}
                data-testid={`broker-card-${broker.id}`}
                className={`group relative flex items-center gap-3.5 rounded-2xl border p-4 text-left transition-all duration-200 ${
                  active
                    ? "border-red-500/70 bg-gradient-to-br from-[#1b0e11] to-[#0f0f13] shadow-[0_0_28px_-10px_rgba(239,68,68,0.55)]"
                    : broker.supported
                      ? "border-white/10 bg-[#101014] hover:border-red-500/40"
                      : "cursor-not-allowed border-white/[0.06] bg-[#0b0b0e] opacity-55"
                }`}
              >
                {broker.id === "exness" ? (
                  <ExnessLogoMark />
                ) : (
                  <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-white/10 bg-white/[0.04] font-display text-sm font-bold text-zinc-400">
                    {broker.name.slice(0, 2).toUpperCase()}
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-display text-base font-bold text-white">
                      {broker.name}
                    </span>
                    {broker.supported ? (
                      <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                        Supported
                      </span>
                    ) : (
                      <span className="rounded-full border border-white/10 bg-white/[0.05] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                        Coming Soon
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 truncate text-xs text-zinc-400">{broker.tagline}</p>
                </div>
                {active && (
                  <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-red-600 text-white">
                    <Check className="h-3.5 w-3.5" />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </section>

      {/* Step 2: Platform, Account Type & Exact Exness MT5 Server */}
      <form onSubmit={handleSubmit} className="space-y-5 rounded-2xl border border-red-500/20 bg-[#0d0d11] p-4 sm:p-6">
        {/* Platform Toggle */}
        <div className="space-y-2">
          <label className="block text-xs font-semibold text-zinc-300">Platform</label>
          <div className="grid grid-cols-2 gap-2 rounded-2xl border border-white/10 bg-black/60 p-1.5">
            <button
              type="button"
              onClick={() => setPlatform("MT5")}
              className={`min-h-11 rounded-xl text-sm font-bold transition ${
                platform === "MT5"
                  ? "bg-red-600 text-white shadow-[0_0_20px_-6px_rgba(239,68,68,0.8)]"
                  : "text-zinc-400 hover:text-white"
              }`}
            >
              MT5 · Supported
            </button>
            <button
              type="button"
              disabled
              className="min-h-11 cursor-not-allowed rounded-xl text-sm font-semibold text-zinc-500"
              title="MT4 is not supported for Exness MT5 worker execution"
            >
              MT4 · Coming Soon
            </button>
          </div>
        </div>

        {/* Account Type */}
        <div className="space-y-2">
          <label className="block text-xs font-semibold text-zinc-300">Account Type</label>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setAccountType("demo")}
              className={`flex min-h-11 items-center justify-center gap-2 rounded-xl border text-xs font-bold transition ${
                accountType === "demo"
                  ? "border-red-500/60 bg-red-500/15 text-white"
                  : "border-white/10 bg-black/40 text-zinc-400"
              }`}
            >
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
              Demo Account
            </button>
            <button
              type="button"
              disabled
              className="flex min-h-11 cursor-not-allowed items-center justify-center gap-2 rounded-xl border border-white/[0.07] bg-black/30 text-xs font-semibold text-zinc-500"
              title="Real-money automation remains locked until demo validation is complete"
            >
              <Lock className="h-3.5 w-3.5" />
              Real · Locked
            </button>
          </div>
        </div>

        {/* Searchable Exness MT5 Server Selection */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="exness-server-search" className="text-xs font-semibold text-zinc-300">
              Exness MT5 Server Name
            </label>
            <button
              type="button"
              onClick={() => {
                setCustomServerMode((v) => !v);
                if (!customServerMode && selectedServer) setCustomServerInput(selectedServer);
              }}
              className="text-xs font-semibold text-red-400 hover:text-red-300"
            >
              {customServerMode ? "Choose from server list" : "Enter custom exact server"}
            </button>
          </div>

          {customServerMode ? (
            <div className="space-y-2">
              <div className="relative flex items-center">
                <Server className="pointer-events-none absolute left-3.5 h-4 w-4 text-zinc-500" />
                <input
                  id="exness-custom-server"
                  type="text"
                  value={customServerInput}
                  onChange={(e) => setCustomServerInput(e.target.value)}
                  placeholder="Exact server from MT5 (e.g. Exness-MT5Trial8 or Exness-MT5Real2)"
                  maxLength={128}
                  autoComplete="off"
                  className="h-12 w-full rounded-xl border border-white/15 bg-black pl-10 pr-4 text-sm text-white outline-none transition focus:border-red-500"
                />
              </div>
              <p className="text-[11px] text-zinc-500">
                Enter the exact spelling shown in your Exness account or MT5 terminal (including Trial/Demo servers).
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="relative flex items-center">
                <Search className="pointer-events-none absolute left-3.5 h-4 w-4 text-zinc-500" />
                <input
                  id="exness-server-search"
                  type="search"
                  value={serverQuery}
                  onChange={(e) => setServerQuery(e.target.value)}
                  placeholder="Search Exness MT5 servers (e.g. Exness-MT5Real12)..."
                  className="h-11 w-full rounded-xl border border-white/15 bg-black pl-10 pr-4 text-sm text-white outline-none transition focus:border-red-500"
                />
              </div>

              {filteredServers.length === 0 ? (
                <div className="rounded-xl border border-dashed border-white/15 bg-black/40 p-4 text-center">
                  <p className="text-xs font-medium text-zinc-300">
                    No listed server matches "{serverQuery}".
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setCustomServerMode(true);
                      setCustomServerInput(serverQuery.trim());
                    }}
                    className="mt-2 text-xs font-semibold text-red-400 hover:text-red-300"
                  >
                    Use "{serverQuery.trim()}" as exact custom server →
                  </button>
                </div>
              ) : (
                <div
                  role="listbox"
                  aria-label="Exness MT5 servers"
                  className="grid max-h-56 grid-cols-2 gap-2 overflow-y-auto rounded-xl border border-white/10 bg-black/50 p-2 sm:grid-cols-3"
                >
                  {filteredServers.map((srv) => {
                    const isSelected = selectedServer === srv;
                    return (
                      <button
                        key={srv}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        onClick={() => setSelectedServer(srv)}
                        className={`flex min-h-11 items-center justify-between gap-1.5 rounded-xl border px-3 py-2 text-left font-mono text-xs transition ${
                          isSelected
                            ? "border-red-500 bg-red-600/20 font-semibold text-white shadow-[0_0_16px_-6px_rgba(239,68,68,0.8)]"
                            : "border-white/[0.08] bg-[#121216] text-zinc-300 hover:border-red-500/40 hover:text-white"
                        }`}
                      >
                        <span className="truncate">{srv}</span>
                        {isSelected && <Check className="h-3.5 w-3.5 shrink-0 text-red-400" />}
                      </button>
                    );
                  })}
                </div>
              )}

              <p className="text-[11px] text-zinc-500">
                {selectedServer ? (
                  <>
                    Selected server: <span className="font-mono text-white">{selectedServer}</span> (verified only after connecting)
                  </>
                ) : (
                  "No server selected yet. Pick your exact server above or switch to custom entry for Trial/Demo servers."
                )}
              </p>
            </div>
          )}
        </div>

        {/* Account ID, Password, Trading Symbol */}
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="grid gap-1.5 text-xs font-semibold text-zinc-300">
            Account ID (Login Number)
            <input
              type="text"
              inputMode="numeric"
              pattern="[0-9]{1,20}"
              required
              value={login}
              onChange={(e) => setLogin(e.target.value)}
              placeholder="Enter your MT5 account number"
              autoComplete="off"
              className="h-12 w-full rounded-xl border border-white/15 bg-black px-3.5 text-sm text-white outline-none transition focus:border-red-500"
            />
          </label>

          <label className="grid gap-1.5 text-xs font-semibold text-zinc-300">
            Broker Trading Symbol
            <input
              type="text"
              required
              maxLength={32}
              value={symbol}
              onChange={(e) => setSymbol(e.target.value)}
              placeholder="e.g. XAUUSD, XAUUSDm, BTCUSDm"
              autoComplete="off"
              className="h-12 w-full rounded-xl border border-white/15 bg-black px-3.5 font-mono text-sm text-white outline-none transition focus:border-red-500"
            />
          </label>
        </div>

        <label className="grid gap-1.5 text-xs font-semibold text-zinc-300">
          MT5 Password
          <span className="relative flex items-center">
            <input
              type={showPassword ? "text" : "password"}
              required
              maxLength={128}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={
                passwordReady
                  ? "Enter your MT5 demo password"
                  : "Windows verification bridge not configured"
              }
              autoComplete="off"
              disabled={!passwordReady && !preview}
              className="h-12 w-full rounded-xl border border-white/15 bg-black pl-3.5 pr-11 text-sm text-white outline-none transition focus:border-red-500 disabled:opacity-50"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              className="absolute right-3 text-zinc-400 hover:text-white"
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </span>
        </label>

        {!checkingOptions && !passwordReady && (
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-950/20 p-3.5 text-xs leading-5 text-amber-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <span>
              Direct password login is currently unavailable because the Windows password-verification bridge is not configured on this host. Your existing outbound MT5 worker token remains preserved—use <strong>Check MT5 status</strong> above.
            </span>
          </div>
        )}

        {feedback && (
          <div
            role="status"
            className={`flex items-start gap-2.5 rounded-xl border p-3.5 text-xs leading-5 ${
              feedback.tone === "success"
                ? "border-emerald-500/40 bg-emerald-950/30 text-emerald-200"
                : feedback.tone === "error"
                  ? "border-red-500/40 bg-red-950/35 text-red-200"
                  : "border-white/15 bg-white/[0.04] text-zinc-200"
            }`}
          >
            {feedback.tone === "success" ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
            ) : (
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
            )}
            <span>{feedback.text}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={busy || (!passwordReady && !preview) || !effectiveServer}
          className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-red-600 px-5 py-3 text-sm font-bold text-white shadow-[0_0_28px_-6px_rgba(239,68,68,0.75)] transition hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-45"
        >
          {busy ? "Verifying Exness MT5 Account..." : "Verify & Connect Account"}
          <ArrowRight className="h-4 w-4" />
        </button>

        <p className="text-center text-[11px] text-zinc-500">
          Passwords are never stored in browser storage, frontend logs, or public responses.
        </p>
      </form>
    </div>
  );
}
