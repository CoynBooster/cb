import { useEffect, useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import { memberFetch } from "./SiteAuth";
import { connectionFeedback } from "../../lib/connection-status";
import type { ClientBotState } from "./CBMemberPages";

export function AccountConnection({ connected, account, preview, admin, onStateUpdated, onBot }: {
  connected: boolean; account: ClientBotState; preview: boolean; admin: boolean;
  onStateUpdated?: (state: ClientBotState) => void; onBot: () => void;
}) {
  const [mode, setMode] = useState<"linked" | "password">("linked");
  const [busy, setBusy] = useState(false), [message, setMessage] = useState("");
  const [passwordReady, setPasswordReady] = useState(false);
  const [login, setLogin] = useState(account.accountNumber || ""), [password, setPassword] = useState("");
  const [server, setServer] = useState(account.server || ""), [symbol, setSymbol] = useState(account.activeSymbol || "XAUUSD");
  useEffect(() => {
    // Restore nonsecret saved identity when asynchronous server state arrives.
    setLogin(account.accountNumber || ""); setServer(account.server || ""); setSymbol(account.activeSymbol || "XAUUSD");
    setPassword("");
  }, [account.accountNumber, account.server, account.activeSymbol]);
  useEffect(() => {
    if (preview) return;
    let active = true;
    memberFetch("/api/cb/client/connection-options").then(async (res) => {
      const value = await res.json(); if (active) setPasswordReady(res.ok && value.passwordVerificationConfigured === true);
    }).catch(() => {});
    return () => { active = false; };
  }, [preview]);
  async function verify(event: FormEvent) {
    event.preventDefault();
    if (!passwordReady || preview) return;
    setBusy(true); setMessage("");
    try {
      const response = await memberFetch("/api/cb/client/connect", { method: "POST",
        headers: { "content-type": "application/json" }, signal: AbortSignal.timeout(25000),
        body: JSON.stringify({ broker: "exness", accountId: login.trim(), password,
          server: server.trim(), symbol: symbol.trim(), accountMode: "demo" }) });
      const value = await response.json();
      if (!response.ok || value.verified !== true) throw new Error(value.error || "Verification was not confirmed.");
      setMessage(`Demo login verified by Windows MT5. ${value.specifications.symbol} · leverage ${value.specifications.leverage} · volume ${value.specifications.volumeMin}–${value.specifications.volumeMax}, step ${value.specifications.volumeStep}. Your existing token was preserved. Trading remains disabled.`);
    } catch (err) { setMessage(err instanceof Error && err.name !== "TimeoutError" ? err.message : "Verification timed out. No success confirmed; token unchanged."); }
    finally { setPassword(""); setBusy(false); }
  }
  async function check() {
    if (preview) { setMessage("Layout preview only: no account was checked or changed."); return; }
    setBusy(true); setMessage("");
    try {
      const response = await memberFetch("/api/cb/client/state", { signal: AbortSignal.timeout(10000) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Connection check failed.");
      onStateUpdated?.(data); setMessage(connectionFeedback(data));
    } catch (err) { setMessage(err instanceof Error && err.name !== "TimeoutError" ? err.message : "Connection check timed out. Please try again. Your saved setup has not changed."); }
    finally { setBusy(false); }
  }
  return <section className="cw-panel"><header className="cw-panel-heading"><div><h2>Connect your account</h2><p>Exness · {connected ? "Monitoring connected" : account.accountNumber ? "Saved account · offline" : "Not connected"}</p></div><span className="cw-tag">{connected ? "CONNECTED · MONITORING" : "NOT CONNECTED"}</span></header>
    <div className="cw-actions" role="group" aria-label="Connection method"><button className={mode === "linked" ? "cw-primary" : "cw-secondary"} aria-pressed={mode === "linked"} onClick={() => { setMode("linked"); setPassword(""); }}>Existing MT5 connection</button><button className={mode === "password" ? "cw-primary" : "cw-secondary"} aria-pressed={mode === "password"} onClick={() => setMode("password")}>{passwordReady ? "Verify MT5 password" : "Password login · unavailable"}</button></div>
    {mode === "linked" ? <><p className="cw-help">{connected ? `Your account is sending updates${account.server ? ` from ${account.server}` : ""}. No password or new token is needed.` : account.accountNumber ? `Saved account ••••${account.accountNumber.slice(-4)} · ${account.server}. Waiting for fresh reports; no password or new token is needed.` : "Check whether your MT5 account is sending updates. This does not change your saved connection."}</p><div className="cw-actions"><button className="cw-secondary" disabled={busy} onClick={() => void check()}>{busy ? "Checking MT5…" : "Check connection"}</button><button className="cw-primary" onClick={onBot}>Open trading bot</button></div>{admin && <Link to="/cb-control-10111-no-access" className="cw-secondary">Administration · connection setup</Link>}</>
    : <><p className="cw-notice" role="status">{passwordReady ? "Verify the same demo account already bound to your chart connection. Password is used once by your Windows terminal, not saved. This does not rotate the token or enable trading." : "The Windows verification service is not configured yet. No password can be entered or sent. Your existing token connection is preserved."}</p><form onSubmit={verify}><fieldset disabled={!passwordReady || busy || preview} aria-label="Broker demo password verification"><label className="cw-field"><span>MT5 account number</span><input value={login} onChange={(event) => setLogin(event.target.value)} required inputMode="numeric" pattern="[0-9]{1,20}" placeholder="Bound demo account number" autoComplete="off" /></label><label className="cw-field"><span>MT5 password</span><input type="password" value={password} onChange={(event) => setPassword(event.target.value)} required maxLength={128} placeholder={passwordReady ? "Enter password privately" : "Unavailable — do not enter a password"} autoComplete="off" /></label><label className="cw-field"><span>Exact broker server</span><input value={server} onChange={(event) => setServer(event.target.value)} required minLength={2} maxLength={128} placeholder="Exact bound server" autoComplete="off" /></label><label className="cw-field"><span>Exact symbol</span><input value={symbol} onChange={(event) => setSymbol(event.target.value)} required maxLength={32} /></label><button className="cw-primary" disabled={!passwordReady || busy || preview}>{busy ? "Verifying demo account…" : passwordReady ? "Verify password · keep token" : "Connect with password · unavailable"}</button></fieldset></form></>}

    {message && <p className="cw-notice" role="status" aria-live="polite">{message}</p>}
  </section>;
}
