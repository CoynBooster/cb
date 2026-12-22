import { useEffect, useRef, useState } from "react";
import { memberFetch } from "./SiteAuth";
import type { ExecutionBlock } from "../../lib/vps-start-status";

type Status = {
  startBlock?: ExecutionBlock | null;
  online: boolean;
  worker: null | { received_at: string | null; report: null | { mt5Connected: boolean; spreadFilterEnabled?: boolean; repeatEnabled?: boolean;demoRiskPercent?:number;fixedLots?:number|null; capabilities?: string[]; error?: string; communicationError?: string } };
  commands: { id: string; kind: string; state: string; result: null | { status: string; reason: string; analysisReason?: string; order?: string; deal?: string } }[];
};
/** Render ONLY in ControlConsole. All reads/writes still require server-side
 * verified administrator authorization; hiding this component is not security. */
export function AdminWorkerTools({ preview = false }: { preview?: boolean }) {
  const [status, setStatus] = useState<Status | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const loading = useRef(false);
  async function refresh() {
    if (preview || loading.current) return;
    loading.current = true;
    try {
      const response = await memberFetch("/api/cb/owner/vps", { signal: AbortSignal.timeout(10000) });
      if (!response.ok) throw new Error(`Private diagnostics unavailable (HTTP ${response.status}).`);
      setStatus(await response.json()); setError("");
    } catch (e) { setError(e instanceof Error ? e.message : "Diagnostics unavailable."); setStatus(null); }
    finally { loading.current = false; }
  }
  useEffect(() => { void refresh(); if (preview) return; const t = setInterval(() => void refresh(), 5000); return () => clearInterval(t); }, [preview]);
  const block = status?.startBlock;
  const capable = status?.worker?.report?.capabilities?.includes("closed-trade-v1") === true;
  const ready = status?.online && status.worker?.report?.mt5Connected && capable;
  async function checkClosure() {
    if (preview || busy || !ready || block?.code !== "ONE_SHOT_COMPLETE" || !block.commandId) return;
    setBusy(true); setMessage("");
    try {
      const response = await memberFetch("/api/cb/owner/vps/reconcile", {
        method: "POST", headers: { "content-type": "application/json" },
        signal: AbortSignal.timeout(15000), body: JSON.stringify({ targetCommandId: block.commandId }),
      });
      const value = await response.json();
      if (!response.ok) throw new Error(value.error || "History check was not queued.");
      setMessage(value.notice || "Read-only history check queued; no trade started."); await refresh();
    } catch (e) { setMessage(e instanceof Error ? e.message : "History check not confirmed."); }
    finally { setBusy(false); }
  }
  return <section className="cw-panel space-y-3" aria-label="Private worker diagnostics">
    <h2>Windows worker &amp; closed-trade review</h2>
    <p className="cw-help">Administrator tools only. The member screen shows short connection/trading status, not these diagnostics.</p>
    <button type="button" className="cw-secondary" disabled={preview || busy} onClick={() => void refresh()}>Refresh private diagnostics</button>
    {error && <p role="alert" className="cw-notice">{error}</p>}
    {!preview && status && <><p className="cw-help">Last heartbeat: {status.worker?.received_at ? new Date(status.worker.received_at).toLocaleString() : "None"}. Terminal report: {status.worker?.report?.error || "None"}. Communication: {status.worker?.report?.communicationError || "None"}.</p>
      {block ? <div className="cw-notice" role="status"><p>{block.message}</p><p>Order: {block.order || "not reported"} · Deal: {block.deal || "not reported"}</p><p className="break-all">Reference: {block.commandId || block.code}</p></div> : <p className="cw-help">No recorded execution-review blocker. This does not itself authorize an order.</p>}
      {block?.code === "ONE_SHOT_COMPLETE" && <><button type="button" className="cw-secondary" disabled={busy || !ready} onClick={() => void checkClosure()}>Verify closed test in MT5 history</button>
        {!capable && <p className="cw-help">Update the existing Windows worker using the matching package. Saved configuration, key and journals stay unchanged. The website must deploy first.</p>}</>}
      <h3>History-check results</h3>{status.commands.filter(c => c.kind === "RECONCILE").slice(0, 5).map(c => <p className="cw-help break-words" key={c.id}>{c.state} · {c.result?.status || "Not acknowledged"} · {c.result?.analysisReason || c.result?.reason || "No result"}</p>)}
    </>}
    {preview && <p className="cw-help">Private layout only. No administrator session, report or history check loaded.</p>}
    {message && <p role="status" className="cw-notice">{message}</p>}
    {status?.worker?.report && <p className="cw-help">Demo spread ceiling: {status.worker.report.spreadFilterEnabled === false ? 'OFF (cost and account-risk checks still active)' : status.worker.report.spreadFilterEnabled === true ? 'ON' : 'Not reported by installed worker'}.</p>}
    {status?.worker?.report && <p className="cw-help">Demo sizing: {status.worker.report.demoRiskPercent ?? .25}% equity budget; {status.worker.report.fixedLots ? `${status.worker.report.fixedLots} fixed lots` : 'automatic size'}. Repeat locally enabled: {status.worker.report.repeatEnabled ? 'YES' : 'NO'}.</p>}
    <details><summary>Windows update and safe startup</summary><ol className="cw-mt5-steps mt-3"><li>Keep MT5 open. Stop the old worker with Ctrl+C.</li><li>Extract the matching update ZIP completely, then open UPDATE-AND-START.cmd.</li><li>Press Enter after the old worker is stopped. Type YES only to authorize local demo commands.</li><li>Wait for accepted connected reports, then run the history check above once. RECONCILED verifies closure; it does not start trading.</li></ol><p className="cw-help">Do not delete journals or rotate keys to clear a blocker. Start on the member screen still requests a bounded session; Stop is not a close-position command.</p></details>
  </section>;
}
