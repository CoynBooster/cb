import { useCallback, useEffect, useState } from "react";
import { Eye, EyeOff, Wallet } from "lucide-react";
import { EXNESS_MT5_REFERENCE_SERVERS } from "../../lib/exness-servers";
import { BrokerLogo, CurrencyBadgeIcon } from "./BrokerLogo";
import { memberFetch } from "./SiteAuth";

type Account = {
  id: string;
  name: string;
  holderName?: string | null;
  login: string;
  server: string;
  state: string;
  connectionStatus: string;
  selected: boolean;
  kind: "demo" | "live" | "unknown";
  currency: string | null;
  balance: number | null;
  equity: number | null;
  freeMargin?: number | null;
};
type Stream = {
  status: "connected" | "connecting" | "disconnected";
  lastError: string | null;
  openPositions?: number;
  pendingOrders?: number;
  symbols: { symbol: string; bid: number | null; ask: number | null; ageSeconds: number | null; m1: { time: string; close: number } | null; m5: { time: string; close: number } | null }[];
};
type Webhook = {
  url: string | null;
  secretConfigured: boolean;
  lastRejected?: { code: string; at: string } | null;
  events: { type: string; summary: string; deliveries: number; processed: boolean; receivedAt: string }[];
};

const BASE = "/api/cb/owner/tickwire";
const input = "h-11 w-full rounded-xl border border-white/15 bg-black/80 px-3 text-sm text-white outline-none focus:border-red-500";
const button = "h-10 rounded-xl border border-white/15 bg-white/[0.04] px-3 text-xs font-bold text-zinc-200 disabled:opacity-40";

class ApiError extends Error {
  constructor(message: string, readonly needsConfirmation: boolean) {
    super(message);
  }
}

async function api<T>(path: string, body?: unknown): Promise<T> {
  const response = await memberFetch(
    `${BASE}/${path}`,
    body === undefined ? undefined : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) },
  );
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new ApiError(data.error || `Request failed (HTTP ${response.status}).`, data.needsConfirmation === true);
  return data as T;
}

const money = (value: number | null, currency: string | null) =>
  value === null ? "—" : `${value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency ?? ""}`.trim();

export function TickwireAccounts({
  userId,
  showDiagnostics = false,
  user,
  liveBalance = null,
  liveEquity = null,
  liveFreeMargin = null,
}: {
  userId: string;
  showDiagnostics?: boolean;
  user?: { displayName: string; email: string } | null;
  liveBalance?: number | null;
  liveEquity?: number | null;
  liveFreeMargin?: number | null;
}) {
  const [accounts, setAccounts] = useState<Account[] | null>(null);
  const [canManage, setCanManage] = useState(false);
  const [stream, setStream] = useState<Stream | null>(null);
  const [webhook, setWebhook] = useState<Webhook | null>(null);
  const [webhookOpen, setWebhookOpen] = useState(false);
  const [hiddenIds, setHiddenIds] = useState<Record<string, boolean>>({});
  const [showAddPassword, setShowAddPassword] = useState(false);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ login: "", password: "", server: "" });

  const loadAccounts = useCallback(async () => {
    try {
      const data = await api<{ accounts: Account[]; canManage: boolean }>("accounts");
      setAccounts(data.accounts);
      setCanManage(data.canManage);
    } catch (error) {
      setNotice((error as Error).message);
    }
  }, []);
  const loadWebhook = useCallback(async () => {
    if (!showDiagnostics) return;
    try {
      setWebhook(await api<Webhook>("webhook"));
    } catch {}
  }, [showDiagnostics]);

  useEffect(() => {
    void loadAccounts();
    if (showDiagnostics) void loadWebhook();
    let stopped = false;
    let timer = 0;
    const poll = async () => {
      try {
        const next = await api<Stream>("stream");
        if (!stopped) setStream(next);
      } catch {
        if (!stopped) setStream({ status: "disconnected", lastError: "Stream status is unavailable.", symbols: [] });
      }
      if (!stopped) timer = window.setTimeout(poll, 3000);
    };
    void poll();
    const refresh = window.setInterval(() => void loadAccounts(), 4_000);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      window.clearInterval(refresh);
    };
  }, [loadAccounts, loadWebhook, showDiagnostics]);

  useEffect(() => {
    if (!webhookOpen || !showDiagnostics) return;
    const timer = window.setInterval(() => void loadWebhook(), 5000);
    return () => window.clearInterval(timer);
  }, [webhookOpen, loadWebhook, showDiagnostics]);

  async function change(action: "select" | "connect" | "disconnect", account: Account, confirmed = false) {
    if (action === "disconnect" && !confirmed && !window.confirm(`Disconnect ${account.login}? Its terminal stops. No trades are closed.`)) return;
    setBusy(true);
    setNotice("");
    try {
      await api(action, { accountId: account.id, ...(confirmed ? { confirmOpenPositions: true } : {}) });
      if (action === "select") {
        // Pair lists and lot sizes belong to the account, so reload them from the server.
        window.localStorage.removeItem(`cb-pair-cfg-v1:${userId}`);
        window.localStorage.removeItem(`cb-pair-lots-v1:${userId}`);
        window.location.reload();
        return;
      }
      await loadAccounts();
    } catch (error) {
      const failure = error as ApiError;
      if (failure.needsConfirmation && window.confirm(`${failure.message}\n\nContinue anyway?`)) {
        await change(action, account, true);
        return;
      }
      setNotice(failure.message);
    } finally {
      setBusy(false);
    }
  }

  async function add(event: React.FormEvent) {
    event.preventDefault();
    if (!window.confirm("Connect this MT5 trading account to Coyn Booster?")) return;
    setBusy(true);
    setNotice("");
    try {
      await api("accounts", { login: form.login.trim(), password: form.password, server: form.server.trim() });
      setForm({ login: "", password: "", server: "" });
      setNotice("Account added. Connecting can take a moment; then press Select.");
      await loadAccounts();
    } catch (error) {
      setNotice((error as Error).message);
    } finally {
      setForm((current) => ({ ...current, password: "" }));
      setBusy(false);
    }
  }

  const dot = stream?.status === "connected" ? "bg-emerald-400" : stream?.status === "connecting" ? "bg-amber-400" : "bg-red-500";
  const freshSymbols = (stream?.symbols ?? []).filter(
    (s) => s.bid !== null && (s.ageSeconds === null || s.ageSeconds <= 300),
  );
  return (
    <section id="trading-accounts" aria-label="Trading accounts" className="mt-4 space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] font-bold uppercase tracking-[0.16em] text-zinc-400">Broker Connection</span>
        <span role="status" className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-black/60 px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-zinc-200 shadow-inner">
          <span className={`h-2 w-2 rounded-full ${dot} ${stream?.status === "connected" ? "shadow-[0_0_8px_rgba(52,211,153,0.9)]" : ""}`} />
          Live stream {stream?.status ?? "checking"}
        </span>
      </div>
      {stream?.status !== "connected" && stream?.lastError && <p className="text-[11px] text-amber-200">{stream.lastError}</p>}

      {accounts === null ? (
        <p className="text-xs text-zinc-400">Loading accounts…</p>
      ) : accounts.length === 0 ? (
        <p className="text-xs text-zinc-400">No trading accounts connected yet. Add one below.</p>
      ) : (
        <ul className="space-y-3">
          {accounts.map((a) => {
            const hidden = Boolean(hiddenIds[a.id]);
            const displayBalance = a.selected && liveBalance !== null ? liveBalance : a.balance;
            const displayEquity = a.selected && liveEquity !== null ? liveEquity : a.equity;
            const displayFreeMargin = a.selected && liveFreeMargin !== null ? liveFreeMargin : (a.freeMargin ?? null);
            const floatingPnl = displayEquity !== null && displayBalance !== null ? displayEquity - displayBalance : null;
            const detectedHolderName = (a.holderName && a.holderName.trim()) || (user?.displayName && user.displayName.trim()) || "";
            return (
              <li
                key={a.id}
                className={`rounded-2xl border p-4 transition ${
                  a.selected
                    ? "border-red-500/45 bg-gradient-to-b from-[#160b0f] via-[#0f0d12] to-[#0a0a0e] shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_18px_40px_-24px_rgba(220,38,38,0.55)]"
                    : "border-white/10 bg-black/45"
                }`}
              >
                {/* Combined Broker Logo + Server + Detected Account Holder Identity Block */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <BrokerLogo broker={a.name} server={a.server} size="lg" />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <strong className="truncate text-sm font-extrabold tracking-tight text-white">{a.name || "Exness"}</strong>
                        <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${a.kind === "live" ? "border-amber-500/40 bg-amber-500/15 text-amber-200" : "border-emerald-500/35 bg-emerald-500/15 text-emerald-300"}`}>
                          {a.kind === "unknown" ? "type unknown" : a.kind}
                        </span>
                      </div>
                      <p className="mt-0.5 break-words font-mono text-[11px] text-zinc-400">{a.server}</p>
                      {a.selected && detectedHolderName && (
                        <p className="mt-0.5 truncate text-[11px] font-semibold text-zinc-200">
                          {detectedHolderName}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-black/55 px-2.5 py-1.5">
                    <span className="font-mono text-xs font-semibold tracking-wider text-zinc-200">
                      {hidden ? `••••${a.login.slice(-4)}` : a.login}
                    </span>
                    <button
                      type="button"
                      aria-label={hidden ? "Reveal account number" : "Hide account number"}
                      onClick={() => setHiddenIds((prev) => ({ ...prev, [a.id]: !prev[a.id] }))}
                      className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-zinc-400 transition hover:bg-white/10 hover:text-white"
                    >
                      {hidden ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                </div>

                {a.selected && (
                  <dl className="mt-4 grid grid-cols-2 gap-2.5 border-t border-white/[0.08] pt-4 text-xs">
                    <div className="rounded-xl border border-white/[0.08] bg-black/60 p-3 shadow-inner">
                      <dt className="flex items-center justify-between gap-2 text-[10px] font-bold uppercase tracking-[0.14em] text-zinc-400">
                        <span>Balance</span>
                        <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-black/70 px-1.5 py-0.5">
                          <CurrencyBadgeIcon currency={a.currency} size={15} />
                          <Wallet className="h-3 w-3 text-emerald-400" />
                        </span>
                      </dt>
                      <dd className="mt-1.5 font-mono text-base font-extrabold tabular-nums text-white">{money(displayBalance, a.currency)}</dd>
                    </div>
                    <div className="rounded-xl border border-white/[0.08] bg-black/60 p-3 shadow-inner">
                      <dt className="text-[10px] font-bold uppercase tracking-[0.14em] text-zinc-400">Equity</dt>
                      <dd className="mt-1.5 font-mono text-base font-extrabold tabular-nums text-white">{money(displayEquity, a.currency)}</dd>
                    </div>
                    <div className="rounded-xl border border-white/[0.08] bg-black/60 p-3 shadow-inner">
                      <dt className="text-[10px] font-bold uppercase tracking-[0.14em] text-zinc-400">Floating P&amp;L</dt>
                      <dd className={`mt-1.5 font-mono text-base font-extrabold tabular-nums ${floatingPnl !== null && floatingPnl > 0 ? "text-emerald-300" : floatingPnl !== null && floatingPnl < 0 ? "text-red-300" : "text-white"}`}>
                        {floatingPnl !== null ? `${floatingPnl >= 0 ? "+" : ""}${money(floatingPnl, a.currency)}` : "—"}
                      </dd>
                    </div>
                    <div className="rounded-xl border border-white/[0.08] bg-black/60 p-3 shadow-inner">
                      <dt className="text-[10px] font-bold uppercase tracking-[0.14em] text-zinc-400">Free Margin</dt>
                      <dd className="mt-1.5 font-mono text-base font-extrabold tabular-nums text-white">{money(displayFreeMargin, a.currency)}</dd>
                    </div>
                  </dl>
                )}

                {!a.selected && (
                  <p className="mt-2.5 text-[11px] text-zinc-300">
                    {a.connectionStatus.replaceAll("_", " ").toLowerCase()} · Balance {money(a.balance, a.currency)} · Equity {money(a.equity, a.currency)}
                  </p>
                )}
                {a.kind === "live" && <p className="mt-2 text-[11px] text-amber-200">Live account: view only. The bot trades demo accounts only.</p>}
                <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-3">
                  {a.selected ? (
                    <span className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-bold text-emerald-300">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                      Account Ready ✓
                    </span>
                  ) : (
                    <button type="button" className={button} disabled={busy || !canManage} onClick={() => void change("select", a)}>Select</button>
                  )}
                  {a.state === "UNDEPLOYED" ? (
                    <button type="button" className={button} disabled={busy || !canManage} onClick={() => void change("connect", a)}>Connect</button>
                  ) : (
                    <button type="button" className="h-9 rounded-xl border border-white/15 bg-white/[0.03] px-3 text-xs font-semibold text-zinc-300 transition hover:border-red-500/50 hover:text-white disabled:opacity-40" disabled={busy || !canManage} onClick={() => void change("disconnect", a)}>Disconnect</button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {freshSymbols.length > 0 && (
        <ul className="space-y-1.5">
          {freshSymbols.map((s) => (
            <li key={s.symbol} className="flex flex-wrap items-center justify-between gap-x-3 rounded-xl border border-white/[0.07] bg-black/55 px-3.5 py-2 text-[11px] text-zinc-400">
              <span className="inline-flex items-center gap-2">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                <strong className="font-bold text-white">{s.symbol}</strong>
              </span>
              <span className="font-mono font-semibold text-zinc-200">{`${s.bid} / ${s.ask}`}</span>
              <span className="font-mono text-[10px] text-zinc-400">
                {s.ageSeconds === null ? "Live" : `${s.ageSeconds}s ago`}
                {s.m1 ? ` · M1 ${new Date(s.m1.time).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : ""}
              </span>
            </li>
          ))}
        </ul>
      )}

      {notice && <p role="alert" className="text-xs text-amber-200">{notice}</p>}

      {canManage && (
        <details className="rounded-xl border border-white/10 bg-black/40 p-3">
          <summary className="cursor-pointer text-xs font-bold text-white">Add MT5 account</summary>
          <form className="mt-3 space-y-2.5" onSubmit={(e) => void add(e)}>
            <input className={input} aria-label="MT5 login" placeholder="MT5 login number" inputMode="numeric" autoComplete="off" required value={form.login} onChange={(e) => setForm({ ...form, login: e.target.value })} />
            <div className="relative">
              <input className={`${input} pr-10`} aria-label="MT5 password" placeholder="MT5 password" type={showAddPassword ? "text" : "password"} autoComplete="new-password" required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
              <button
                type="button"
                aria-label={showAddPassword ? "Hide password" : "Show password"}
                onClick={() => setShowAddPassword((v) => !v)}
                className="absolute right-2 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-zinc-400 hover:text-white"
              >
                {showAddPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            <input className={input} aria-label="Broker server" placeholder="Exact server, e.g. Exness-MT5Trial10" list="cb-mt5-servers" autoComplete="off" required value={form.server} onChange={(e) => setForm({ ...form, server: e.target.value })} />
            <datalist id="cb-mt5-servers">
              {EXNESS_MT5_REFERENCE_SERVERS.map((server) => <option key={server} value={server} />)}
            </datalist>
            <p className="text-[11px] text-zinc-400">Your MT5 password is encrypted in transit to your broker and is never stored by Coyn Booster.</p>
            <button type="submit" className="cw-primary h-11 w-full rounded-xl text-sm font-bold" disabled={busy}>{busy ? "Working…" : "Add account"}</button>
          </form>
        </details>
      )}

      {showDiagnostics && (
        <details className="rounded-xl border border-white/10 bg-black/40 p-3" onToggle={(event) => {
          const open = event.currentTarget.open;
          setWebhookOpen(open);
          if (open) void loadWebhook();
        }}>
          <summary className="cursor-pointer text-xs font-bold text-white">Tickwire webhook</summary>
          <div className="mt-3 space-y-2 text-[11px] text-zinc-300">
            <p className="break-all font-mono">{webhook?.url ?? "Open your live Render website to see the webhook address."}</p>
            <p>Signing secret on server: {webhook?.secretConfigured ? "set" : "missing"}</p>
            {webhook?.events.some((event) => event.type === "webhook.test" && event.processed) && (
              <p className="text-emerald-300">Webhook verified: Tickwire's test event reached this server.</p>
            )}
            {webhook?.lastRejected && (
              <p className="text-amber-200">
                A signed delivery was rejected at {new Date(webhook.lastRejected.at).toLocaleString()} ({webhook.lastRejected.code}).
                {webhook.lastRejected.code === "SIGNATURE_INVALID" ? " The secret in Render differs from the one Tickwire used." : ""}
              </p>
            )}
            <button type="button" className={button} onClick={() => void loadWebhook()}>Refresh events</button>
            {webhook?.events.length ? (
              <ul className="space-y-1">
                {webhook.events.map((e, i) => (
                  <li key={i}>{new Date(e.receivedAt).toLocaleString()} · {e.summary}{e.deliveries > 1 ? ` (delivered ${e.deliveries}×)` : ""}</li>
                ))}
              </ul>
            ) : (
              <p className="text-zinc-500">No verified events received yet.</p>
            )}
          </div>
        </details>
      )}
    </section>
  );
}
