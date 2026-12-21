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
  { id: "members", label: "Users & access", icon: Users },
  { id: "support", label: "Support tickets", icon: LifeBuoy },
  { id: "robot", label: "Robot status", icon: Bot },
  { id: "connection", label: "Connection setup", icon: Settings },
  { id: "ai", label: "AI usage", icon: Activity },
  { id: "plans", label: "Subscriptions & payments", icon: CreditCard },
] as const;
type Overview = { members: number; supportTickets: number; openTickets: number; maintenance: boolean };
export function ControlConsole({ preview = false }: { preview?: boolean }) {
  const { user } = useSiteAuth();
  const [tab, setTab] = useState<Tab>("overview"), [menu, setMenu] = useState(false);
  const [overview, setOverview] = useState<Overview | null>(null), [error, setError] = useState("");
  const [tickets, setTickets] = useState<{ id: string; subject: string; message: string; status: string }[]>([]);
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
  useEffect(() => { void refresh(); }, [preview]);
  useEffect(() => { if (tab === "support") void loadTickets(); }, [tab]);
  useEffect(() => {
    if (preview || !user?.id) return;
    try { const saved = sessionStorage.getItem(`cb-control-section:${user.id}`); if (tabs.some((v) => v.id === saved)) setTab(saved as Tab); } catch {}
  }, [user?.id, preview]);
  function selectTab(next: Tab) {
    setTab(next);
    if (!preview && user?.id) { try { sessionStorage.setItem(`cb-control-section:${user.id}`, next); } catch {} }
  }
  const current = tabs.find((item) => item.id === tab)!;
  return <div className="cw-shell" style={{ background: "#050505" }}>
    <aside className={`cw-sidebar ${menu ? "cw-sidebar-open" : ""}`} style={{ background: "#080808" }}>
      <div className="cw-brand"><CBMark /><div><strong>CB CONTROL</strong><span>OWNER CONSOLE</span></div><button className="cw-mobile-close" aria-label="Close control navigation" onClick={() => setMenu(false)}><X size={20} /></button></div>
      <p className="cw-nav-label">ADMINISTRATION</p><nav aria-label="Control navigation">{tabs.map(({ id, label, icon: Icon }) => <button key={id} aria-current={tab === id ? "page" : undefined} className={tab === id ? "cw-nav-active" : ""} onClick={() => { selectTab(id); setMenu(false); setError(""); window.scrollTo(0, 0); }}><Icon size={18} />{label}</button>)}</nav>
      <div className="cw-sidebar-bottom"><p className="cw-nav-label">YOUR MEMBER WORKSPACE</p><div className="cw-stack"><Link to="/home" className="cw-secondary cw-full">My dashboard</Link><Link to="/ea" className="cw-secondary cw-full">Trading bot · Start / Stop</Link><Link to="/settings" className="cw-secondary cw-full">Settings & profile</Link></div><p className="cw-help">Administrator access has no subscription charge. Trading execution and provider usage still have their own limits.</p></div>
    </aside>{menu && <button className="cw-scrim" aria-label="Close control overlay" onClick={() => setMenu(false)} />}
    <div className="cw-main"><header className="cw-topbar"><div className="cw-breadcrumb"><button className="cw-menu" aria-label="Open control navigation" onClick={() => setMenu(true)}><Menu size={20} /></button><strong>{current.label}</strong></div><div className="cw-topbar-right"><span className="cw-tag">{preview ? "LAYOUT PREVIEW" : "ADMIN ACCESS"}</span><AccountActions preview={preview} /></div></header>
      <main className="cw-content">{preview && <div className="cw-banner">Layout preview only. No account data or admin operations are available.</div>}
        <div className="cw-page-heading"><div><p className="cw-eyebrow">COYN BOOSTER / CONTROL</p><h1>{current.label}</h1><p>One console. Clear account and website controls.</p></div>{!preview && <button className="cw-secondary" onClick={() => void refresh()}>Refresh</button>}</div>
        {error && <p role="alert" className="cw-notice">{error}</p>}
        {tab === "overview" && <><MonitorOverview preview={preview} onSetup={() => selectTab("connection")} /><div className="cw-metrics">{[["Members", overview?.members], ["Support tickets", overview?.supportTickets], ["Open tickets", overview?.openTickets], ["Website", overview ? overview.maintenance ? "Paused" : "Open" : null]].map(([label, value]) => <article className="cw-metric" key={String(label)}><div>{label}</div><strong>{value ?? "—"}</strong><small>{preview ? "No sample totals" : "Current website records"}</small></article>)}</div><section className="cw-panel"><h2>Administration</h2><div className="cw-actions"><button className="cw-secondary" onClick={() => selectTab("members")}>Users, roles & website availability</button><button className="cw-secondary" onClick={() => selectTab("support")}>Support tickets</button><Link to="/home" className="cw-secondary">Dashboard, broker connection & profile</Link></div><p className="cw-help">Legacy RFG/EazyXPro records have not been imported. Counts come from the current database, not your reference screenshots.</p></section></>}
        {tab === "members" && <section className="cw-panel">{preview ? <p>Member management is private. Sign in as a verified owner to view real members.</p> : <OwnerManagement />}</section>}
        {tab === "support" && <section className="cw-panel"><h2>Support tickets</h2>{tickets.length ? tickets.map((ticket) => <article key={ticket.id} className="mt-5 rounded-lg border border-white/15 p-4"><h3>{ticket.subject}</h3><p className="my-3 whitespace-pre-wrap text-sm text-zinc-300">{ticket.message}</p><label className="cw-field"><span>Status</span><select value={ticket.status} onChange={async (event) => { try { const r = await memberFetch(`/api/cb/owner/tickets/${ticket.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ status: event.target.value }) }); if (!r.ok) throw new Error(); await loadTickets(); } catch { setError("Ticket update was not confirmed."); } }}><option value="open">Open</option><option value="in_progress">In progress</option><option value="resolved">Resolved</option></select></label></article>) : <p className="cw-help">{preview ? "No private ticket data in layout preview." : "No tickets loaded."}</p>}</section>}
        {tab === "plans" && <section className="cw-panel"><span className="cw-tag">COMING SOON</span><h2 className="mt-4">Subscriptions & payments</h2><p className="cw-help">No checkout, subscription enforcement or payment collection is enabled. Administrators retain website access without buying a plan.</p></section>}
        {tab === "ai" && <TradingAiStatus preview={preview} />}
        {tab === "connection" && <><VpsConnection preview={preview} /><AdminMonitorSetup preview={preview} /><section className="cw-panel"><h2>Broker connection</h2><p className="cw-help">One secure place to manage your Exness MT5 connection.</p><h3 className="mt-6 font-semibold">MT5 WebRequest setup</h3><p className="cw-help">For desktop MetaTrader 5 on your Windows VPS. In MT5 Options → Experts, enable Allow WebRequest for listed URL and add:</p><div className="cw-webrequest">https://www.coynbooster.site</div><button className="cw-secondary mt-4" onClick={async () => { try { await navigator.clipboard.writeText("https://www.coynbooster.site"); setError("Trusted MT5 origin copied. This does not establish a connection."); } catch { setError("Copy the displayed URL manually."); } }}>Copy MT5 URL</button><ol className="cw-mt5-steps mt-5"><li>Keep Algo Trading and DLL imports off for the current monitoring-only EA.</li><li>Heartbeat: <code>https://www.coynbooster.site/api/cb/bridge/heartbeat</code></li><li>BridgeToken must be generated by authenticated backend setup, not copied from another provider's key.</li><li>Generate a private monitoring token above, paste it into the EA Inputs, then use Check connection. Order execution remains disabled.</li></ol><p className="cw-help">Do not enter a VPS password, broker password or RDP address in the WebRequest list. The root domain redirects to www; use the final hostname directly. Python and chart-EA integration paths must not compete for the same account.</p></section></>}
        {tab === "robot" && <section className="cw-panel"><span className="cw-tag cw-tag-amber">INACTIVE</span><h2 className="mt-4">Automated execution</h2><p className="cw-help">The website-to-MT5 execution channel is unfinished. No manual strategy configuration draft is shown as a functioning robot. Website maintenance is not a terminal emergency stop.</p><Link to="/ea" className="cw-primary mt-5">Open trading bot · Start / Stop</Link></section>}
        <footer className="cw-footer"><span>CB Control · Private administration</span><Link to="/">Home</Link></footer>
      </main>
    </div>
  </div>;
}
