import { memberFetch } from "./SiteAuth";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Activity, ArrowRight, Award, Bot, Check, ChevronRight, CircleHelp, Download, LayoutDashboard, Link2, LogOut, Menu, Settings2, ShieldCheck, Sparkles, X } from "lucide-react";
import { CBMark } from "./shared";
import { ClientConnectStep, type ClientBotState } from "./CBMemberPages";
import { currencyFlag, downloadCertificatePng, printCertificatePdf } from "./certificateExport";
import { CertificateConsent } from "./CertificateShowcase";
import { defaultRiskPolicy, evaluateTradingPreflight, riskPolicySchema, type RiskPolicy } from "@/lib/trading-policy";
import "./workspace.css";

export type WorkspaceSection = "dashboard" | "connection" | "bot" | "certificates" | "settings" | "support";
const navigation = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "connection", label: "Broker connection", icon: Link2 },
  { id: "bot", label: "Trading bot", icon: Bot },
  { id: "certificates", label: "Session certificates", icon: Award },
  { id: "settings", label: "Settings & profile", icon: Settings2 },
  { id: "support", label: "Support", icon: CircleHelp },
] as const;

export const disconnectedWorkspaceState: ClientBotState = {
  connected: false, bridgeMode: "bridge-pending", bridgeLive: false, bridgeNotice: "No verified broker account connected.",
  liveQuote: null, analysis: null, accountNumber: null, accountIdLastFour: null, server: null, isDemo: null,
  botRunning: false, marketMode: "metals_crypto", activeSymbol: "XAUUSDm", lotSize: 0.01, stakeAmount: 1,
  takeProfitUsd: 5, currency: null, balance: null, equity: null, freeMargin: null, usedMargin: null, floatingProfit: null,
  positions: [], history: [], stats: { wins: 0, losses: 0, winRate: null, netClosedProfit: 0 }, lastCommandResult: null,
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
function Panel({ title, description, children, action }: { title: string; description?: string; children: ReactNode; action?: ReactNode }) {
  return <section className="cw-panel"><header className="cw-panel-heading"><div><h2>{title}</h2>{description && <p>{description}</p>}</div>{action}</header>{children}</section>;
}
function Empty({ title, children, icon: Icon = Activity }: { title: string; children: ReactNode; icon?: typeof Activity }) {
  return <div className="cw-empty"><span className="cw-empty-icon"><Icon size={22} /></span><h3>{title}</h3><p>{children}</p></div>;
}
function saveFile(filename: string, value: string, type = "text/plain") {
  const url = URL.createObjectURL(new Blob([value], { type }));
  const a = document.createElement("a"); a.href = url; a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const api = (path: string) => `${import.meta.env.BASE_URL.replace(/\/$/, "")}/api/cb${path}`;

export function MemberWorkspace({ state, preview = false, user, initialSection = "dashboard", onStateUpdated, onSignOut, onSaveName, onManageAccount }: Props) {
  const account = state ?? disconnectedWorkspaceState;
  const [section, setSection] = useState<WorkspaceSection>(initialSection);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notice, setNotice] = useState("");
  const connected = !preview && account.connected && account.bridgeLive;
  const money = (value: number | null) => connected && value !== null && Number.isFinite(value)
    ? `${value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${account.currency ?? ""}` : "—";
  const go = (next: WorkspaceSection) => { setSection(next); setMobileOpen(false); setNotice(""); window.scrollTo({ top: 0, behavior: "auto" }); };
  useEffect(() => {
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") setMobileOpen(false); };
    if (mobileOpen) window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [mobileOpen]);
  useEffect(() => { setSection(initialSection); }, [initialSection]);
  const [ownerAccess, setOwnerAccess] = useState(false);
  const [ownerTickets, setOwnerTickets] = useState<{ id: string; subject: string; message: string; status: string }[]>([]);
  useEffect(() => {
    if (preview) return;
    let active = true;
    memberFetch(api("/account/access")).then((r) => r.json()).then((value) => { if (active) setOwnerAccess(["owner", "admin"].includes(value.role)); }).catch(() => {});
    return () => { active = false; };
  }, [preview, user.id]);
  async function loadOwnerTickets() {
    try { const res = await memberFetch(api("/owner/tickets")); const value = await res.json(); if (!res.ok) throw new Error(value.error); setOwnerTickets(value.tickets); setNotice(`Loaded ${value.tickets.length} support tickets.`); }
    catch (err) { setNotice(err instanceof Error ? err.message : "Owner tools unavailable."); }
  }
  const current = navigation.find((item) => item.id === section)!;
  const sessionRecords = [...(account.sessionHistory ?? []), ...(account.session?.status === "completed" ? [account.session] : [])]
    .filter((session, index, list) => list.findIndex((s) => s.sessionId === session.sessionId) === index);
  async function disconnect() {
    if (preview) { setNotice("No account is connected."); return; }
    if (!window.confirm("Disconnect this account and stop its automation? Existing session history is retained.")) return;
    try {
      const res = await memberFetch(api("/client/disconnect"), { method: "DELETE", credentials: "include" });
      if (!res.ok) throw new Error("The account could not be disconnected. Try again.");
      onStateUpdated?.(await res.json()); setNotice("Account disconnected. Automation is inactive.");
    } catch (error) { setNotice(error instanceof Error ? error.message : "Connection failed."); }
  }
  return <div className="cw-shell">
    <aside className={`cw-sidebar ${mobileOpen ? "cw-sidebar-open" : ""}`} aria-label="Workspace sidebar">
      <div className="cw-brand"><CBMark /><div><strong>COYN BOOSTER</strong><span>TRADING WORKSPACE</span></div><button className="cw-mobile-close" aria-label="Close navigation" onClick={() => setMobileOpen(false)}><X size={20} /></button></div>
      <p className="cw-nav-label">WORKSPACE</p>
      <nav aria-label="Main navigation">{navigation.map(({ id, label, icon: Icon }) => <button key={id} type="button" aria-current={section === id ? "page" : undefined} onClick={() => go(id)} className={section === id ? "cw-nav-active" : ""}><Icon size={18} /><span>{label}</span>{id === "bot" && <i className="cw-nav-dot" />}</button>)}{ownerAccess && <a href="/cb-control-10111-no-access" className="cw-secondary" style={{ marginTop: 12 }}>Administration</a>}</nav>
      <div className="cw-sidebar-bottom"><div className="cw-preview-card"><ShieldCheck size={18} /><strong>{preview ? "Safe preview" : "Safety first"}</strong><p>{preview ? "Explore every section. No real account data or trading actions." : "Real-money automation is disabled. Verify on demo first."}</p></div>
        <button className="cw-account" onClick={() => go("settings")}><span className="cw-avatar">{(user.displayName || "CB").slice(0, 2).toUpperCase()}</span><span><strong>{user.displayName || "Your profile"}</strong><small>{preview ? "Preview workspace" : "Member workspace"}</small></span><ChevronRight size={16} /></button>
      </div>
    </aside>
    {mobileOpen && <button className="cw-scrim" aria-label="Close navigation overlay" onClick={() => setMobileOpen(false)} />}
    <div className="cw-main">
      <header className="cw-topbar"><div className="cw-breadcrumb"><button className="cw-menu" aria-label="Open navigation" onClick={() => setMobileOpen(true)}><Menu size={22} /></button><span>Workspace</span><ChevronRight size={14} /><strong>{current.label}</strong></div><div className="cw-topbar-right"><span className="cw-status"><i />{connected ? "Account verified" : "Not connected"}</span><button className="cw-icon-button" aria-label={preview ? "About preview account" : "Log out"} onClick={() => preview ? setNotice("This is a signed-out preview; no member session exists.") : onSignOut?.()}><LogOut size={17} /></button></div></header>
      <main className="cw-content" id="workspace-content">
        {preview && <div className="cw-banner"><ShieldCheck size={16} /><p><strong>Development preview</strong> — working navigation and local configuration only. Account login, broker orders and ticket submission are disabled. Never enter real credentials here.</p></div>}
        {!preview && ownerAccess && account.bridgeNotice && <div className="cw-banner cw-banner-neutral"><ShieldCheck size={16} /><p>{account.bridgeNotice}</p></div>}
        {notice && <div className="cw-notice" role="status">{notice}</div>}
        <div className="cw-page-heading"><div><p className="cw-eyebrow">COYN BOOSTER / EXNESS MT5</p><h1>{section === "dashboard" ? "Your trading, at a glance." : current.label}</h1><p>{section === "dashboard" ? "A clear view of your account, activity and trading controls." : descriptions[section]}</p></div>{section === "dashboard" && <button className="cw-primary" onClick={() => go("connection")}>{connected ? "Manage connection" : "Connect Exness"}<ArrowRight size={16} /></button>}</div>
        {section === "dashboard" && <>
          <div className="cw-metrics">{[["Account balance", money(account.balance), "Broker-reported balance"], ["Account equity", money(account.equity), "Balance plus floating P&L"], ["Floating P&L", money(account.floatingProfit), "Unrealized positions only"], ["Open positions", connected ? String(account.positions.length) : "—", "Verified broker positions"]].map(([label, value, detail]) => <article key={label} className="cw-metric"><div><span>{label}</span><Activity size={15} /></div><strong>{value}</strong><small>{connected ? detail : "Connect an account to view"}</small></article>)}</div>
          <div className="cw-grid-main"><Panel title="Account performance" description="Closed deals from the provider's reporting window" action={<span className="cw-tag">{connected && account.currency ? currencyFlag(account.currency) + " " + account.currency : "NO DATA"}</span>}>
            <Empty title={connected ? "Chart awaits reconciled snapshots" : "Your performance starts here"}>Your performance will appear after an account is connected and trade records are available.</Empty>
            <div className="cw-panel-footer"><span>Closed P&L</span><strong>{money(account.stats.netClosedProfit)}</strong></div>
          </Panel><Panel title="Trading bot" description="Your strategy control centre" action={<span className="cw-tag cw-tag-amber">INACTIVE</span>}><div className="cw-bot-emblem"><Bot size={34} /></div><h3 className="cw-centered-title">Ready when verified.</h3><p className="cw-centered-copy">{connected ? "Account monitoring is available. MT5 automated execution has not passed its demo release gates." : "Connect and verify an Exness account before requesting any trading activation."}</p><button className="cw-secondary cw-full" onClick={() => go("bot")}>Open bot controls<ChevronRight size={16} /></button></Panel></div>
          <div className="cw-grid-equal"><Panel title="Recent activity" description="Only verified execution records appear here">{connected && account.history.length ? <div className="cw-table-scroll"><table><thead><tr><th>Instrument</th><th>Deal side</th><th>Closed P&L</th></tr></thead><tbody>{account.history.slice(0, 5).map((trade) => <tr key={trade.ticket}><td>{trade.symbol}</td><td>{trade.type}</td><td>{money(trade.profit)}</td></tr>)}</tbody></table></div> : <Empty title="No verified trades yet">Your recent trades will appear here.</Empty>}</Panel>
            <Panel title="Getting started" description="Simple account setup"><ol className="cw-checklist"><li><span>01</span><div><strong>Connect your broker</strong><p>Select Demo and copy your exact Exness server.</p></div><button aria-label="Go to broker connection" onClick={() => go("connection")}><ArrowRight size={17} /></button></li><li><span>02</span><div><strong>Choose your lot size</strong><p>Requested size remains subject to account risk limits.</p></div><button aria-label="Review trading risk controls" onClick={() => go("bot")}><ArrowRight size={17} /></button></li><li><span>03</span><div><strong>Start when available</strong><p>Automatic execution is not enabled yet.</p></div><span className="cw-tag">PENDING</span></li></ol></Panel></div>
        </>}
        {section === "connection" && <><div className="cw-banner cw-banner-neutral"><Link2 size={18} /><p><strong>Exness MT5</strong> · {connected ? `Verified · ${account.server} · ••••${account.accountIdLastFour}` : "Not connected"}.</p><button className="cw-secondary" onClick={() => void disconnect()} disabled={!connected && !preview}>Disconnect</button></div><Panel title={connected ? "Your account is reporting" : "Account connection"} description="Read-only MT5 monitoring"><p className="cw-help">{connected ? "Your chart EA is already sending account updates. You do not need to enter your broker password again." : "Password-based broker login is not available in this website yet. Your administrator can configure the chart connection; do not submit your password here."}</p>{ownerAccess && <a href="/cb-control-10111-no-access" className="cw-primary mt-4">Open administration</a>}<button className="cw-secondary mt-4" onClick={() => go("dashboard")}>View account dashboard</button></Panel></>}
        {section === "bot" && <SimpleBotControls connected={connected} />}
        {section === "certificates" && <Panel title="Session certificates" description="Your own completed, ledger-verified trading sessions"><div className="cw-banner cw-banner-neutral"><ShieldCheck size={17} /><p>Certificates are application session records, not audited profit guarantees. Public sharing requires separate consent. Incomplete or simulated sessions cannot be certified.</p></div>{sessionRecords.length ? <div className="cw-certificate-list">{sessionRecords.map((session) => <article key={session.sessionId}><span className="cw-tag">{session.accountMode.toUpperCase()}</span><h3>{session.sessionId}</h3><p>{session.startedAt.slice(0, 10)} · {session.symbol}</p><div className="cw-actions"><button className="cw-secondary" onClick={() => void downloadCertificatePng({ ...session, currency: account.currency ?? "", holderName: user.displayName })}>PNG</button><button className="cw-secondary" onClick={() => void printCertificatePdf({ ...session, currency: account.currency ?? "", holderName: user.displayName })}>Download PDF</button></div>{!preview && <CertificateConsent sessionId={session.sessionId} holderName={user.displayName} />}</article>)}</div> : <Empty title="Your next verified milestone" icon={Award}>Complete a validated trading session to unlock a certificate. Nothing is published without your permission.</Empty>}</Panel>}
        {section === "settings" && ownerAccess && <Panel title="Administration" description="Private access for your verified account"><a href="/cb-control-10111-no-access" className="cw-primary">Open control dashboard</a></Panel>}
        {section === "settings" && <ProfileSettings preview={preview} user={user} onSaveName={onSaveName} onManageAccount={onManageAccount} />}
        {section === "support" && <SupportSection preview={preview} />}
        {section === "support" && ownerAccess && <Panel title="Owner support management" description="Server-verified owner access. Member accounts cannot call these endpoints."><button className="cw-secondary" onClick={() => void loadOwnerTickets()}>Load all support tickets</button><div className="cw-ticket-list">{ownerTickets.map((ticket) => <article key={ticket.id}><h3>{ticket.subject}</h3><p>{ticket.message}</p><label className="cw-field"><span>Ticket status</span><select value={ticket.status} onChange={async (event) => {
          try { const res = await memberFetch(api(`/owner/tickets/${ticket.id}`), { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ status: event.target.value }) }); if (!res.ok) throw new Error("Ticket update failed."); await loadOwnerTickets(); } catch { setNotice("Ticket update failed; no success confirmed."); }
        }}><option value="open">Open</option><option value="in_progress">In progress</option><option value="resolved">Resolved</option></select></label></article>)}</div></Panel>}

        <footer className="cw-footer"><span>© 2026 Coyn Booster</span><span>Trading involves risk. No guaranteed returns. Real automation disabled.</span></footer>
      </main>
    </div>
  </div>;
}
const descriptions: Record<Exclude<WorkspaceSection, "dashboard">, string> = {
  connection: "Your trading account.",
  bot: "Understand the decision. Review the risk. Stay in control.",
  certificates: "Verified session records. Yours to keep, yours to share.",
  settings: "Your identity, account security and workspace preferences.",
  support: "Get help with setup and account issues. Never send secrets in a ticket.",
};

function SimpleBotControls({ connected }: { connected: boolean }) {
  const [lot, setLot] = useState("0.01");
  const requested = Number(lot);
  const valid = Number.isFinite(requested) && requested >= 0.01 && requested <= 1;
  return <Panel title="Coyn Booster" description="Automatic trading controls" action={<span className="cw-tag cw-tag-amber">INACTIVE</span>}>
    <div className="cw-engine-summary"><span className="cw-engine-icon"><Bot size={32} /></span><div><h3>{connected ? "Connected · Bot inactive" : "Connect your account to begin"}</h3><p>Automatic execution is not available yet. No trade will be placed.</p></div></div>
    <label className="cw-field" style={{ maxWidth: 280 }}><span>Lot size</span><input type="number" min="0.01" max="1" step="0.01" value={lot} onChange={(event) => setLot(event.target.value)} /></label>
    {!valid && <p role="alert" className="cw-form-status">Enter a lot size between 0.01 and 1.</p>}
    <p className="cw-help">Requested size only. Available balance, free margin and broker limits must permit the trade.</p>
    <div className="cw-actions"><button className="cw-primary" disabled>Start · unavailable</button><button className="cw-secondary" disabled>Stop · inactive</button></div>
  </Panel>;
}

function BotControls({ connected, preview, userId }: { connected: boolean; preview: boolean; userId: string }) {
  const [draft, setDraft] = useState<RiskPolicy>({ ...defaultRiskPolicy });
  const [message, setMessage] = useState("");
  const [emergencyStop, setEmergencyStop] = useState(false);
  const [scenario, setScenario] = useState("disconnected");
  const [outcome, setOutcome] = useState<ReturnType<typeof evaluateTradingPreflight> | null>(null);
  function validate() {
    const result = riskPolicySchema.safeParse(draft);
    setMessage(result.success ? "Draft validated locally. These limits have NOT been applied to a trading account." : result.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join(" "));
    return result.success;
  }
  function rehearse() {
    if (!validate()) return;
    const now = Date.now();
    setOutcome(evaluateTradingPreflight({ policy: draft, symbol: "XAUUSDm", now, connected: scenario !== "disconnected", demo: true, explicitlyActivated: true,
      emergencyStop, tickAt: now, spreadPoints: scenario === "spread" ? draft.maxSpreadPoints + 1 : 10, slippagePoints: 1,
      dailyLossPercent: scenario === "loss" ? draft.dailyLossPercent : 0, weeklyLossPercent: 0, drawdownPercent: 0, consecutiveLosses: 0,
      openPositions: 0, lastOrderAt: null, sessionAllowed: true, newsSafe: scenario === "news" ? null : true,
      votes: [1, 2].map((id) => ({ provider: `simulation-${id}`, signal: id === 2 && scenario === "disagreement" ? "SELL" : "BUY", symbol: "XAUUSDm", observedAt: now, confidence: 0.8, reason: "Synthetic preflight fixture, not an AI analysis." })),
    }));
  }
  return <>
    <div className="cw-grid-main"><Panel title="Coyn Booster AI engine" description="Exness · XAUUSDm · demo validation" action={<span className="cw-tag cw-tag-amber">{emergencyStop ? "STOP REQUESTED" : "INACTIVE"}</span>}><div className="cw-engine-summary"><span className="cw-engine-icon"><Bot size={32} /></span><div><h3>{connected ? "Account verified. Execution not released." : "Not connected. Bot inactive."}</h3><p>The AI-to-MT5 execution pipeline still needs implementation and demo forward testing. No Start button will pretend to place orders.</p></div></div><div className="cw-actions"><button className="cw-primary" disabled title="Requires a verified connection and validated demo execution service">Start bot — unavailable</button><button className="cw-danger" onClick={() => { setEmergencyStop(true); setMessage("Local safety interlock enabled. This workspace cannot stop terminal positions: execution control is not connected. Manage any existing positions directly in MT5."); }}>Enable local safety stop</button></div><p className="cw-help">Stop control is a local preflight interlock only, not a remote kill-switch acknowledgment.</p>{emergencyStop && <button className="cw-secondary" onClick={() => { setEmergencyStop(false); setMessage("Local rehearsal interlock reset. This does not activate any broker trading."); }}>Reset local rehearsal interlock</button>}</Panel>
      <Panel title="Decision pipeline" description="No unverified AI output can authorize an order"><ol className="cw-pipeline"><li><Check size={15} />Validate input schema & freshness</li><li><Check size={15} />Require independent model agreement</li><li><Check size={15} />Check risk, session & news gates</li><li><span className="cw-pending-dot" />Broker constraints & execution · pending</li></ol></Panel></div>
    <Panel title="Risk configuration draft" description="Simulation-only. Validate or export; no changes are applied to your account." action={<span className="cw-tag">DEMO PREFLIGHT</span>}><div className="cw-form-grid">{riskFields.map(([key, label, unit]) => <label className="cw-field" key={key}><span>{label} <small>{unit}</small></span><input type="number" step={key === "lotSize" ? "0.01" : key.includes("Percent") ? "0.1" : "1"} value={Number.isNaN(draft[key]) ? "" : draft[key]} onChange={(event) => setDraft((old) => ({ ...old, [key]: event.target.value === "" ? NaN : Number(event.target.value) }))} /></label>)}</div><div className="cw-actions"><button className="cw-primary" onClick={validate}>Validate draft</button><button className="cw-secondary" onClick={() => { if (validate()) saveFile("coyn-booster-risk-draft.json", JSON.stringify({ mode: "simulation-only", userReference: preview ? "preview" : userId, policy: draft, martingale: false, executionEnabled: false }, null, 2), "application/json"); }}><Download size={16} />Export draft</button><button className="cw-secondary" onClick={() => { setDraft({ ...defaultRiskPolicy }); setMessage("Draft reset. No account settings were changed."); }}>Reset draft</button></div><p className="cw-help">Martingale/recovery is off. AI confidence is self-reported and is not a probability of profit. Position sizing must use real broker tick values and stop distances.</p>{message && <p className="cw-form-status" role="status">{message}</p>}</Panel>
    <Panel title="Safe decision rehearsal" description="Synthetic fixtures only—not live prices, AI responses, broker tests or profitability evidence."><div className="cw-actions"><label className="cw-field"><span>Test condition</span><select value={scenario} onChange={(event) => setScenario(event.target.value)}><option value="disconnected">Account not connected</option><option value="spread">Spread above limit</option><option value="loss">Daily loss limit reached</option><option value="disagreement">AI models disagree</option><option value="news">News source unavailable</option><option value="valid">Valid synthetic demo input</option></select></label><button className="cw-secondary" onClick={rehearse}><Sparkles size={16} />Run local preflight</button></div>{outcome && <div className="cw-rehearsal-result" role="status"><strong>{outcome.accepted ? "Preflight accepted the synthetic input. No order submitted." : "Trade blocked."}</strong><ul>{outcome.reasons.map((reason) => <li key={reason}>{reason}</li>)}</ul><small>Model agreement: {outcome.agreement.toFixed(0)}% · latency and fills not measured.</small></div>}</Panel>
    <div className="cw-grid-equal"><Panel title="Signal & execution journal" description="Only recorded decisions and acknowledgments belong here"><Empty title="No engine events yet">A timestamped journal will show signal generation, model responses, risk decisions, broker acknowledgments and rejection reasons once the execution service is integrated.</Empty></Panel><Panel title="Planned controls" description="Unavailable features are marked, never simulated as complete"><div className="cw-coming-list">{["ATR / swing-based broker stops", "Trailing stop & break-even", "News-feed integration", "Broker latency & slippage reporting", "Historical strategy backtesting"].map((label) => <div key={label}><span>{label}</span><span className="cw-tag">COMING SOON</span></div>)}</div></Panel></div>
  </>;
}
const riskFields: [keyof RiskPolicy, string, string][] = [["lotSize", "Fixed lot size", "lots"], ["riskPercent", "Risk per trade", "%"], ["maxPositions", "Max open positions", "count"], ["dailyLossPercent", "Daily loss limit", "%"], ["weeklyLossPercent", "Weekly loss limit", "%"], ["maxDrawdownPercent", "Drawdown limit", "%"], ["maxConsecutiveLosses", "Consecutive losses", "count"], ["maxSpreadPoints", "Maximum spread", "points"], ["maxSlippagePoints", "Maximum slippage", "points"], ["cooldownSeconds", "Trade cooldown", "seconds"], ["agreementPercent", "AI agreement threshold", "%"], ["minVotes", "Minimum independent votes", "count"]];

function ProfileSettings({ preview, user, onSaveName, onManageAccount }: Pick<Props, "preview" | "user" | "onSaveName" | "onManageAccount">) {
  const [name, setName] = useState(user.displayName);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [compact, setCompact] = useState(false);
  useEffect(() => { setName(user.displayName); try { setCompact(localStorage.getItem(`cb-compact:${user.id}`) === "true"); } catch {} }, [user.id, user.displayName]);
  async function submit(event: FormEvent) {
    event.preventDefault(); const clean = name.trim();
    if (!clean || clean.length > 48) { setMessage("Enter a display name of 1–48 characters."); return; }
    setBusy(true);
    try {
      if (preview) { setMessage("Preview display name updated on this screen only; no account profile was changed."); return; }
      if (!onSaveName) throw new Error("Profile changes require a configured authentication service.");
      await onSaveName(clean); setMessage("Your account display name was updated.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Profile could not be updated."); }
    finally { setBusy(false); }
  }
  return <div className="cw-grid-main"><Panel title="Your profile" description={preview ? "Preview identity only. No actual member account." : "Identity managed by your authentication provider"}><form onSubmit={submit}><label className="cw-field"><span>Display name</span><input value={name} maxLength={48} onChange={(event) => setName(event.target.value)} placeholder="Your display name" required /></label><label className="cw-field"><span>Email</span><input value={preview ? "No signed-in account" : user.email} readOnly aria-readonly="true" /></label><div className="cw-actions"><button disabled={busy} className="cw-primary">{busy ? "Saving…" : preview ? "Try profile edit" : "Save profile"}</button></div><p className="cw-form-status" role="status">{message}</p></form></Panel>
    <div className="cw-stack"><Panel title="Account security" description="Passwords are never stored in workspace preferences"><button className="cw-secondary" disabled={preview || !onManageAccount} onClick={onManageAccount}>Manage password & account</button><p className="cw-help">{preview ? "Authentication settings are unavailable in the signed-out preview." : "Opens the email password-reset flow. A recovery email is required before changing your password."}</p></Panel><Panel title="Device preferences" description="Saved in this browser only"><label className="cw-check-field"><input type="checkbox" checked={compact} onChange={(event) => { const value = event.target.checked; setCompact(value); try { localStorage.setItem(`cb-compact:${user.id}`, String(value)); setMessage("Device preference saved in this browser."); } catch { setMessage("Browser storage is unavailable."); } document.documentElement.classList.toggle("cw-compact", value); }} /><span>Compact data rows</span></label><p className="cw-help">Does not change strategy, permissions or live trading settings.</p></Panel></div></div>;
}

type Ticket = { id: string; subject: string; status: string; createdAt: string };
function SupportSection({ preview }: { preview: boolean }) {
  const [subject, setSubject] = useState(""); const [message, setMessage] = useState("");
  const [feedback, setFeedback] = useState(""); const [busy, setBusy] = useState(false); const [tickets, setTickets] = useState<Ticket[]>([]);
  async function refresh() {
    if (preview) return;
    try { const res = await memberFetch(api("/support/tickets"), { credentials: "include" }); if (!res.ok) throw new Error(); setTickets((await res.json()).tickets); }
    catch { setFeedback("Ticket history is unavailable. The support backend or database may need configuration."); }
  }
  useEffect(() => { void refresh(); }, [preview]);
  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true);
    try {
      if (preview) { setFeedback("Preview draft ready. It was NOT submitted. Use Download draft to keep it locally."); return; }
      const res = await memberFetch(api("/support/tickets"), { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ subject, message }) });
      const data = await res.json(); if (!res.ok) throw new Error(data.error || "Ticket submission failed.");
      setFeedback(`Ticket ${data.ticket.id} submitted. Status: ${data.ticket.status}.`); setSubject(""); setMessage(""); await refresh();
    } catch (error) { setFeedback(error instanceof Error ? error.message : "Support could not be reached; your ticket was not submitted."); }
    finally { setBusy(false); }
  }
  return <div className="cw-grid-main"><Panel title="How can we help?" description="Describe a connection, billing or account issue. Never include passwords, tokens, private keys or account credentials."><form onSubmit={submit}><label className="cw-field"><span>Subject</span><input minLength={5} maxLength={120} required value={subject} onChange={(event) => setSubject(event.target.value)} placeholder="A short summary of the issue" /></label><label className="cw-field"><span>What happened?</span><textarea minLength={15} maxLength={4000} required rows={6} value={message} onChange={(event) => setMessage(event.target.value)} placeholder="Include the page, error message and time. Remove all sensitive information." /></label><div className="cw-actions"><button className="cw-primary" disabled={busy}>{busy ? "Working…" : preview ? "Validate preview draft" : "Submit support ticket"}</button><button className="cw-secondary" type="button" onClick={() => saveFile("coyn-booster-support-draft.txt", `NOT SUBMITTED\n\n${subject}\n\n${message}`)}><Download size={16} />Download draft</button></div><p role="status" className="cw-form-status">{feedback}</p></form></Panel><div className="cw-stack"><Panel title="Your tickets" description={preview ? "Preview has no submitted tickets" : "Only tickets belonging to your account"}>{tickets.length ? <ul className="cw-ticket-list">{tickets.map((ticket) => <li key={ticket.id}><strong>{ticket.subject}</strong><span className="cw-tag">{ticket.status.replaceAll("_", " ")}</span><small>{new Date(ticket.createdAt).toLocaleDateString()}</small></li>)}</ul> : <Empty title="No tickets to display" icon={CircleHelp}>A ticket is shown only after the backend confirms it has been stored.</Empty>}</Panel><Panel title="Quick help" description="Connection troubleshooting"><details><summary>Which Exness server do I choose?</summary><p>Copy the exact MT5 server from your Exness account details. A similar-looking server is not interchangeable.</p></details><details><summary>Why is the bot inactive?</summary><p>A verified demo account and a validated execution service are required. The current MT5 execution service is unfinished, so Start stays disabled.</p></details><details><summary>Does a successful website deploy mean MT5 is online?</summary><p>No. The Windows terminal, broker authentication and secure bridge must be tested separately.</p></details></Panel></div></div>;
}
