import { AdminWorkerTools } from "./AdminWorkerTools";
import { VpsConnection } from "./VpsConnection";
import { TradingAiStatus } from "./TradingAiStatus";
import { AccountActions } from "./AccountActions";
import { MonitorOverview } from "./MonitorOverview";
import { AdminMonitorSetup } from "./AdminMonitorSetup";
import { TickwireReadOnlyStatus } from "./TickwireReadOnlyStatus";
import { TickwireDemoExecutionPanel } from "./TickwireDemoExecutionPanel";
import { SandboxEnginePanel } from "./SandboxEnginePanel";
import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Activity, Bot, CreditCard, LayoutDashboard, LifeBuoy, Menu, Settings, Users, X } from "lucide-react";
import { OwnerManagement } from "./OwnerManagement";
import { memberFetch, useSiteAuth } from "./SiteAuth";
import { CBMark } from "./shared";
import "./workspace.css";
import { BOT_STRATEGY_TOGGLES, BOT_TOGGLES, DEFAULT_BOT_SWITCHES, normalizeBotSwitches, type BotStrategyToggle, type BotSwitches } from "../../lib/bot-switches";

type Tab = "overview" | "members" | "support" | "ai" | "plans" | "robot" | "strategies" | "connection";
const tabs = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "connection", label: "VPS & Tokens", icon: Settings },
  { id: "members", label: "Users & Site", icon: Users },
  { id: "robot", label: "Robot Controls", icon: Bot },
  { id: "strategies", label: "Strategies", icon: Activity },
  { id: "plans", label: "Plans", icon: CreditCard },
  { id: "support", label: "Support", icon: LifeBuoy },
] as const;
type Overview = { members: number; supportTickets: number; openTickets: number; maintenance: boolean };
type TradePolicy = {
  defaultLotSize: number;
  maxOrders: number;
  highLotWarningThreshold: number;
  currencyTargets: Record<string, number>;
  orderLimitEnabled: boolean;
  riskLimitEnabled: boolean;
  riskLimitPercent: number;
  spreadFilterEnabled: boolean;
  maxSpreadPoints: number;
  maxCryptoSpreadPoints: number;
  breakEvenTriggerUsd: number;
  breakEvenLockUsd: number;
  basketCloseTargets: Record<string, number>;
  switches: BotSwitches;
  updatedAt?: string | null;
};
const POLICY_CURRENCIES = ["USD", "ZAR", "INR", "NGN", "GBP", "EUR"] as const;
const DEFAULT_POLICY: TradePolicy = {
  defaultLotSize: 0.05,
  maxOrders: 1,
  highLotWarningThreshold: 0.05,
  currencyTargets: { USD: 5.8, ZAR: 105, INR: 490, NGN: 9200, GBP: 4.6, EUR: 5.35 },
  orderLimitEnabled: true,
  riskLimitEnabled: true,
  riskLimitPercent: 1,
  spreadFilterEnabled: true,
  maxSpreadPoints: 120,
  maxCryptoSpreadPoints: 450,
  breakEvenTriggerUsd: 1,
  breakEvenLockUsd: 0.5,
  basketCloseTargets: {},
  switches: DEFAULT_BOT_SWITCHES,
};
export function ControlConsole({ preview = false }: { preview?: boolean }) {
  const { user } = useSiteAuth();
  const [tab, setTab] = useState<Tab>("overview"), [menu, setMenu] = useState(false);
  const [overview, setOverview] = useState<Overview | null>(null), [error, setError] = useState("");
  const [tickets, setTickets] = useState<{ id: string; subject: string; message: string; status: string }[]>([]);
  const [strategyLeaders, setStrategyLeaders] = useState<{ name: string; count: number }[]>([]);
  const [policy, setPolicy] = useState<TradePolicy>(DEFAULT_POLICY);
  const [policyLoaded, setPolicyLoaded] = useState(false);
  const [policyBusy, setPolicyBusy] = useState(false);
  const [policyNote, setPolicyNote] = useState("");
  const [basketSymbolDraft, setBasketSymbolDraft] = useState("");
  const [basketTargetDraft, setBasketTargetDraft] = useState("");
  async function loadTradePolicy() {
    if (preview) return;
    try {
      const [policyRes, twRes] = await Promise.all([
        memberFetch("/api/cb/owner/trade-policy"),
        memberFetch("/api/cb/owner/tickwire-engine"),
      ]);
      const pData = await policyRes.json();
      if (policyRes.ok && pData && typeof pData.defaultLotSize === "number") {
        setPolicy({
          defaultLotSize: pData.defaultLotSize,
          maxOrders: pData.maxOrders,
          highLotWarningThreshold: pData.highLotWarningThreshold,
          currencyTargets: { ...DEFAULT_POLICY.currencyTargets, ...(pData.currencyTargets || {}) },
          orderLimitEnabled: pData.orderLimitEnabled !== false,
          riskLimitEnabled: pData.riskLimitEnabled !== false,
          riskLimitPercent: Number(pData.riskLimitPercent) || DEFAULT_POLICY.riskLimitPercent,
          spreadFilterEnabled: pData.spreadFilterEnabled !== false,
          maxSpreadPoints: Number(pData.maxSpreadPoints) || DEFAULT_POLICY.maxSpreadPoints,
          maxCryptoSpreadPoints: Number(pData.maxCryptoSpreadPoints) || DEFAULT_POLICY.maxCryptoSpreadPoints,
          breakEvenTriggerUsd: Number(pData.breakEvenTriggerUsd) || DEFAULT_POLICY.breakEvenTriggerUsd,
          breakEvenLockUsd: Number(pData.breakEvenLockUsd) || DEFAULT_POLICY.breakEvenLockUsd,
          basketCloseTargets: pData.basketCloseTargets && typeof pData.basketCloseTargets === "object" ? pData.basketCloseTargets : {},
          switches: normalizeBotSwitches(pData.switches),
          updatedAt: pData.updatedAt ?? null,
        });
        setPolicyLoaded(true);
      }
      if (twRes.ok) {
        const twData = await twRes.json().catch(() => null);
        if (twData && Array.isArray(twData.strategyLeaderboard)) setStrategyLeaders(twData.strategyLeaderboard);
      }
    } catch { /* Keep defaults until verified policy data loads. */ }
  }
  async function saveTradePolicy() {
    if (preview) return;
    setPolicyBusy(true);
    setPolicyNote("");
    try {
      const response = await memberFetch("/api/cb/owner/trade-policy", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          defaultLotSize: policy.defaultLotSize,
          maxOrders: policy.maxOrders,
          highLotWarningThreshold: policy.highLotWarningThreshold,
          currencyTargets: policy.currencyTargets,
          orderLimitEnabled: policy.orderLimitEnabled,
          riskLimitEnabled: policy.riskLimitEnabled,
          riskLimitPercent: policy.riskLimitPercent,
          spreadFilterEnabled: policy.spreadFilterEnabled,
          maxSpreadPoints: policy.maxSpreadPoints,
          maxCryptoSpreadPoints: policy.maxCryptoSpreadPoints,
          breakEvenTriggerUsd: policy.breakEvenTriggerUsd,
          breakEvenLockUsd: policy.breakEvenLockUsd,
          basketCloseTargets: policy.basketCloseTargets,
          switches: policy.switches,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not save trade settings.");
      setPolicy({
        defaultLotSize: data.defaultLotSize,
        maxOrders: data.maxOrders,
        highLotWarningThreshold: data.highLotWarningThreshold,
        currencyTargets: { ...DEFAULT_POLICY.currencyTargets, ...(data.currencyTargets || {}) },
        orderLimitEnabled: data.orderLimitEnabled !== false,
        riskLimitEnabled: data.riskLimitEnabled !== false,
        riskLimitPercent: Number(data.riskLimitPercent) || DEFAULT_POLICY.riskLimitPercent,
        spreadFilterEnabled: data.spreadFilterEnabled !== false,
        maxSpreadPoints: Number(data.maxSpreadPoints) || DEFAULT_POLICY.maxSpreadPoints,
        maxCryptoSpreadPoints: Number(data.maxCryptoSpreadPoints) || DEFAULT_POLICY.maxCryptoSpreadPoints,
        breakEvenTriggerUsd: Number(data.breakEvenTriggerUsd) || DEFAULT_POLICY.breakEvenTriggerUsd,
        breakEvenLockUsd: Number(data.breakEvenLockUsd) || DEFAULT_POLICY.breakEvenLockUsd,
        basketCloseTargets: data.basketCloseTargets && typeof data.basketCloseTargets === "object" ? data.basketCloseTargets : {},
        switches: normalizeBotSwitches(data.switches),
        updatedAt: data.updatedAt ?? null,
      });
      setPolicyLoaded(true);
      setPolicyNote(`Saved global trade policies${data.updatedAt ? ` at ${new Date(data.updatedAt).toLocaleString()}` : ""}. The demo worker applies them on its next cycle.`);
    } catch (err) {
      setPolicyNote(err instanceof Error ? err.message : "Could not save trade settings.");
    } finally {
      setPolicyBusy(false);
    }
  }
  async function saveStrategySelection() {
    if (preview || !policyLoaded) return;
    setPolicyBusy(true);
    setPolicyNote("");
    try {
      const response = await memberFetch("/api/cb/owner/trade-policy", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ switches: policy.switches }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not save strategy selection.");
      setPolicy((current) => ({
        ...current,
        switches: normalizeBotSwitches(data.switches),
        updatedAt: data.updatedAt ?? null,
      }));
      setPolicyNote("Strategy selection saved. The demo worker applies it on its next cycle.");
    } catch (err) {
      setPolicyNote(err instanceof Error ? err.message : "Could not save strategy selection.");
    } finally {
      setPolicyBusy(false);
    }
  }
  function setStrategyAlone(strategyId: BotStrategyToggle) {
    setPolicy((current) => ({
      ...current,
      switches: {
        ...current.switches,
        ...Object.fromEntries(BOT_STRATEGY_TOGGLES.map(([key]) => [key, key === strategyId])),
      },
    }));
    setPolicyNote("Selection changed. Save the strategy selection to apply it.");
  }
  function pauseAllStrategies() {
    setPolicy((current) => ({
      ...current,
      switches: {
        ...current.switches,
        ...Object.fromEntries(BOT_STRATEGY_TOGGLES.map(([key]) => [key, false])),
      },
    }));
    setPolicyNote("All strategy entries are paused. Save the strategy selection to apply it.");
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
  useEffect(() => { void refresh(); void loadTradePolicy(); }, [preview]);
  useEffect(() => { if (tab === "support") void loadTickets(); if (tab === "robot" || tab === "strategies") void loadTradePolicy(); }, [tab]);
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
      <div className="cw-sidebar-bottom"><p className="cw-nav-label">YOUR BOT</p><div className="cw-stack"><Link to="/home" preload="intent" className="cw-primary cw-full">Open Bot Dashboard</Link></div><p className="cw-help">Administrator access has no subscription charge.</p></div>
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
          <TickwireReadOnlyStatus preview={preview} />
          <section className="cw-panel">
            <h2>Your VPS &amp; MQ5 Tokens (Safe &amp; Preserved)</h2>
            <p className="cw-help">Your existing tokens in the database are <strong>never deleted</strong> by website updates. If your Python Windows VPS worker is already connected, you do <strong>not</strong> need to generate a new MQ5 token — only generate a new token if you want to rotate credentials.</p>
          </section>
          <VpsConnection preview={preview} />
          <AdminWorkerTools preview={preview} />
          <details className="cw-panel" open>
            <summary className="cursor-pointer font-semibold text-white">Optional: MQ5 Chart Monitor Token &amp; WebRequest Setup</summary>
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
        {tab === "strategies" && <div className="space-y-5 cb-fade-in">
          <section className="cw-panel space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="cw-tag">ADMIN / OWNER CONTROLS</span>
              <span className="rounded-full border border-sky-500/40 bg-sky-500/15 px-3 py-1 text-xs font-semibold text-sky-300">Demo worker only</span>
            </div>
            <h2>Strategies</h2>
            <p className="cw-help">
              Each listed entry rule is evaluated separately. One enabled rule can run alone. If enabled rules signal the same direction, the highest-scoring candidate is used for one entry. If they signal opposite directions, the worker skips the entry and reports the conflict.
            </p>
            <p className="rounded-lg border border-white/10 bg-black/40 p-3 text-xs text-zinc-300">
              <strong className="text-white">{BOT_STRATEGY_TOGGLES.filter(([key]) => policy.switches[key]).length} of {BOT_STRATEGY_TOGGLES.length} entry rules enabled.</strong>{" "}
              All current rules use completed M1 candles; the worker checks on its cycle. It will wait when no setup qualifies. It cannot promise a trade or fill within 60 seconds.
            </p>
            <div className="grid gap-3 lg:grid-cols-2">
              {BOT_STRATEGY_TOGGLES.map(([key, label, help]) => (
                <article key={key} className="rounded-xl border border-white/10 bg-black/45 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-bold text-white">{label}</h3>
                      <p className="mt-1 text-xs leading-5 text-zinc-400">{help}</p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-label={label}
                      aria-checked={policy.switches[key]}
                      disabled={!policyLoaded || policyBusy || preview}
                      onClick={() => {
                        setPolicy((current) => ({ ...current, switches: { ...current.switches, [key]: !current.switches[key] } }));
                        setPolicyNote("Selection changed. Save the strategy selection to apply it.");
                      }}
                      className={`shrink-0 rounded-full px-3 py-1.5 text-[10px] font-bold ${policy.switches[key] ? "bg-emerald-500/20 text-emerald-200" : "bg-white/10 text-zinc-300"} disabled:opacity-50`}
                    >
                      {policy.switches[key] ? "ON" : "OFF"}
                    </button>
                  </div>
                  <button
                    type="button"
                    disabled={!policyLoaded || policyBusy || preview}
                    onClick={() => setStrategyAlone(key)}
                    className="cw-secondary mt-3"
                  >
                    Run only this strategy
                  </button>
                </article>
              ))}
            </div>
            <section className="rounded-xl border border-amber-400/25 bg-amber-950/15 p-4">
              <h3 className="text-sm font-bold text-amber-100">Advanced one-tick candidate — research only</h3>
              <p className="mt-2 text-xs leading-5 text-amber-100/80">
                This candidate combines completed M5 direction, a confirmed M1 liquidity sweep and inverted fair-value-gap retest, then a fresh tick trigger. Its proposed trail advances in one broker-price-tick steps only after modeled costs, and still obeys the broker stop/freeze distance. It is not connected to order entry; the existing worker has no verified tick-to-broker latency or out-of-sample results for it.
              </p>
              <p className="mt-2 text-xs text-amber-100/80">The old fast M1 breakout above is explicitly labeled legacy and is not true HFT. Neither rule guarantees a profit, one-tick gain, immediate fill, or sub-minute trade.</p>
            </section>
            <div className="flex flex-wrap items-center gap-3">
              <button type="button" className="cw-secondary" disabled={!policyLoaded || policyBusy || preview} onClick={pauseAllStrategies}>Pause all strategies</button>
              <button type="button" className="cw-primary" disabled={!policyLoaded || policyBusy || preview} onClick={() => void saveStrategySelection()}>
                {policyBusy ? "Saving..." : "Save strategy selection"}
              </button>
              {!policyLoaded && <span role="status" className="cw-help">Saved strategy settings have not loaded. Controls stay disabled to protect the current selection.</span>}
            </div>
            {policyNote && <p role="status" className="cw-notice">{policyNote}</p>}
            {policy.updatedAt && <p className="text-[10px] text-zinc-500">Last saved: {new Date(policy.updatedAt).toLocaleString()}</p>}
          </section>
        </div>}
        {tab === "robot" && <div className="space-y-5 cb-fade-in">
          <section className="cw-panel space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="cw-tag">ADMIN / MENTOR ONLY</span>
            <span className="rounded-full border border-sky-500/40 bg-sky-500/15 px-3 py-1 text-xs font-semibold text-sky-300">Local-first · optional RouterLab review</span>
          </div>
          <h2>Robot Controls</h2>
          <p className="cw-help">The strategy selection is managed in the dedicated Strategies section. When enabled, RouterLab reviews only a locally qualified demo candidate; it cannot place orders or bypass execution or risk checks.</p>

          <div className="mt-6 space-y-4 border-t border-white/10 pt-5">
            <div>
              <h3 className="text-base font-bold text-white">Global Trading Policies</h3>
              <p className="mt-1 text-xs text-zinc-400">
                These settings apply to the owner-bound Tickwire demo engine, not separate member broker terminals.
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <section className="space-y-3 rounded-xl border border-white/10 bg-black/45 p-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h4 className="text-xs font-bold text-white">Spread filter</h4>
                    <p className="text-[10px] text-zinc-400">Pause entries when the spread is too large compared with the stop loss.</p>
                  </div>
                  <button
                    type="button"
                    aria-pressed={policy.spreadFilterEnabled}
                    onClick={() => setPolicy((p) => ({ ...p, spreadFilterEnabled: !p.spreadFilterEnabled }))}
                    className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${policy.spreadFilterEnabled ? "bg-emerald-500/20 text-emerald-200" : "bg-white/10 text-zinc-300"}`}
                  >
                    {policy.spreadFilterEnabled ? "ON" : "OFF"}
                  </button>
                </div>
                <p className="text-[10px] text-amber-200/80">OFF ignores spread completely. Other filters have their own switches below.</p>
                <label className="grid gap-1 text-[10px] font-semibold text-zinc-300">
                  Max spread (% of stop-loss distance)
                  <input
                    type="number"
                    min="5"
                    max="20"
                    step="1"
                    disabled={!policy.spreadFilterEnabled}
                    value={policy.switches.spreadMaxStopPercent}
                    onChange={(e) => setPolicy((p) => ({ ...p, switches: { ...p.switches, spreadMaxStopPercent: Math.max(5, Math.min(20, Number(e.target.value) || 12)) } }))}
                    className="h-9 rounded-lg border border-white/15 bg-black/80 px-2 text-xs text-white outline-none focus:border-red-500 disabled:opacity-50"
                  />
                </label>
                <p className="text-[10px] text-zinc-400">
                  Works for every symbol and price format. Fixed points below apply only when "Also use a fixed spread ceiling in points" is ON.
                </p>
                <label className="grid gap-1 text-[10px] font-semibold text-zinc-300">
                  Gold, forex &amp; indices (points)
                  <input
                    type="number"
                    min="1"
                    max="10000"
                    step="1"
                    disabled={!policy.spreadFilterEnabled || !policy.switches.spreadPointsCeiling}
                    value={policy.maxSpreadPoints}
                    onChange={(e) => setPolicy((p) => ({ ...p, maxSpreadPoints: Math.max(1, Math.min(10000, Math.round(Number(e.target.value) || 1))) }))}
                    className="h-9 rounded-lg border border-white/15 bg-black/80 px-2 text-xs text-white outline-none focus:border-red-500 disabled:opacity-50"
                  />
                </label>
                <label className="grid gap-1 text-[10px] font-semibold text-zinc-300">
                  Crypto (points)
                  <input
                    type="number"
                    min="1"
                    max="10000"
                    step="1"
                    disabled={!policy.spreadFilterEnabled || !policy.switches.spreadPointsCeiling}
                    value={policy.maxCryptoSpreadPoints}
                    onChange={(e) => setPolicy((p) => ({ ...p, maxCryptoSpreadPoints: Math.max(1, Math.min(10000, Math.round(Number(e.target.value) || 1))) }))}
                    className="h-9 rounded-lg border border-white/15 bg-black/80 px-2 text-xs text-white outline-none focus:border-red-500 disabled:opacity-50"
                  />
                </label>
              </section>
              <section className="space-y-3 rounded-xl border border-white/10 bg-black/45 p-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h4 className="text-xs font-bold text-white">Order limit</h4>
                    <p className="text-[10px] text-zinc-400">Shared maximum open demo orders.</p>
                  </div>
                  <button
                    type="button"
                    aria-pressed={policy.orderLimitEnabled}
                    onClick={() => setPolicy((p) => ({ ...p, orderLimitEnabled: !p.orderLimitEnabled }))}
                    className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${policy.orderLimitEnabled ? "bg-emerald-500/20 text-emerald-200" : "bg-white/10 text-zinc-300"}`}
                  >
                    {policy.orderLimitEnabled ? "ON" : "OFF"}
                  </button>
                </div>
                <label className="grid gap-1 text-[10px] font-semibold text-zinc-300">
                  Maximum open orders (1–200)
                  <input
                    type="number"
                    min="1"
                    max="200"
                    step="1"
                    disabled={!policy.orderLimitEnabled}
                    value={policy.maxOrders}
                    onChange={(e) => setPolicy((p) => ({ ...p, maxOrders: Math.max(1, Math.min(200, Math.round(Number(e.target.value) || 1))) }))}
                    className="h-9 rounded-lg border border-white/15 bg-black/80 px-2 text-xs text-white outline-none focus:border-red-500 disabled:opacity-50"
                  />
                </label>
                <p className="text-[10px] text-amber-200/80">OFF removes this Admin cap only. The hard risk-mode open-position ceiling (up to 6) and broker, margin, and stop-loss checks remain.</p>
              </section>
              <section className="space-y-3 rounded-xl border border-white/10 bg-black/45 p-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h4 className="text-xs font-bold text-white">Risk limit</h4>
                    <p className="text-[10px] text-zinc-400">Configurable stop-risk budget for new orders.</p>
                  </div>
                  <button
                    type="button"
                    aria-pressed={policy.riskLimitEnabled}
                    onClick={() => setPolicy((p) => ({ ...p, riskLimitEnabled: !p.riskLimitEnabled }))}
                    className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${policy.riskLimitEnabled ? "bg-emerald-500/20 text-emerald-200" : "bg-white/10 text-zinc-300"}`}
                  >
                    {policy.riskLimitEnabled ? "ON" : "OFF"}
                  </button>
                </div>
                <label className="grid gap-1 text-[10px] font-semibold text-zinc-300">
                  Maximum stop-risk budget (% of session starting balance)
                  <input
                    type="number"
                    min="0.1"
                    max="2"
                    step="0.1"
                    disabled={!policy.riskLimitEnabled}
                    value={policy.riskLimitPercent}
                    onChange={(e) => setPolicy((p) => ({ ...p, riskLimitPercent: Math.max(0.1, Math.min(2, Number(e.target.value) || 0.1)) }))}
                    className="h-9 rounded-lg border border-white/15 bg-black/80 px-2 text-xs text-white outline-none focus:border-red-500 disabled:opacity-50"
                  />
                </label>
                  <p className="text-[10px] text-amber-200/80">OFF disables only this configurable budget. Hard per-trade and risk-mode basket limits, demo-only checks, broker rules, and Stop Loss remain enforced. Gaps or slippage can exceed thresholds.</p>
              </section>
            </div>
            <section className="space-y-3 rounded-xl border border-white/10 bg-black/45 p-3">
              <div>
                <h4 className="text-xs font-bold text-white">Bot switches</h4>
                <p className="text-[10px] text-zinc-400">
                  Tap to turn on or off, then press Save. Always on: demo account only, hard per-trade and basket risk limits, a stop loss on every order, broker margin and volume rules, duplicate-order protection.
                </p>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                {BOT_TOGGLES.map(([key, label, help]) => (
                  <button
                    key={key}
                    type="button"
                    role="switch"
                    aria-checked={policy.switches[key]}
                    onClick={() => setPolicy((p) => ({ ...p, switches: { ...p.switches, [key]: !p.switches[key] } }))}
                    className="flex items-center justify-between gap-3 rounded-lg border border-white/10 bg-black/60 p-2.5 text-left"
                  >
                    <span>
                      <span className="block text-xs font-bold text-white">{label}</span>
                      <span className="block text-[10px] text-zinc-400">{help}</span>
                    </span>
                    <span className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-bold ${policy.switches[key] ? "bg-emerald-500/20 text-emerald-200" : "bg-white/10 text-zinc-300"}`}>
                      {policy.switches[key] ? "ON" : "OFF"}
                    </span>
                  </button>
                ))}
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                {([
                  ["ordersPerSignal", "Orders per entry (0 = fill the order limit)", 100],
                  ["dailyLossLimitPercent", "Daily loss limit (% of today's opening balance)", 20],
                  ["symbolBasketLossUsd", "Per-symbol loss limit in USD (closes that symbol's trades, 0 = off)", 10000000],
                ] as const).map(([key, label, max]) => (
                  <label key={key} className="grid gap-1 text-[10px] font-semibold text-zinc-300">
                    {label}
                    <input
                      type="number"
                      min={key === "dailyLossLimitPercent" ? 0.5 : 0}
                      max={max}
                      step={key === "ordersPerSignal" ? 1 : "any"}
                      value={policy.switches[key]}
                      onChange={(e) => {
                        const min = key === "dailyLossLimitPercent" ? 0.5 : 0;
                        const value = Math.max(min, Math.min(max, Number(e.target.value) || min));
                        setPolicy((p) => ({ ...p, switches: { ...p.switches, [key]: key === "ordersPerSignal" ? Math.round(value) : value } }));
                      }}
                      className="h-9 rounded-lg border border-white/15 bg-black/80 px-2 text-xs text-white outline-none focus:border-red-500"
                    />
                  </label>
                ))}
              </div>
            </section>
            <section className="grid gap-3 rounded-xl border border-white/10 bg-black/45 p-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <h4 className="text-xs font-bold text-white">USD break-even protection</h4>
                <p className="text-[10px] text-zinc-400">
                  Applies per position. The worker uses verified USD account currency, broker tick value, tick size, quote, and stop-distance rules. Unsupported data blocks new entries and never loosens an existing stop. Fixed take-profit stays unchanged.
                </p>
              </div>
              <label className="grid gap-1 text-[10px] font-semibold text-zinc-300">
                Profit trigger per position (USD)
                <input
                  type="number"
                  min="0.01"
                  max="1000000"
                  step="0.01"
                  value={policy.breakEvenTriggerUsd}
                  onChange={(e) => setPolicy((p) => ({ ...p, breakEvenTriggerUsd: Math.max(0.01, Math.min(1_000_000, Number(e.target.value) || 0.01)) }))}
                  className="h-9 rounded-lg border border-white/15 bg-black/80 px-2 text-xs text-white outline-none focus:border-red-500"
                />
                <span className="font-normal text-zinc-500">Default: $1.00</span>
              </label>
              <label className="grid gap-1 text-[10px] font-semibold text-zinc-300">
                Minimum profit to lock in (USD)
                <input
                  type="number"
                  min="0.01"
                  max="1000000"
                  step="0.01"
                  value={policy.breakEvenLockUsd}
                  onChange={(e) => setPolicy((p) => ({ ...p, breakEvenLockUsd: Math.max(0.01, Math.min(1_000_000, Number(e.target.value) || 0.01)) }))}
                  className="h-9 rounded-lg border border-white/15 bg-black/80 px-2 text-xs text-white outline-none focus:border-red-500"
                />
                <span className="font-normal text-zinc-500">Default: $0.50</span>
              </label>
            </section>
            <section className="space-y-3 rounded-xl border border-white/10 bg-black/45 p-3">
              <div>
                <h4 className="text-xs font-bold text-white">Per-symbol basket close targets</h4>
                <p className="text-[10px] text-zinc-400">
                  When one symbol’s combined open profit reaches its USD target, the worker closes and verifies only that symbol’s positions and pending orders. Other symbols remain untouched. A zero target disables that symbol.
                </p>
              </div>
              <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
                <label className="grid gap-1 text-[10px] font-semibold text-zinc-300">
                  Symbol
                  <input
                    value={basketSymbolDraft}
                    onChange={(e) => setBasketSymbolDraft(e.target.value.toUpperCase())}
                    maxLength={32}
                    placeholder="XAUUSD"
                    className="h-9 rounded-lg border border-white/15 bg-black/80 px-2 text-xs text-white outline-none focus:border-red-500"
                  />
                </label>
                <label className="grid gap-1 text-[10px] font-semibold text-zinc-300">
                  Combined open-profit target (USD)
                  <input
                    type="number"
                    min="0.01"
                    max="10000000"
                    step="0.01"
                    value={basketTargetDraft}
                    onChange={(e) => setBasketTargetDraft(e.target.value)}
                    placeholder="Example: 10.00"
                    className="h-9 rounded-lg border border-white/15 bg-black/80 px-2 text-xs text-white outline-none focus:border-red-500"
                  />
                </label>
                <button
                  type="button"
                  className="cw-secondary self-end"
                  onClick={() => {
                    const sym = basketSymbolDraft.trim().toUpperCase();
                    const target = Number(basketTargetDraft);
                    if (!/^[A-Z0-9._\-\s]{2,32}$/.test(sym) || !Number.isFinite(target) || target <= 0 || target > 10_000_000) {
                      setPolicyNote("Enter a valid symbol and a USD target greater than zero.");
                      return;
                    }
                    setPolicy((p) => ({ ...p, basketCloseTargets: { ...p.basketCloseTargets, [sym]: Math.round(target * 100) / 100 } }));
                    setBasketSymbolDraft("");
                    setBasketTargetDraft("");
                    setPolicyNote("");
                  }}
                >
                  Add target
                </button>
              </div>
              {Object.entries(policy.basketCloseTargets).length > 0 ? (
                <div className="space-y-2">
                  {Object.entries(policy.basketCloseTargets).sort(([a], [b]) => a.localeCompare(b)).map(([sym, target]) => (
                    <div key={sym} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-black/60 px-3 py-2">
                      <strong className="text-xs text-white">{sym}</strong>
                      <span className="text-xs text-zinc-300">${Number(target).toFixed(2)} USD</span>
                      <button
                        type="button"
                        className="text-xs font-semibold text-red-300 hover:text-red-200"
                        aria-label={`Remove ${sym} basket target`}
                        onClick={() => setPolicy((p) => {
                          const basketCloseTargets = { ...p.basketCloseTargets };
                          delete basketCloseTargets[sym];
                          return { ...p, basketCloseTargets };
                        })}
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
              ) : <p className="text-[10px] text-zinc-500">No per-symbol basket targets are configured.</p>}
            </section>
            <label className="grid max-w-sm gap-1 text-xs font-semibold text-zinc-300">
              <span>High-lot warning above</span>
              <input
                type="number"
                min="0.01"
                step="0.01"
                value={policy.highLotWarningThreshold}
                onChange={(e) => setPolicy((p) => ({ ...p, highLotWarningThreshold: Number(e.target.value) || 0.05 }))}
                className="h-10 rounded-xl border border-white/15 bg-black/80 px-3 text-xs text-white outline-none focus:border-red-500"
              />
            </label>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={policyBusy || preview || !policyLoaded}
                onClick={() => void saveTradePolicy()}
                className="cw-primary"
              >
                {policyBusy ? "Saving..." : "Save Global Policies"}
              </button>
              <Link to="/home" className="cw-secondary">Open /home Bot Controls →</Link>
            </div>
            {policy.updatedAt && <p className="text-[10px] text-zinc-500">Last saved: {new Date(policy.updatedAt).toLocaleString()}</p>}
            {!policyLoaded && <p role="status" className="cw-notice">Saved global policies have not loaded. Saving is disabled to avoid overwriting the current settings.</p>}
            {policyNote && <p role="status" className="cw-notice">{policyNote}</p>}
          </div>

          {/* Strategy Performance Leaderboard */}
          <div className="mt-6 space-y-3 border-t border-white/10 pt-5">
            <div>
              <h3 className="text-base font-bold text-white">Strategy Confluence Leaderboard</h3>
              <p className="mt-1 text-xs text-zinc-400">
                Counts recorded playbook confirmations on demo scans. These are activity counts, not profit results or proof of a winning strategy.
              </p>
            </div>
            {strategyLeaders.length > 0 ? (
              <div className="grid gap-2 sm:grid-cols-2">
                {strategyLeaders.map((item, idx) => (
                  <div key={item.name} className="flex items-center justify-between rounded-xl border border-white/10 bg-black/50 px-3 py-2 text-xs">
                    <span className="font-semibold text-zinc-100">
                      #{idx + 1} · {item.name}
                    </span>
                    <span className="rounded-full bg-red-600/20 px-2 py-0.5 font-mono text-[11px] font-bold text-red-300">
                      {item.count} trigger{item.count === 1 ? "" : "s"}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-zinc-500">
                Start the demo bot to record live strategy confluence performance here.
              </p>
            )}
          </div>
        </section>
        <TickwireDemoExecutionPanel preview={preview} />
        <SandboxEnginePanel />
        </div>}
        <footer className="cw-footer"><span>CB Control · Private administration</span><Link to="/">Home</Link></footer>
      </main>
    </div>
  </div>;
}
