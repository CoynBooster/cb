import { useEffect, useState, type FormEvent } from "react";
import { memberFetch } from "./SiteAuth";

export function AdminMonitorSetup({ preview = false }: { preview?: boolean }) {
  const [accountNumber, setAccount] = useState("");
  const [server, setServer] = useState("Exness-MT5Trial10");
  const [symbol, setSymbol] = useState("XAUUSD");
  const [token, setToken] = useState(""); const [message, setMessage] = useState(""); const [busy, setBusy] = useState(false);
  const [online, setOnline] = useState(false); const [configured, setConfigured] = useState(false);
  const [checking, setChecking] = useState(false);
  const [lastReport, setLastReport] = useState<string | null>(null);
  async function refresh(fillForm = false, explicit = false) {
    if (preview) { if (explicit) setMessage("Layout preview only: no account was checked or changed."); return; }
    if (explicit) { setChecking(true); setMessage(""); }
    try {
      const res = await memberFetch("/api/cb/owner/monitor", { signal: AbortSignal.timeout(10000) }); const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Monitoring check failed.");
      if (explicit) setMessage(data.online ? `Monitoring connected. Account reports are arriving${data.receivedAt ? ` · last report ${new Date(data.receivedAt).toLocaleString()}` : ""}. Your saved token was not changed. Trading is not enabled.` : data.configured ? "Setup is saved, but no fresh report is available. Keep MT5 open. Your saved token was not changed." : "No connection is configured for this signed-in account. Complete setup below once.");
      setConfigured(data.configured); setOnline(data.online); setLastReport(data.receivedAt);
      if (fillForm && data.configured) { setAccount(data.accountNumber); setServer(data.server); setSymbol(data.symbol); }
    } catch (error) { if (explicit || fillForm) setMessage(error instanceof Error && error.name !== "TimeoutError" ? error.message : "Connection check timed out. Try again; your saved token has not changed."); }
    finally { if (explicit) setChecking(false); }
  }
  useEffect(() => { void refresh(true); if (preview) return; const timer = window.setInterval(() => void refresh(false), 5000); return () => window.clearInterval(timer); }, [preview]);
  async function issue(event: FormEvent) {
    event.preventDefault();
    if (preview) { setMessage("Layout preview cannot issue tokens."); return; }
    if (configured && !window.confirm("Replace the monitoring token? The previous EA token will stop working immediately.")) return;
    setBusy(true); setToken("");
    try {
      const res = await memberFetch("/api/cb/owner/monitor", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ accountNumber: accountNumber.trim(), server: server.trim(), symbol: symbol.trim() }) });
      const data = await res.json(); if (!res.ok) throw new Error(data.error || "Token issue failed.");
      setToken(data.token); setConfigured(true); setOnline(false);
      setMessage("Token generated. It is shown only now. It cannot place trades. Copy directly into your EA Inputs; never send it in chat.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Token issue failed."); }
    finally { setBusy(false); }
  }
  return <section className="cw-panel"><h2>MT5 account connection</h2><p className="mt-3 text-base font-semibold text-emerald-200">{online ? "Monitoring connected" : configured ? "Waiting for MT5 reports" : "One-time setup required"}</p>{lastReport && <p className="cw-help">Last report: {new Date(lastReport).toLocaleTimeString()} · refreshes automatically</p>}<p className="cw-help">{online ? "A recent matching demo snapshot was received." : configured ? "Account saved. Waiting for an EA heartbeat; this is not a verified broker login yet." : "Bind your one demo account. No broker password is collected or stored here."}</p>
    <form onSubmit={issue} className="mt-5 grid gap-3"><label className="cw-field"><span>Demo account number</span><input required inputMode="numeric" pattern="[0-9]{1,20}" maxLength={20} autoComplete="off" value={accountNumber} onChange={(event) => setAccount(event.target.value)} placeholder="Your demo account number" /></label>
      <label className="cw-field"><span>Exact server</span><input required minLength={2} maxLength={128} value={server} onChange={(event) => setServer(event.target.value)} /></label>
      <label className="cw-field"><span>Gold symbol</span><input required maxLength={32} value={symbol} onChange={(event) => setSymbol(event.target.value)} /></label>
      <div className="cw-actions"><button disabled={busy || preview} className="cw-primary">{busy ? "Generating…" : configured ? "Replace monitoring token" : "Generate free monitoring token"}</button><button type="button" className="cw-secondary" disabled={checking || busy} onClick={() => void refresh(false, true)}>{checking ? "Checking MT5…" : "Check connection"}</button></div>
    </form>
    {token && <div className="mt-4 rounded-xl border border-amber-400/40 p-4"><p className="text-sm text-amber-200">Private token — do not screenshot or share.</p><input aria-label="Private monitoring token" type="password" readOnly value={token} className="mt-3 w-full rounded border border-white/20 bg-black p-3" autoComplete="off" /><button className="cw-secondary mt-3" onClick={async () => { try { await navigator.clipboard.writeText(token); setMessage("Token copied. Paste into the EA BridgeToken input on your private Windows session."); } catch { setMessage("Clipboard unavailable. Select the masked input and copy its value directly without sharing it."); } }}>Copy token</button><button className="cw-secondary ml-3 mt-3" onClick={() => setToken("")}>Hide token</button></div>}
    <p role="status" aria-live="polite" className={message ? "cw-notice" : "cw-form-status"}>{message}</p>
    {configured && !preview && <button className="cw-danger mt-5" disabled={busy} onClick={async () => { if (!window.confirm("Revoke this monitoring token and disconnect the telemetry record?")) return; setBusy(true); try { const r = await memberFetch("/api/cb/owner/monitor", { method: "DELETE" }); if (!r.ok) throw new Error(); setToken(""); setConfigured(false); setOnline(false); setMessage("Monitoring token revoked."); } catch { setMessage("Revocation was not confirmed. Retry."); } finally { setBusy(false); } }}>Revoke monitoring token</button>}
    <p className="cw-help">This receives reports from the EA running in your logged-in demo terminal. Token possession is not independent proof of broker account ownership. It authorizes only a bound read-only snapshot, never an order.</p>
  </section>;
}
