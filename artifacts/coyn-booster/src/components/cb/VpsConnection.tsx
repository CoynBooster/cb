import { vpsReportFresh } from "../../lib/vps-health";
import { useEffect, useRef, useState } from "react";
import { memberFetch } from "./SiteAuth";

type Status = { configured: boolean; online: boolean; worker: null | { account_number: string; server: string; symbol: string; stopped: boolean; received_at: string | null;
  report: null | { mt5Connected: boolean; localOrdersEnabled: boolean; observedStopped?: boolean; communicationError?: string; error: string; snapshot: null | { balance: number; equity: number; currency: string; positions: unknown[] };
    market: null | { bid: number; ask: number; timeMs: number } } }; commands: { id: string; kind: string; state: string; result: null | { status: string; reason: string; order: string; deal: string } }[] };
export function VpsConnection({ preview = false }: { preview?: boolean }) {
  const [status, setStatus] = useState<Status | null>(null), [feedback, setFeedback] = useState("");
  const [login, setLogin] = useState(""), [server, setServer] = useState(""), [symbol, setSymbol] = useState("XAUUSD");
  const hydrated = useRef(false);
  const bindingEdited = useRef(false);
  const [credential, setCredential] = useState(""), [busy, setBusy] = useState(false), [reviewed, setReviewed] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const timer = window.setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, []);
  async function refresh(explicit = false) {
    if (preview) { if (explicit) setFeedback("Layout preview only: no VPS or account checked."); return; }
    try {
      const response = await memberFetch("/api/cb/owner/vps", { signal: AbortSignal.timeout(10000) }); const value = await response.json();
      if (!response.ok) throw new Error(value.error || "VPS status unavailable."); setStatus(value);
      if (!hydrated.current && !bindingEdited.current && value.worker) {
        setLogin(value.worker.account_number); setServer(value.worker.server); setSymbol(value.worker.symbol);
        hydrated.current = true;
      }
      if (explicit) setFeedback(value.online ? "Worker heartbeat is fresh. Inspect MT5 and market status below; this is not an order acknowledgement." : "No fresh worker report. Existing chart monitoring is a separate connection.");
    } catch { setStatus((previous) => previous ? { ...previous, online: false } : null); if (explicit) setFeedback("VPS check failed. No credential or order changed."); }
  }
  useEffect(() => { void refresh(); if (preview) return; const timer = window.setInterval(() => void refresh(), 5000); return () => clearInterval(timer); }, [preview]);
  async function action(path: string, body: unknown) {
    if (preview) { setFeedback("Layout preview: worker actions are disabled. No real operation occurred."); return; }
    setBusy(true); setFeedback("");
    try {
      const response = await memberFetch(`/api/cb/owner/vps/${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const value = await response.json(); if (!response.ok) throw new Error(value.error || "Action not confirmed.");
      if (value.token) { setCredential(value.token); setFeedback("Dedicated worker credential issued once. Copy privately on the VPS. Your existing chart token is unchanged."); }
      else setFeedback(value.notice || "Request accepted. Wait for actual worker acknowledgement.");
      await refresh();
    } catch (error) { setFeedback(error instanceof Error ? error.message : "Worker action failed."); }
    finally { setBusy(false); setReviewed(false); }
  }
  const w = status?.worker, report = w?.report, online = status?.online === true && vpsReportFresh(w?.received_at, now), mt5 = online && report?.mt5Connected === true;
  return <section className="cw-panel"><header className="cw-panel-heading"><div><h2>Windows VPS connection</h2><p>Outbound HTTPS · personal Exness demo only · separate from your chart token</p></div><span className="cw-tag">{online ? "WORKER ONLINE" : "NO FRESH WORKER"}</span></header>
    <dl className="cw-ai-status"><dt>VPS reachable</dt><dd>{online ? "Outbound heartbeat received" : "Not recently observed"}</dd><dt>Worker</dt><dd>{online ? "Connected" : "Disconnected or not installed"}</dd><dt>MT5 terminal</dt><dd>{mt5 ? "Matching demo account reported" : "Not verified online"}</dd><dt>Broker / account type</dt><dd>Exness · Demo only</dd><dt>Account / server</dt><dd>{w ? `••••${w.account_number.slice(-4)} · ${w.server}` : "Not configured"}</dd><dt>Balance / equity</dt><dd>{mt5 && report?.snapshot ? `${report.snapshot.balance} / ${report.snapshot.equity} ${report.snapshot.currency}` : "—"}</dd><dt>Last heartbeat</dt><dd>{w?.received_at ? new Date(w.received_at).toLocaleString() : "None"}</dd><dt>Last worker error</dt><dd>{report?.error || "No report received"}</dd><dt>Last communication error</dt><dd>{report?.communicationError || "No report received"}</dd><dt>Worker observed Stop</dt><dd>{online ? report?.observedStopped ? "Stopped dispatch observed" : "Not stopped / awaiting next report" : "No fresh acknowledgement"}</dd><dt>Local demo execution</dt><dd>{online && report?.localOrdersEnabled ? "Locally enabled for one-shot commands" : "Disarmed"}</dd><dt>Latest quote</dt><dd>{mt5 && report?.market ? `${w?.symbol} · bid ${report.market.bid} / ask ${report.market.ask} · ${new Date(report.market.timeMs).toLocaleString()}` : "No quote received"}</dd></dl>
    <p className="cw-help">Your saved account stays on the server when you leave this page. Offline means reports stopped—not that the account was deleted. Stop does not forget the account; credential replacement/revocation is a separate explicit action.</p><div className="cw-actions"><button className="cw-secondary" onClick={() => void refresh(true)}>Check VPS connection</button><button className="cw-secondary" disabled={busy || !online} onClick={() => void action("command", { kind: "PROBE", confirmDemo: true, sessionAndNewsReviewed: false })}>Send read-only test</button><button className="cw-danger" disabled={busy || !status?.configured} onClick={() => void action("stop", {})}>Stop new instructions</button></div>
    <p className="cw-help">A stopped/online website state cannot cancel an order already delivered or close existing positions. Manage those directly in MT5. Offline is not an acknowledged terminal stop.</p>
    <details><summary>One-time worker credential setup (does not replace chart token)</summary><form onSubmit={(event) => { event.preventDefault(); if (status?.configured && !window.confirm("Replace dedicated VPS credential? Current worker will stop reporting until updated. Chart token stays unchanged.")) return; void action("credential", { accountNumber: login, server: server.trim(), symbol: symbol.trim(), broker: "Exness" }); }}>
      <label className="cw-field"><span>Demo account number</span><input required inputMode="numeric" pattern="[0-9]{1,20}" value={login} onChange={(e) => { bindingEdited.current = true; setLogin(e.target.value); }} /></label><label className="cw-field"><span>Exact server</span><input required minLength={2} maxLength={128} value={server} onChange={(e) => { bindingEdited.current = true; setServer(e.target.value); }} /></label><label className="cw-field"><span>Exact symbol</span><input required maxLength={32} value={symbol} onChange={(e) => { bindingEdited.current = true; setSymbol(e.target.value); }} /></label><button className="cw-primary" disabled={busy || preview}>{status?.configured ? "Replace dedicated worker credential" : "Generate dedicated worker credential"}</button></form>
      {credential && <div className="cw-notice"><p>Private credential — do not screenshot, commit or share.</p><input aria-label="Private VPS worker credential" type="password" readOnly value={credential} autoComplete="off" /><div className="cw-actions"><button className="cw-secondary" onClick={async () => { try { await navigator.clipboard.writeText(credential); setFeedback("Worker credential copied. Paste only into the private VPS setup prompt."); } catch { setFeedback("Clipboard unavailable. Select the private field and copy locally."); } }}>Copy worker credential</button><button className="cw-secondary" onClick={() => setCredential("")}>Hide credential</button></div></div>}
      <button className="cw-danger" disabled={busy || !status?.configured} onClick={() => { if (window.confirm("Revoke dedicated worker access? It cannot remotely cancel an already-delivered order. Chart token stays unchanged.")) void action("revoke", {}); }}>Revoke dedicated worker credential</button>
    </details>
    <details><summary>Optional one-shot demo strategy test — not a continuous robot</summary><p className="cw-help">First use the read-only test. Evaluation uses the existing original closed-M1 strategy, not an AI call. WAIT is valid. Demo entry additionally requires local manual opt-in on Windows and actual broker/risk checks; only one confirmed entry is allowed in this initial rollout. No real accounts.</p><label className="cw-check-field"><input type="checkbox" checked={reviewed} onChange={(e) => setReviewed(e.target.checked)} /><span>I have just reviewed the broker session and relevant news conditions for this demo test.</span></label><div className="cw-actions"><button className="cw-secondary" disabled={busy || !mt5 || !reviewed} onClick={() => void action("command", { kind: "EVALUATE", confirmDemo: true, sessionAndNewsReviewed: reviewed })}>Evaluate once · no order</button><button className="cw-primary" disabled={busy || !mt5 || !reviewed || !report?.localOrdersEnabled} onClick={() => { if (window.confirm("Authorize ONE demo order only if the local strategy and broker risk checks pass? This may create a real position in your demo terminal.")) void action("command", { kind: "DEMO_ENTRY", confirmDemo: true, sessionAndNewsReviewed: reviewed }); }}>Request one validated demo entry</button></div></details>
    {feedback && <p className="cw-notice" role="status" aria-live="polite">{feedback}</p>}
    <h3 className="mt-5">Instruction acknowledgements</h3>{status?.commands.length ? <div className="cw-table-scroll"><table><thead><tr><th>Instruction</th><th>State</th><th>Result</th><th>Order / deal</th></tr></thead><tbody>{status.commands.map((c) => <tr key={c.id}><td>{c.kind}</td><td>{c.state}</td><td>{c.result ? `${c.result.status} · ${c.result.reason}` : "Not acknowledged"}</td><td>{c.result?.order || "—"} / {c.result?.deal || "—"}</td></tr>)}</tbody></table></div> : <p className="cw-help">No instructions loaded. A queued instruction is not a trade result.</p>}
  </section>;
}
