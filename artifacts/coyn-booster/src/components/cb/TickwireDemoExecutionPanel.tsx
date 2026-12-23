import { useEffect, useState } from "react";
import { memberFetch } from "./SiteAuth";

type EngineConfig = {
  readOnlyKeyConfigured: boolean;
  tradingKeyConfigured: boolean;
  webhookSecretConfigured: boolean;
  accountBindingConfigured: boolean;
  demoOnly: true;
  symbols: string[];
  autonomousExecutionReady: false;
  blockers: string[];
};

type EngineSession = {
  running: false;
  killSwitchActive: boolean;
  unknownReconcileRequired: boolean;
  riskMode: "LOW_RISK" | "HIGH_RISK_BASKET";
  symbol: string;
  profitLockRatio: number;
  dailyMaxDrawdownPct: number;
  startingBalance: number;
  highWaterMark: number;
  protectedProfitFloor: number;
  dailyLockedUntilUtcDay: string | null;
  lastReconciledAt: string | null;
  lastReason: string | null;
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
  const [account, setAccount] = useState<ReconciledAccount | null>(null);
  const [positions, setPositions] = useState<ReconciledPosition[]>([]);
  const [pendingOrders, setPendingOrders] = useState<number>(0);
  const [events, setEvents] = useState<EngineEvent[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  async function refresh() {
    if (preview) return;
    try {
      const res = await memberFetch("/api/cb/owner/tickwire-engine");
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not load Tickwire readiness state.");
      setConfig(data.config);
      setSession(data.session ?? null);
      setEvents(Array.isArray(data.events) ? data.events : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load Tickwire readiness state.");
    }
  }

  useEffect(() => {
    void refresh();
  }, [preview]);

  async function callAction(endpoint: string, successMsg: string) {
    if (preview || busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await memberFetch(endpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{}",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Action blocked.");
      if (data.session) setSession(data.session);
      if (data.account) setAccount(data.account);
      if (Array.isArray(data.positions)) setPositions(data.positions);
      if (typeof data.pendingOrderCount === "number") setPendingOrders(data.pendingOrderCount);
      setNotice(data.session?.lastReason || successMsg);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed.");
    } finally {
      setBusy(false);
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

  return (
    <section className="cw-panel space-y-4 cb-fade-in" aria-label="Tickwire Demo Readiness and Reconciliation">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="cw-eyebrow">TICKWIRE DEMO READINESS · EXNESS MT5 DEMO ONLY</p>
          <h2 className="mt-1 text-lg font-bold text-white">
            Tickwire Account Reconciliation &amp; Execution Gates
          </h2>
          <p className="cw-help mt-1">
            Read-only account &amp; exposure reconciliation works now with your existing read-only key.
            Autonomous order submission and remote flatten stay locked until the persistent Render worker,
            single-owner lease, and broker-demo acceptance pass.
          </p>
        </div>
        <span className="rounded-full border border-amber-500/40 bg-amber-500/15 px-3 py-1 text-xs font-bold text-amber-200">
          {session?.killSwitchActive ? "LOCAL ENTRY BLOCK ACTIVE" : "EXECUTION DISARMED"}
        </span>
      </div>

      {config && (
        <div className="flex flex-wrap gap-2">
          {badge(config.readOnlyKeyConfigured, "Read-Only Key")}
          {badge(config.accountBindingConfigured, "Exness Demo Binding")}
          {badge(config.webhookSecretConfigured, "HMAC Webhook Secret")}
          {badge(config.tradingKeyConfigured, "Demo Trading Key")}
          {badge(config.autonomousExecutionReady, "Persistent Executor", "Not accepted yet")}
        </div>
      )}

      {config && config.blockers.length > 0 && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-950/20 p-3.5 text-xs text-amber-100">
          <p className="font-bold text-amber-200">Remaining blockers before Start / Remote Flatten can be enabled:</p>
          <ul className="mt-1.5 list-disc space-y-1 pl-4 text-amber-100/90">
            {config.blockers.map((blocker) => (
              <li key={blocker}>{blocker}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          className="cw-primary"
          disabled={busy || preview || !config?.readOnlyKeyConfigured}
          onClick={() =>
            void callAction("/api/cb/owner/tickwire-engine/reconcile", "Demo account reconciled.")
          }
        >
          {busy ? "Checking…" : "Reconcile Demo Account (Read-Only)"}
        </button>
        <button
          type="button"
          className="cw-secondary"
          disabled={busy || preview || !config?.accountBindingConfigured}
          onClick={() =>
            void callAction("/api/cb/owner/tickwire-engine/stop", "Local Tickwire entry block recorded.")
          }
        >
          Record Local Entry Block
        </button>
        <button
          type="button"
          className="cw-secondary opacity-50"
          disabled
          title="Disabled until persistent Render worker and broker-demo acceptance pass."
        >
          Start Demo Engine (Locked)
        </button>
        <button
          type="button"
          className="rounded-xl border border-red-500/30 bg-red-600/10 px-4 py-2 text-xs font-bold text-red-300/60"
          disabled
          title="Remote flatten is not accepted yet. Manage open positions directly in MT5."
        >
          Remote Flatten All (Locked)
        </button>
      </div>

      {error && <p role="alert" className="cw-notice">{error}</p>}
      {notice && <p role="status" className="cw-notice">{notice}</p>}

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
          <ul className="max-h-36 space-y-1 overflow-y-auto rounded-xl border border-white/10 bg-black/40 p-3 font-mono text-[11px] text-zinc-300">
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
