import { useEffect, useState } from "react";
import { memberFetch } from "./SiteAuth";
import {
  BABYPIPS_DISPLAY_SESSIONS,
  formatBabyPipsSessionHours,
  HOME_TIMEZONES,
  type BabyPipsSessionId,
} from "../../lib/babypips-timezones";

type EngineConfig = {
  readOnlyKeyConfigured: boolean;
  tradingKeyConfigured: boolean;
  webhookSecretConfigured: boolean;
  accountBindingConfigured: boolean;
  demoOnly: true;
  symbols: string[];
  autonomousExecutionReady: boolean;
  blockers: string[];
};

type EngineSession = {
  running: boolean;
  killSwitchActive: boolean;
  unknownReconcileRequired: boolean;
  riskMode: "LOW_RISK" | "HIGH_RISK_BASKET";
  symbol: string;
  maxLotSize: number;
  profitTargetUsd: number;
  timezone: string;
  trade24Hours: boolean;
  enabledSessions: BabyPipsSessionId[];
  profitLockRatio: number;
  dailyMaxDrawdownPct: number;
  startingBalance: number;
  highWaterMark: number;
  protectedProfitFloor: number;
  dailyLockedUntilUtcDay: string | null;
  windowsWorkerStoppedAck: boolean;
  brokerDemoAcceptedAt: string | null;
  brokerDemoAcceptanceSummary: string | null;
  lastReconciledAt: string | null;
  lastCycleAt: string | null;
  lastSignalSummary: string | null;
  lastReason: string | null;
};

type LeaseStatus = {
  workerId: string | null;
  active: boolean;
  leaseExpiresAt: string | null;
  heartbeatAt: string | null;
  lastCycleSummary: string | null;
};

type ReconciledAccount = {
  login: string;
  server: string;
  broker: string;
  currency: string;
  balance: number;
  equity: number;
  margin: number;
  freeMargin: number;
};

type ReconciledPosition = {
  id: string;
  symbol: string;
  type: string;
  volume: number;
  openPrice: number;
  currentPrice: number;
  stopLoss: number | null;
  takeProfit: number | null;
  profit: number;
};

type EngineEvent = {
  id: string;
  source: string;
  eventType: string;
  message: string;
  createdAt: string;
};

export function TickwireDemoExecutionPanel({ preview = false }: { preview?: boolean }) {
  const [config, setConfig] = useState<EngineConfig | null>(null);
  const [session, setSession] = useState<EngineSession | null>(null);
  const [lease, setLease] = useState<LeaseStatus | null>(null);
  const [account, setAccount] = useState<ReconciledAccount | null>(null);
  const [positions, setPositions] = useState<ReconciledPosition[]>([]);
  const [pendingOrders, setPendingOrders] = useState<number>(0);
  const [events, setEvents] = useState<EngineEvent[]>([]);
  const [acceptanceSteps, setAcceptanceSteps] = useState<string[]>([]);

  const [symbol, setSymbol] = useState("XAUUSD");
  const [riskMode, setRiskMode] = useState<"LOW_RISK" | "HIGH_RISK_BASKET">("LOW_RISK");
  const [maxLotSize, setMaxLotSize] = useState("0.01");
  const [profitTargetUsd, setProfitTargetUsd] = useState("0");
  const [timezone, setTimezone] = useState("Africa/Johannesburg");
  const [trade24Hours, setTrade24Hours] = useState(false);
  const [enabledSessions, setEnabledSessions] = useState<BabyPipsSessionId[]>(["LONDON", "NEW_YORK"]);
  const [windowsStoppedAck, setWindowsStoppedAck] = useState(false);

  const [busy, setBusy] = useState(false);
  const [busyLabel, setBusyLabel] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  async function refresh() {
    if (preview) return;
    try {
      const res = await memberFetch("/api/cb/owner/tickwire-engine");
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not load Tickwire demo engine state.");
      setConfig(data.config);
      setSession(data.session ?? null);
      setLease(data.lease ?? null);
      setEvents(Array.isArray(data.events) ? data.events : []);
      if (data.session?.symbol) setSymbol(data.session.symbol);
      else if (data.config?.symbols?.[0]) setSymbol(data.config.symbols[0]);
      if (data.session?.riskMode) setRiskMode(data.session.riskMode);
      if (data.session?.maxLotSize) setMaxLotSize(String(data.session.maxLotSize));
      if (typeof data.session?.profitTargetUsd === "number") setProfitTargetUsd(String(data.session.profitTargetUsd));
      if (typeof data.session?.timezone === "string" && data.session.timezone) setTimezone(data.session.timezone);
      if (typeof data.session?.trade24Hours === "boolean") setTrade24Hours(data.session.trade24Hours);
      if (Array.isArray(data.session?.enabledSessions)) setEnabledSessions(data.session.enabledSessions);
      if (data.session?.windowsWorkerStoppedAck) setWindowsStoppedAck(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load Tickwire demo engine state.");
    }
  }

  useEffect(() => {
    void refresh();
  }, [preview]);

  // Keep status fresh every 15s while the Render worker is running (never modifies user settings)
  useEffect(() => {
    if (preview || !session?.running) return;
    const timer = setInterval(() => {
      void refresh();
    }, 15_000);
    return () => clearInterval(timer);
  }, [preview, session?.running]);

  async function savePreferences(next: {
    symbol?: string;
    riskMode?: "LOW_RISK" | "HIGH_RISK_BASKET";
    maxLotSize?: number;
    profitTargetUsd?: number;
    timezone?: string;
    trade24Hours?: boolean;
    enabledSessions?: BabyPipsSessionId[];
    windowsWorkerStoppedAck?: boolean;
  }) {
    if (preview) return;
    try {
      const res = await memberFetch("/api/cb/owner/tickwire-engine/preferences", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(next),
      });
      const data = await res.json();
      if (res.ok && data.session) setSession(data.session);
    } catch {
      // Keep local selection; next Start or refresh will sync
    }
  }

  async function callAction(
    endpoint: string,
    label: string,
    body: Record<string, unknown>,
    successMsg: string,
  ) {
    if (preview || busy) return;
    setBusy(true);
    setBusyLabel(label);
    setError("");
    setNotice("");
    try {
      const res = await memberFetch(endpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (Array.isArray(data.steps)) setAcceptanceSteps(data.steps);
      if (!res.ok) throw new Error(data.error || "Action blocked.");
      if (data.session) setSession(data.session);
      if (data.lease) setLease(data.lease);
      if (data.account) setAccount(data.account);
      if (Array.isArray(data.positions)) setPositions(data.positions);
      if (typeof data.pendingOrderCount === "number") setPendingOrders(data.pendingOrderCount);
      setNotice(data.message || data.firstCycle?.summary || data.session?.lastReason || successMsg);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed.");
    } finally {
      setBusy(false);
      setBusyLabel("");
    }
  }

  const badge = (ok: boolean, label: string, offText = "Not set") => (
    <span
      className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
        ok
          ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
          : "border-amber-500/40 bg-amber-500/10 text-amber-200"
      }`}
    >
      {label}: {ok ? "Ready" : offText}
    </span>
  );

  const canRunAcceptance = Boolean(
    config?.readOnlyKeyConfigured &&
      config?.accountBindingConfigured &&
      config?.tradingKeyConfigured &&
      config?.webhookSecretConfigured,
  );
  const canStart = Boolean(
    config?.autonomousExecutionReady &&
      windowsStoppedAck &&
      !session?.running &&
      !session?.killSwitchActive &&
      !session?.unknownReconcileRequired,
  );
  const symbols = config?.symbols?.length ? config.symbols : ["XAUUSD", "BTCUSD"];

  return (
    <section className="cw-panel space-y-4 cb-fade-in" aria-label="Tickwire Demo Execution Worker">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="cw-eyebrow">TICKWIRE DEMO ENGINE · EXNESS MT5 DEMO ONLY</p>
          <h2 className="mt-1 text-lg font-bold text-white">
            Persistent Render Worker, 1-Trade Acceptance &amp; Kill Switch
          </h2>
          <p className="cw-help mt-1">
            Runs deterministic Profit Vault, Two-Stage Trailing Protection, Regime Gatekeeper, and Fail-Closed Pre-Trade
            checks on your Exness MT5 Demo account under a single-owner Postgres lease. Real-money accounts are permanently blocked.
          </p>
        </div>
        <span
          className={`rounded-full border px-3 py-1 text-xs font-bold ${
            session?.killSwitchActive
              ? "border-red-500/50 bg-red-500/15 text-red-200"
              : session?.running
                ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-200"
                : "border-amber-500/40 bg-amber-500/15 text-amber-200"
          }`}
        >
          {session?.killSwitchActive
            ? "KILL SWITCH ACTIVE"
            : session?.running
              ? "DEMO WORKER RUNNING"
              : "ENGINE STOPPED"}
        </span>
      </div>

      {config && (
        <div className="flex flex-wrap gap-2">
          {badge(config.readOnlyKeyConfigured, "Read-Only Key")}
          {badge(config.accountBindingConfigured, "Exness Demo Binding")}
          {badge(config.webhookSecretConfigured, "HMAC Webhook Secret")}
          {badge(config.tradingKeyConfigured, "Demo Trading Key")}
          {badge(Boolean(session?.brokerDemoAcceptedAt), "1-Trade Demo Acceptance", "Pending")}
          {badge(Boolean(lease?.active), "Render Worker Lease", "Idle")}
        </div>
      )}

      {config && config.blockers.length > 0 && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-950/20 p-3.5 text-xs text-amber-100">
          <p className="font-bold text-amber-200">Next requirement before starting the continuous demo worker:</p>
          <ul className="mt-1.5 list-disc space-y-1 pl-4 text-amber-100/90">
            {config.blockers.map((blocker) => (
              <li key={blocker}>{blocker}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4 sm:grid-cols-2 lg:grid-cols-4">
        <label className="space-y-1 text-xs text-zinc-300">
          <span className="font-semibold text-white">Symbol</span>
          <select
            className="h-10 w-full rounded-xl border border-white/15 bg-zinc-950 px-3 text-xs font-semibold text-white"
            value={symbol}
            disabled={busy || session?.running}
            onChange={(e) => {
              const v = e.target.value;
              setSymbol(v);
              void savePreferences({ symbol: v });
            }}
          >
            {symbols.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1 text-xs text-zinc-300">
          <span className="font-semibold text-white">Risk Profile</span>
          <select
            className="h-10 w-full rounded-xl border border-white/15 bg-zinc-950 px-3 text-xs font-semibold text-white"
            value={riskMode}
            disabled={busy || session?.running}
            onChange={(e) => {
              const v = e.target.value as "LOW_RISK" | "HIGH_RISK_BASKET";
              setRiskMode(v);
              void savePreferences({ riskMode: v });
            }}
          >
            <option value="LOW_RISK">Low Risk (no stacking)</option>
            <option value="HIGH_RISK_BASKET">High Risk Basket</option>
          </select>
        </label>
        <label className="space-y-1 text-xs text-zinc-300">
          <span className="font-semibold text-white">Lot Size (min 0.01)</span>
          <input
            type="number"
            min="0.01"
            step="0.01"
            value={maxLotSize}
            disabled={busy || session?.running}
            onChange={(e) => setMaxLotSize(e.target.value)}
            onBlur={() => {
              const n = Number(maxLotSize);
              if (Number.isFinite(n) && n >= 0.01) {
                const clean = Math.round(n * 100) / 100;
                setMaxLotSize(String(clean));
                void savePreferences({ maxLotSize: clean });
              }
            }}
            className="h-10 w-full rounded-xl border border-white/15 bg-zinc-950 px-3 text-xs font-semibold text-white"
          />
        </label>
        <label className="space-y-1 text-xs text-zinc-300">
          <span className="font-semibold text-white">Profit Target ($, 0 = off)</span>
          <input
            type="number"
            min="0"
            step="1"
            value={profitTargetUsd}
            disabled={busy}
            onChange={(e) => setProfitTargetUsd(e.target.value)}
            onBlur={() => {
              const n = Number(profitTargetUsd);
              if (Number.isFinite(n) && n >= 0) {
                const clean = Math.round(n * 100) / 100;
                setProfitTargetUsd(String(clean));
                void savePreferences({ profitTargetUsd: clean });
              }
            }}
            className="h-10 w-full rounded-xl border border-white/15 bg-zinc-950 px-3 text-xs font-semibold text-white"
          />
        </label>
      </div>

      <div className="space-y-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs font-bold text-white">Trading Hours (BabyPips.com Sessions)</p>
            <p className="text-[11px] text-zinc-400">
              Select your home timezone, turn on 24 Hours to trade anytime, or toggle individual sessions ON/OFF.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Home Timezone"
              value={timezone}
              disabled={busy}
              onChange={(e) => {
                const nextTz = e.target.value;
                setTimezone(nextTz);
                void savePreferences({ timezone: nextTz });
              }}
              className="h-8 rounded-full border border-white/15 bg-zinc-950 px-3 text-[11px] font-semibold text-zinc-200"
            >
              {HOME_TIMEZONES.map((tz) => (
                <option key={tz.id} value={tz.id}>
                  {tz.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                const next = !trade24Hours;
                setTrade24Hours(next);
                void savePreferences({ trade24Hours: next });
              }}
              className={`rounded-full border px-3 py-1 text-xs font-bold transition ${
                trade24Hours
                  ? "border-emerald-500/60 bg-emerald-500/20 text-emerald-200"
                  : "border-white/15 bg-zinc-900 text-zinc-300 hover:border-white/30"
              }`}
            >
              24 Hours: {trade24Hours ? "ON" : "OFF"}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                const all: BabyPipsSessionId[] = ["SYDNEY", "TOKYO", "LONDON", "NEW_YORK"];
                setTrade24Hours(false);
                setEnabledSessions(all);
                void savePreferences({ trade24Hours: false, enabledSessions: all });
              }}
              className="rounded-full border border-white/15 bg-zinc-900 px-2.5 py-1 text-[11px] font-semibold text-zinc-300 hover:border-white/30"
            >
              All 4 On
            </button>
          </div>
        </div>

        <div className={`grid gap-2 sm:grid-cols-4 ${trade24Hours ? "opacity-55" : ""}`}>
          {BABYPIPS_DISPLAY_SESSIONS.map((s) => {
            const on = enabledSessions.includes(s.id);
            return (
              <button
                key={s.id}
                type="button"
                disabled={busy}
                onClick={() => {
                  const next = on
                    ? enabledSessions.filter((id) => id !== s.id)
                    : [...enabledSessions, s.id];
                  setTrade24Hours(false);
                  setEnabledSessions(next);
                  void savePreferences({ trade24Hours: false, enabledSessions: next });
                }}
                className={`rounded-xl border px-3 py-2.5 text-left transition ${
                  on && !trade24Hours
                    ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-100"
                    : "border-white/10 bg-zinc-950/70 text-zinc-400 hover:border-white/25"
                }`}
              >
                <div className="flex items-center justify-between text-xs font-bold">
                  <span>{s.label}</span>
                  <span>{trade24Hours ? "24H" : on ? "ON" : "OFF"}</span>
                </div>
                <p className="mt-0.5 text-[10px] text-zinc-400">
                  {formatBabyPipsSessionHours(s, timezone)}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-white/10 bg-black/30 px-3.5 py-2.5 text-xs text-zinc-200">
        <input
          type="checkbox"
          checked={windowsStoppedAck}
          disabled={busy}
          onChange={(e) => {
            const checked = e.target.checked;
            setWindowsStoppedAck(checked);
            void savePreferences({ windowsWorkerStoppedAck: checked });
          }}
          className="h-4 w-4 accent-red-500"
        />
        <span>
          I confirm my Windows VPS worker is stopped on this Exness MT5 Demo account so only Tickwire controls orders.
        </span>
      </label>

      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          className="cw-secondary"
          disabled={busy || preview || !config?.readOnlyKeyConfigured}
          onClick={() =>
            void callAction("/api/cb/owner/tickwire-engine/reconcile", "Reconciling…", {}, "Demo account reconciled.")
          }
        >
          {busy && busyLabel === "Reconciling…" ? "Reconciling…" : "1. Reconcile Demo Account"}
        </button>

        <button
          type="button"
          className="cw-secondary border-emerald-500/40 text-emerald-200 hover:bg-emerald-500/15"
          disabled={busy || preview || !canRunAcceptance || Boolean(session?.running)}
          onClick={() =>
            void callAction(
              "/api/cb/owner/tickwire-engine/accept-demo",
              "Testing 0.01 lot…",
              { symbol },
              "1-trade Exness demo acceptance passed.",
            )
          }
        >
          {busy && busyLabel === "Testing 0.01 lot…"
            ? "Running 1-Trade Test…"
            : session?.brokerDemoAcceptedAt
              ? "2. Re-Run 1-Trade Demo Test (0.01 lot)"
              : "2. Run 1-Trade Demo Acceptance Test (0.01 lot)"}
        </button>

        {!session?.running ? (
          <button
            type="button"
            className="cw-primary"
            disabled={busy || preview || !canStart}
            onClick={() =>
              void callAction(
                "/api/cb/owner/tickwire-engine/start",
                "Starting…",
                {
                  symbol,
                  riskMode,
                  maxLotSize: Number(maxLotSize) || 0.01,
                  profitTargetUsd: Number(profitTargetUsd) || 0,
                  timezone,
                  trade24Hours,
                  enabledSessions,
                  windowsWorkerStoppedAck: windowsStoppedAck,
                },
                "Tickwire demo worker started.",
              )
            }
          >
            {busy && busyLabel === "Starting…" ? "Starting…" : "3. Start Demo Engine"}
          </button>
        ) : (
          <button
            type="button"
            className="cw-secondary"
            disabled={busy || preview}
            onClick={() =>
              void callAction("/api/cb/owner/tickwire-engine/stop", "Stopping…", {}, "Demo worker stopped.")
            }
          >
            {busy && busyLabel === "Stopping…" ? "Stopping…" : "Stop Demo Engine"}
          </button>
        )}

        <button
          type="button"
          className="rounded-xl border border-red-500/50 bg-red-600/20 px-4 py-2 text-xs font-bold text-red-100 hover:bg-red-600/35 disabled:opacity-40"
          disabled={busy || preview || !config?.tradingKeyConfigured}
          onClick={() =>
            void callAction(
              "/api/cb/owner/tickwire-engine/flatten",
              "Flattening…",
              {},
              "Emergency Flatten All completed.",
            )
          }
        >
          {busy && busyLabel === "Flattening…" ? "Flattening…" : "Emergency Flatten All"}
        </button>

        {(session?.killSwitchActive || session?.unknownReconcileRequired) && (
          <button
            type="button"
            className="cw-secondary"
            disabled={busy || preview}
            onClick={() =>
              void callAction(
                "/api/cb/owner/tickwire-engine/reset-kill-switch",
                "Resetting…",
                {},
                "Kill switch cleared.",
              )
            }
          >
            Reset Kill Switch
          </button>
        )}
      </div>

      {error && <p role="alert" className="cw-notice">{error}</p>}
      {notice && <p role="status" className="cw-notice">{notice}</p>}

      {acceptanceSteps.length > 0 && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-3 text-xs text-emerald-100">
          <p className="font-bold text-emerald-300">1-Trade Exness Demo Acceptance Steps:</p>
          <ol className="mt-1 list-decimal space-y-0.5 pl-4">
            {acceptanceSteps.map((step, i) => (
              <li key={i}>{step}</li>
            ))}
          </ol>
        </div>
      )}

      {session?.lastSignalSummary && (
        <div className="rounded-xl border border-white/10 bg-black/40 p-3 text-xs text-zinc-200">
          <span className="font-bold text-white">Last Render Worker Cycle: </span>
          <span>{session.lastSignalSummary}</span>
          {session.protectedProfitFloor > 0 && (
            <span className="ml-2 text-emerald-300">
              (Protected Profit Floor: +${session.protectedProfitFloor.toFixed(2)})
            </span>
          )}
        </div>
      )}

      {account && (
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-white/10 bg-black/45 p-3">
              <p className="text-[11px] uppercase text-zinc-400">Demo Balance</p>
              <p className="mt-1 text-base font-bold text-white">
                {account.currency} {account.balance.toFixed(2)}
              </p>
            </div>
            <div className="rounded-xl border border-white/10 bg-black/45 p-3">
              <p className="text-[11px] uppercase text-zinc-400">Live Equity</p>
              <p className="mt-1 text-base font-bold text-white">
                {account.currency} {account.equity.toFixed(2)}
              </p>
            </div>
            <div className="rounded-xl border border-white/10 bg-black/45 p-3">
              <p className="text-[11px] uppercase text-zinc-400">Open Positions</p>
              <p className="mt-1 text-base font-bold text-white">{positions.length}</p>
            </div>
            <div className="rounded-xl border border-white/10 bg-black/45 p-3">
              <p className="text-[11px] uppercase text-zinc-400">Pending Orders</p>
              <p className="mt-1 text-base font-bold text-white">{pendingOrders}</p>
            </div>
          </div>

          {positions.length > 0 && (
            <div className="overflow-x-auto rounded-xl border border-white/10 bg-black/35">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-white/10 text-[11px] uppercase text-zinc-400">
                  <tr>
                    <th className="px-3 py-2">Position</th>
                    <th className="px-3 py-2">Symbol</th>
                    <th className="px-3 py-2">Type</th>
                    <th className="px-3 py-2">Volume</th>
                    <th className="px-3 py-2">SL / TP</th>
                    <th className="px-3 py-2 text-right">Profit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5 text-zinc-200">
                  {positions.map((pos) => (
                    <tr key={pos.id}>
                      <td className="px-3 py-2 font-mono">{pos.id}</td>
                      <td className="px-3 py-2 font-semibold">{pos.symbol}</td>
                      <td className="px-3 py-2">{pos.type.replace("POSITION_TYPE_", "")}</td>
                      <td className="px-3 py-2">{pos.volume.toFixed(2)}</td>
                      <td className="px-3 py-2 font-mono text-zinc-400">
                        {pos.stopLoss ?? "—"} / {pos.takeProfit ?? "—"}
                      </td>
                      <td
                        className={`px-3 py-2 text-right font-semibold ${
                          pos.profit >= 0 ? "text-emerald-400" : "text-red-400"
                        }`}
                      >
                        {pos.profit >= 0 ? "+" : ""}
                        {pos.profit.toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {events.length > 0 && (
        <div className="space-y-1.5">
          <h3 className="text-xs font-bold text-white">Recent Account Ledger Events</h3>
          <ul className="max-h-40 space-y-1 overflow-y-auto rounded-xl border border-white/10 bg-black/40 p-3 font-mono text-[11px] text-zinc-300">
            {events.map((ev) => (
              <li key={ev.id} className="flex gap-2">
                <span className="shrink-0 font-bold text-red-400">[{ev.eventType}]</span>
                <span>{ev.message}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
