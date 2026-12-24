import { useCallback, useEffect, useState } from "react";
import { EXNESS_MT5_REFERENCE_SERVERS } from "../../lib/exness-servers";
import { memberFetch } from "./SiteAuth";

type Account = {
  id: string;
  name: string;
  login: string;
  server: string;
  state: string;
  connectionStatus: string;
  selected: boolean;
  kind: "demo" | "live" | "unknown";
  currency: string | null;
  balance: number | null;
  equity: number | null;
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
  value === null ? "—" : `${value.toFixed(2)} ${currency ?? ""}`.trim();

export function TickwireAccounts({ userId }: { userId: string }) {
  const [accounts, setAccounts] = useState<Account[] | null>(null);
  const [canManage, setCanManage] = useState(false);
  const [stream, setStream] = useState<Stream | null>(null);
  const [webhook, setWebhook] = useState<Webhook | null>(null);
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
    try {
      setWebhook(await api<Webhook>("webhook"));
    } catch {}
  }, []);

  useEffect(() => {
    void loadAccounts();
    void loadWebhook();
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
    const refresh = window.setInterval(() => void loadAccounts(), 30_000);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      window.clearInterval(refresh);
    };
  }, [loadAccounts, loadWebhook]);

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
    if (!window.confirm("Add this account to Tickwire? Tickwire may charge for each hosted account.")) return;
    setBusy(true);
    setNotice("");
    try {
      await api("accounts", { login: form.login.trim(), password: form.password, server: form.server.trim() });
      setForm({ login: "", password: "", server: "" });
      setNotice("Account added. Connecting can take a few minutes; then press Select.");
      await loadAccounts();
    } catch (error) {
      setNotice((error as Error).message);
    } finally {
      setForm((current) => ({ ...current, password: "" }));
      setBusy(false);
    }
  }

  const dot = stream?.status === "connected" ? "bg-emerald-400" : stream?.status === "connecting" ? "bg-amber-400" : "bg-red-500";
  return (
    <section id="trading-accounts" aria-label="Trading accounts" className="mt-4 space-y-3 rounded-2xl border border-white/10 bg-[#101014] p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-bold text-white">Trading accounts</h2>
        <span role="status" className="flex items-center gap-2 text-[11px] font-bold uppercase text-zinc-300">
          <span className={`h-2.5 w-2.5 rounded-full ${dot}`} />
          Live stream {stream?.status ?? "checking"}
        </span>
      </div>
      {stream?.status !== "connected" && stream?.lastError && <p className="text-[11px] text-amber-200">{stream.lastError}</p>}
      {stream && stream.symbols.length > 0 && (
        <ul className="space-y-1">
          {stream.symbols.map((s) => (
            <li key={s.symbol} className="flex flex-wrap items-center justify-between gap-x-3 rounded-lg bg-black/50 px-3 py-2 text-[11px] text-zinc-400">
              <strong className="text-white">{s.symbol}</strong>
              <span className="font-mono text-zinc-200">{s.bid === null ? "waiting for price" : `${s.bid} / ${s.ask}`}</span>
              <span>
                {s.ageSeconds === null ? "" : `${s.ageSeconds}s ago`}
                {s.m1 ? ` · M1 ${new Date(s.m1.time).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : ""}
                {s.m5 ? ` · M5 ${new Date(s.m5.time).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : ""}
              </span>
            </li>
          ))}
        </ul>
      )}
      {stream?.status === "connected" && (
        <p className="text-[11px] text-zinc-400">{stream.openPositions ?? 0} open trade(s) · {stream.pendingOrders ?? 0} pending</p>
      )}

      {accounts === null ? (
        <p className="text-xs text-zinc-400">Loading accounts…</p>
      ) : accounts.length === 0 ? (
        <p className="text-xs text-zinc-400">No Tickwire accounts yet. Add one below.</p>
      ) : (
        <ul className="space-y-2">
          {accounts.map((a) => (
            <li key={a.id} className={`rounded-xl border p-3 ${a.selected ? "border-red-500/60 bg-red-950/20" : "border-white/10 bg-black/40"}`}>
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-bold text-white">••••{a.login.slice(-4)}</p>
                <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${a.kind === "live" ? "bg-amber-500/20 text-amber-200" : "bg-white/10 text-zinc-300"}`}>
                  {a.kind === "unknown" ? "type unknown" : a.kind}
                </span>
              </div>
              <p className="break-words text-[11px] text-zinc-400">{a.server}</p>
              <p className="text-[11px] text-zinc-300">
                {a.connectionStatus.replaceAll("_", " ").toLowerCase()} · Balance {money(a.balance, a.currency)} · Equity {money(a.equity, a.currency)}
              </p>
              {a.kind === "live" && <p className="text-[11px] text-amber-200">Live account: view only. The bot trades demo accounts only.</p>}
              <div className="mt-2 flex flex-wrap gap-2">
                {a.selected ? (
                  <span className="self-center text-xs font-bold text-emerald-300">Selected ✓</span>
                ) : (
                  <button type="button" className={button} disabled={busy || !canManage} onClick={() => void change("select", a)}>Select</button>
                )}
                {a.state === "UNDEPLOYED" ? (
                  <button type="button" className={button} disabled={busy || !canManage} onClick={() => void change("connect", a)}>Connect</button>
                ) : (
                  <button type="button" className={button} disabled={busy || !canManage} onClick={() => void change("disconnect", a)}>Disconnect</button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {notice && <p role="alert" className="text-xs text-amber-200">{notice}</p>}

      {canManage && (
        <details className="rounded-xl border border-white/10 bg-black/40 p-3">
          <summary className="cursor-pointer text-xs font-bold text-white">Add MT5 account</summary>
          <form className="mt-3 space-y-2" onSubmit={(e) => void add(e)}>
            <input className={input} aria-label="MT5 login" placeholder="MT5 login number" inputMode="numeric" autoComplete="off" required value={form.login} onChange={(e) => setForm({ ...form, login: e.target.value })} />
            <input className={input} aria-label="MT5 password" placeholder="MT5 password" type="password" autoComplete="new-password" required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
            <input className={input} aria-label="Broker server" placeholder="Exact server, e.g. Exness-MT5Trial10" list="cb-mt5-servers" autoComplete="off" required value={form.server} onChange={(e) => setForm({ ...form, server: e.target.value })} />
            <datalist id="cb-mt5-servers">
              {EXNESS_MT5_REFERENCE_SERVERS.map((server) => <option key={server} value={server} />)}
            </datalist>
            <p className="text-[11px] text-zinc-400">The password goes to Tickwire only. Coyn Booster does not save it. A new demo account needs the 1-trade test in Admin before the bot can start on it.</p>
            <button type="submit" className="cw-primary h-11 w-full rounded-xl text-sm font-bold" disabled={busy}>{busy ? "Working…" : "Add account"}</button>
          </form>
        </details>
      )}

      <details className="rounded-xl border border-white/10 bg-black/40 p-3" onToggle={() => void loadWebhook()}>
        <summary className="cursor-pointer text-xs font-bold text-white">Tickwire webhook</summary>
        <div className="mt-3 space-y-2 text-[11px] text-zinc-300">
          <p className="break-all font-mono">{webhook?.url ?? "Open your live Render website to see the webhook address."}</p>
          <p>Signing secret on server: {webhook?.secretConfigured ? "set" : "missing"}</p>
          {webhook?.lastRejected && (
            <p className="text-amber-200">
              A signed delivery was rejected at {new Date(webhook.lastRejected.at).toLocaleString()} ({webhook.lastRejected.code}).
              {webhook.lastRejected.code === "SIGNATURE_INVALID" ? " The secret in Render differs from the one Tickwire used." : ""}
            </p>
          )}
          <button type="button" className={button} onClick={() => void loadWebhook()}>Refresh events</button>
          {canManage && (
            <button
              type="button"
              className={button}
              disabled={busy || !webhook?.url || !webhook.secretConfigured}
              onClick={async () => {
                setBusy(true);
                setNotice("");
                try {
                  await api("webhook", {});
                  setNotice("Webhook is set up with Tickwire. Send a test event from Tickwire, then press Refresh events.");
                } catch (error) {
                  setNotice((error as Error).message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              Activate webhook
            </button>
          )}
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
    </section>
  );
}
