import { useState } from "react";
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
  return <section className="cw-panel"><header className="cw-panel-heading"><div><h2>Connect your account</h2><p>Exness · {connected ? "Monitoring connected" : "Not connected"}</p></div><span className="cw-tag">{connected ? "CONNECTED · MONITORING" : "NOT CONNECTED"}</span></header>
    <div className="cw-actions" role="group" aria-label="Connection method"><button className={mode === "linked" ? "cw-primary" : "cw-secondary"} aria-pressed={mode === "linked"} onClick={() => setMode("linked")}>Existing MT5 connection</button><button className={mode === "password" ? "cw-primary" : "cw-secondary"} aria-pressed={mode === "password"} onClick={() => setMode("password")}>Password login · unavailable</button></div>
    {mode === "linked" ? <><p className="cw-help">{connected ? `Your account is sending updates${account.server ? ` from ${account.server}` : ""}. No password or new token is needed.` : "Check whether your MT5 account is sending updates. This does not change your saved connection."}</p><div className="cw-actions"><button className="cw-secondary" disabled={busy} onClick={() => void check()}>{busy ? "Checking MT5…" : "Check connection"}</button><button className="cw-primary" onClick={onBot}>Open trading bot</button></div>{admin && <Link to="/cb-control-10111-no-access" className="cw-secondary">Administration · connection setup</Link>}</>
    : <><p className="cw-notice" role="status">Password-based MT5 login is not connected yet. These fields are unavailable and no password is collected. Your existing token connection is preserved.</p><fieldset disabled aria-label="Unavailable broker password login"><label className="cw-field"><span>MT5 account number</span><input placeholder="Account number" autoComplete="off" /></label><label className="cw-field"><span>MT5 password</span><input type="password" placeholder="Unavailable — do not enter a password" autoComplete="off" /></label><label className="cw-field"><span>Exact broker server</span><input placeholder="Exact server from MT5" autoComplete="off" /></label><button className="cw-primary" disabled>Connect with password · unavailable</button></fieldset></>}
    {message && <p className="cw-notice" role="status" aria-live="polite">{message}</p>}
  </section>;
}
