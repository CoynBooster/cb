import { VpsConnection } from "./VpsConnection";
import { TradingAiStatus } from "./TradingAiStatus";
import { AccountActions } from "./AccountActions";
import { MonitorOverview } from "./MonitorOverview";
import { AdminMonitorSetup } from "./AdminMonitorSetup";
import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Activity, Bot, CreditCard, LayoutDashboard, LifeBuoy, Menu, Settings, Users, X } from "lucide-react";
import { OwnerManagement } from "./OwnerManagement";
import { memberFetch, useSiteAuth } from "./SiteAuth";
import { CBMark } from "./shared";
import "./workspace.css";

type Tab = "overview" | "members" | "support" | "ai" | "plans" | "robot" | "connection";
const tabs = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "robot", label: "Robot & Modes", icon: Bot },
  { id: "connection", label: "VPS & MT5 Setup", icon: Settings },
  { id: "members", label: "Users & Access", icon: Users },
  { id: "plans", label: "Subscriptions", icon: CreditCard },
  { id: "support", label: "Support", icon: LifeBuoy },
  { id: "ai", label: "AI Usage", icon: Activity },
] as const;
type Overview = { members: number; supportTickets: number; openTickets: number; maintenance: boolean };
type ExecutionMode = "standard_scalping" | "hft_tick";
export function ControlConsole({ preview = false }: { preview?: boolean }) {
  const { user } = useSiteAuth();
  const [tab, setTab] = useState<Tab>("overview"), [menu, setMenu] = useState(false);
  const [overview, setOverview] = useState<Overview | null>(null), [error, setError] = useState("");
  const [tickets, setTickets] = useState<{ id: string; subject: string; message: string; status: string }[]>([]);
  const [execMode, setExecMode] = useState<ExecutionMode>("standard_scalping");
  const [execModeBusy, setExecModeBusy] = useState(false);
  const [execModeNote, setExecModeNote] = useState("");
  async function loadExecutionMode() {
    if (preview) return;
    try {
      const response = await memberFetch("/api/cb/owner/execution-mode");
      const data = await response.json();
      if (response.ok && (data.mode === "standard_scalping" || data.mode === "hft_tick")) setExecMode(data.mode);
    } catch { /* Keep default mode until verified. */ }
  }
  async function switchExecutionMode(next: ExecutionMode) {
    if (preview || next === execMode) return;
    setExecModeBusy(true);
    setExecModeNote("");
    try {
      const response = await memberFetch("/api/cb/owner/execution-mode", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ mode: next }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not update execution mode.");
      setExecMode(data.mode);
      setExecModeNote(
        data.mode === "hft_tick"
          ? "Saved: HFT Tick Mode (Admin/Mentor only · Demo protected). Strategy rules will activate once Stage 4 PDF confluence is loaded."
          : "Saved: Standard Scalping (Closed-candle deterministic engine · Demo protected).",
      );
    } catch (err) {
      setExecModeNote(err instanceof Error ? err.message : "Could not save execution mode.");
    } finally {
      setExecModeBusy(false);
    }
  }
  async function refresh() {
    if (preview) return;
    setError("");
    try { const response = await memberFetch("/api/cb/owner/overview"); const data = await response.json(); if (!response.ok) throw new Error(data.error || "Overview unavailable."); setOverview(data); }
    catch (err) { setError(err instanceof Error ? err.message : "Overview unavailable."); }
  }
  async function loadTickets() {
    if (preview) return;
    try { const response = await memberFetch("/api/cb/owner/tickets"); const data = await response.json(); if (!response.ok) throw new Error(data.error); setTickets(data.tickets); }
    catch { setError("Support tickets could not be loaded."); }
  }
  useEffect(() => { void refresh(); void loadExecutionMode(); }, [preview]);
  useEffect(() => { if (tab === "support") void loadTickets(); if (tab === "robot") void loadExecutionMode(); }, [tab]);
  useEffect(() => {
    if (preview || !user?.id) return;
    try { const saved = sessionStorage.getItem(`cb-control-section:${user.id}`); if (tabs.some((v) => v.id === saved)) setTab(saved as Tab); } catch {}
  }, [user?.id, preview]);
  function selectTab(next: Tab) {
    setTab(next);
    if (!preview && user?.id) { try { sessionStorage.setItem(`cb-control-section:${user.id}`, next); } catch {} }
  }
  const current = tabs.find((item) => item.id === tab)!;
  return <div className="cw-shell cw-theme-red">
    <aside className={`cw-sidebar ${menu ? "cw-sidebar-open" : ""}`}>
      <div className="cw-brand"><CBMark compact /><div><strong>COYN BOOSTER</strong><span>ADMIN &amp; MENTOR PORTAL</span></div><button className="cw-mobile-close" aria-label="Close control navigation" onClick={() => setMenu(false)}><X size={20} /></button></div>
      <p className="cw-nav-label">ADMINISTRATION</p><nav aria-label="Control navigation">{tabs.map(({ id, label, icon: Icon }) => <button key={id} aria-current={tab === id ? "page" : undefined} className={tab === id ? "cw-nav-active" : ""} onClick={() => { selectTab(id); setMenu(false); setError(""); window.scrollTo(0, 0); }}><Icon size={18} />{label}</button>)}</nav>
      <div className="cw-sidebar-bottom"><p className="cw-nav-label">YOUR MEMBER WORKSPACE</p><div className="cw-stack"><Link to="/home" preload="intent" className="cw-secondary cw-full">My dashboard</Link><Link to="/ea" preload="intent" className="cw-secondary cw-full">Trading bot · Start / Stop</Link><Link to="/settings" preload="intent" className="cw-secondary cw-full">Settings & profile</Link></div><p className="cw-help">Administrator access has no subscription charge. Trading execution and provider usage still have their own limits.</p></div>
    </aside>{menu && <button className="cw-scrim" aria-label="Close control overlay" onClick={() => setMenu(false)} />}
    <div className="cw-main"><header className="cw-topbar"><div className="cw-breadcrumb"><button className="cw-menu" aria-label="Open control navigation" onClick={() => setMenu(true)}><Menu size={20} /></button><strong>{current.label}</strong></div><div className="cw-topbar-right"><span className="cw-tag">{preview ? "LAYOUT PREVIEW" : "ADMIN ACCESS"}</span><AccountActions preview={preview} /></div></header>
      <main className="cw-content">{preview && <div className="cw-banner">Layout preview only. No account data or admin operations are available.</div>}
        <div className="cw-page-heading"><div><p className="cw-eyebrow">COYN BOOSTER / CONTROL</p><h1>{current.label}</h1><p>One console. Clear account and website controls.</p></div>{!preview && <button className="cw-secondary" onClick={() => void refresh()}>Refresh</button>}</div>
        {error && <p role="alert" className="cw-notice">{error}</p>}
        {tab === "overview" && <><MonitorOverview preview={preview} onSetup={() => selectTab("connection")} /><div className="cw-metrics">{[["Members", overview?.members], ["Support tickets", overview?.supportTickets], ["Open tickets", overview?.openTickets], ["Website", overview ? overview.maintenance ? "Paused" : "Open" : null]].map(([label, value]) => <article className="cw-metric" key={String(label)}><div>{label}</div><strong>{value ?? "—"}</strong><small>{preview ? "No sample totals" : "Current website records"}</small></article>)}</div><section className="cw-panel"><h2>Administration</h2><div className="cw-actions"><button className="cw-secondary" onClick={() => selectTab("members")}>Users, roles & website availability</button><button className="cw-secondary" onClick={() => selectTab("support")}>Support tickets</button><Link to="/home" className="cw-secondary">Dashboard, broker connection & profile</Link></div><p className="cw-help">Legacy RFG/EazyXPro records have not been imported. Counts come from the current database, not your reference screenshots.</p></section></>}
        {tab === "members" && <section className="cw-panel">{preview ? <p>Member management is private. Sign in as a verified owner to view real members.</p> : <OwnerManagement />}</section>}
        {tab === "support" && <section className="cw-panel"><h2>Support tickets</h2>{tickets.length ? tickets.map((ticket) => <article key={ticket.id} className="mt-5 rounded-lg border border-white/15 p-4"><h3>{ticket.subject}</h3><p className="my-3 whitespace-pre-wrap text-sm text-zinc-300">{ticket.message}</p><label className="cw-field"><span>Status</span><select value={ticket.status} onChange={async (event) => { try { const r = await memberFetch(`/api/cb/owner/tickets/${ticket.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ status: event.target.value }) }); if (!r.ok) throw new Error(); await loadTickets(); } catch { setError("Ticket update was not confirmed."); } }}><option value="open">Open</option><option value="in_progress">In progress</option><option value="resolved">Resolved</option></select></label></article>) : <p className="cw-help">{preview ? "No private ticket data in layout preview." : "No tickets loaded."}</p>}</section>}
        {tab === "plans" && <section className="cw-panel space-y-5 cb-fade-in">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="cw-tag">PAYSTACK · ZAR BILLING</span>
            <button type="button" className="cw-secondary" onClick={() => selectTab("members")}>
              Pause Subscriptions / Toggle Free Trial →
            </button>
          </div>
          <h2>Subscriptions &amp; Paystack Plans</h2>
          <p className="cw-help">
            Plans display both USD and ZAR together so international and South African traders know the exact price, while Paystack always processes checkout in <strong>ZAR</strong>. Administrators always keep full access without buying a plan.
          </p>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <article className="rounded-2xl border border-white/15 bg-black/40 p-4">
              <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">Free Trial</p>
              <h3 className="mt-1 text-lg font-bold text-white">100 Credits</h3>
              <p className="mt-1 text-[11px] text-zinc-400">1 hr runtime · 5 hr auto-reset</p>
              <p className="mt-2 text-xs leading-5 text-zinc-300">
                Cumulative 1-hour usage with live cooldown timer. Toggle ON/OFF anytime under Users &amp; Access.
              </p>
            </article>
            <article className="rounded-2xl border border-white/15 bg-black/40 p-4">
              <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">LITE · 1 Month</p>
              <h3 className="mt-1 text-lg font-bold text-white">R1,000 <span className="text-xs font-normal text-zinc-400">(~$54)</span></h3>
              <p className="mt-1 text-[11px] text-zinc-400">Charged in ZAR via Paystack</p>
              <p className="mt-2 text-xs leading-5 text-zinc-300">
                Full 1-month robot access with no 5-hour cooldown.
              </p>
            </article>
            <article className="rounded-2xl border border-red-500/45 bg-gradient-to-b from-[#1a0c10] to-[#0d0d11] p-4">
              <p className="text-[11px] font-bold uppercase tracking-wider text-red-400">PRO · 2 Months 5 Days</p>
              <h3 className="mt-1 text-lg font-bold text-white">R2,500 <span className="text-xs font-normal text-zinc-400">(~$135)</span></h3>
              <p className="mt-1 text-[11px] text-zinc-400">Charged in ZAR via Paystack</p>
              <p className="mt-2 text-xs leading-5 text-zinc-300">
                2 months 5 days access + priority support &amp; optional Under Construction bypass.
              </p>
            </article>
            <article className="rounded-2xl border border-amber-500/35 bg-black/40 p-4">
              <p className="text-[11px] font-bold uppercase tracking-wider text-amber-300">UNLIMITED · 6 Months</p>
              <h3 className="mt-1 text-lg font-bold text-white">R10,000 <span className="text-xs font-normal text-zinc-400">(~$541)</span></h3>
              <p className="mt-1 text-[11px] text-zinc-400">Charged in ZAR via Paystack</p>
              <p className="mt-2 text-xs leading-5 text-zinc-300">
                6 months uninterrupted full robot access and priority support.
              </p>
            </article>
          </div>
          <div className="rounded-xl border border-white/10 bg-black/40 p-4 text-xs text-zinc-300">
            <p className="font-semibold text-white">Verified Paystack Live Endpoints</p>
            <p className="mt-1.5 font-mono text-[11px] text-zinc-400">Callback: https://cb-3gcb.onrender.com/payment/callback</p>
            <p className="mt-1 font-mono text-[11px] text-zinc-400">Webhook: https://cb-3gcb.onrender.com/api/paystack-webhook</p>
          </div>
        </section>}
        {tab === "ai" && <TradingAiStatus preview={preview} />}
        {tab === "connection" && <div className="space-y-5 cb-fade-in">
          <section className="cw-panel">
            <h2>Quick Connection Summary</h2>
            <p className="cw-help">Your Windows VPS worker and MT5 monitor settings are kept safely below. Nothing has been removed — open the section you need whenever you want to update tokens or reconnect.</p>
          </section>
          <VpsConnection preview={preview} />
          <details className="cw-panel">
            <summary className="cursor-pointer font-semibold text-white">Advanced MT5 Chart Monitor &amp; WebRequest Setup (Safe Storage)</summary>
            <div className="mt-4 space-y-5">
              <AdminMonitorSetup preview={preview} />
              <div className="border-t border-white/10 pt-4">
                <h3 className="font-semibold text-white">Desktop MetaTrader 5 WebRequest URL</h3>
                <p className="cw-help">Only needed if you use the standalone MT5 Chart Monitor EA (not needed if your Python outbound VPS worker is already online). In MT5 Options → Experts, enable Allow WebRequest for listed URL and add:</p>
                <div className="cw-webrequest mt-2">https://cb-3gcb.onrender.com</div>
                <button className="cw-secondary mt-3" onClick={async () => { try { await navigator.clipboard.writeText("https://cb-3gcb.onrender.com"); setError("Trusted MT5 URL copied."); } catch { setError("Copy the displayed URL manually."); } }}>Copy MT5 URL</button>
                <ol className="cw-mt5-steps mt-4"><li>Keep DLL imports OFF.</li><li>Heartbeat: <code>https://cb-3gcb.onrender.com/api/cb/bridge/heartbeat</code></li><li>Generate a private monitoring token above and paste it into the EA Inputs, then press Check connection.</li></ol>
              </div>
            </div>
          </details>
        </div>}
        {tab === "robot" && <section className="cw-panel space-y-4 cb-fade-in">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="cw-tag">ADMIN / MENTOR ONLY</span>
            <span className="rounded-full border border-emerald-500/40 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-300">Deterministic · $0 AI API Credits</span>
          </div>
          <h2>Robot Execution Mode</h2>
          <p className="cw-help">Switch your saved execution profile below. Clients never see mode switches or HFT labels. Both modes run deterministic local code on your Windows VPS (no paid AI API key or credits needed) and stay strictly demo-protected.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <button
              type="button"
              disabled={execModeBusy}
              onClick={() => void switchExecutionMode("standard_scalping")}
              className={`rounded-xl border p-4 text-left transition ${execMode === "standard_scalping" ? "border-red-500 bg-red-950/35 shadow-[0_0_24px_rgba(220,38,38,0.22)]" : "border-white/15 bg-black/40 hover:border-white/30"}`}
            >
              <div className="flex items-center justify-between gap-2">
                <strong className="text-sm text-white">Standard Scalping</strong>
                <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase ${execMode === "standard_scalping" ? "bg-red-600 text-white" : "bg-white/10 text-zinc-400"}`}>
                  {execMode === "standard_scalping" ? "Active" : "Select"}
                </span>
              </div>
              <p className="mt-2 text-xs text-zinc-300">Closed-candle deterministic engine on your demo account. Evaluates trend, momentum, spread, and protective SL/TP rules.</p>
            </button>
            <button
              type="button"
              disabled={execModeBusy}
              onClick={() => void switchExecutionMode("hft_tick")}
              className={`rounded-xl border p-4 text-left transition ${execMode === "hft_tick" ? "border-red-500 bg-red-950/35 shadow-[0_0_24px_rgba(220,38,38,0.22)]" : "border-white/15 bg-black/40 hover:border-white/30"}`}
            >
              <div className="flex items-center justify-between gap-2">
                <strong className="text-sm text-white">HFT Tick Mode</strong>
                <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase ${execMode === "hft_tick" ? "bg-red-600 text-white" : "bg-white/10 text-zinc-400"}`}>
                  {execMode === "hft_tick" ? "Active" : "Select"}
                </span>
              </div>
              <p className="mt-2 text-xs text-zinc-300">Admin &amp; Mentor-only fast tick profile (1s active check-in). Ready for your Stage 4 PDF multi-timeframe confluence rules once uploaded &amp; backtested.</p>
            </button>
          </div>
          {execModeNote && <p role="status" className="cw-notice">{execModeNote}</p>}
          <Link to="/home" className="cw-primary mt-3">Open Robot Dashboard · Start / Stop</Link>
        </section>}
        <footer className="cw-footer"><span>CB Control · Private administration</span><Link to="/">Home</Link></footer>
      </main>
    </div>
  </div>;
}
