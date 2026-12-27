import { useEffect, useState } from "react";
import { memberFetch } from "./SiteAuth";
import type { ClientBotState } from "./CBMemberPages";

export function MonitorOverview({ preview = false, onSetup }: { preview?: boolean; onSetup: () => void }) {
  const [state, setState] = useState<ClientBotState | null>(null), [error, setError] = useState("");
  useEffect(() => {
    if (preview) return;
    let active = true;
    async function update() {
      try {
        const response = await memberFetch("/api/cb/client/state"); const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Account reports are unavailable.");
        if (active) { setState(data); setError(""); }
      } catch (err) { if (active) { setState(null); setError(err instanceof Error ? err.message : "Account reports unavailable."); } }
    }
    void update(); const timer = window.setInterval(() => void update(), 5000);
    return () => { active = false; window.clearInterval(timer); };
  }, [preview]);
  const online = !preview && state?.connected === true && state.bridgeLive === true;
  const money = (value?: number | null) => online && value !== null && value !== undefined ? `${value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${state?.currency ?? ""}` : "—";
  return <section className="cw-panel"><header className="cw-panel-heading"><div><h2>Your MT5 account</h2><p>Updates automatically every five seconds. Reports come from your chart EA.</p></div><span className={`cw-tag ${online ? "" : "cw-tag-amber"}`}>{online ? "MONITORING CONNECTED" : preview ? "LAYOUT PREVIEW" : state?.monitoringConfigured ? "WAITING FOR MT5" : "NOT CONNECTED"}</span></header>
    <p className="mb-4 text-sm text-zinc-300">{online ? `Account ••••${state?.accountIdLastFour} · ${state?.server} · ${state?.activeSymbol}` : error || (preview ? "No real account values shown in layout preview." : state?.monitoringConfigured ? "Your setup is saved, but no fresh MT5 report is available. Keep your terminal and monitoring EA running." : "Open Connection setup once to configure your chart EA.")}</p>
    {state?.lastReportAt && <p className="mb-4 text-xs text-zinc-400">Last report: {new Date(state.lastReportAt).toLocaleString()}</p>}
    <div className="cw-metrics">{[["Balance", money(state?.balance)], ["Equity", money(state?.equity)], ["Free margin", money(state?.freeMargin)], ["Open positions", online ? String(state?.positions.length ?? 0) : "—"]].map(([label, value]) => <article className="cw-metric" key={label}><div>{label}</div><strong>{value}</strong></article>)}</div>
    <div className="cw-actions"><button className="cw-secondary" onClick={onSetup}>Connection setup</button></div><p className="cw-help">Monitoring is separate from automated trading. Order execution remains disabled. You do not need to re-enter a broker password to receive this EA's reports.</p>
    {online && Boolean(state?.positions.length) && (
      <div className="mt-4 overflow-hidden rounded-xl border border-white/10 bg-black/50">
        <div className="flex items-center justify-between border-b border-white/10 bg-black/70 px-3 py-2 text-[11px] font-bold text-zinc-300">
          <span>Open Positions ({state?.positions.length})</span>
          <span className="text-[10px] font-normal text-zinc-400">Scroll to view all</span>
        </div>
        <div className="cw-table-scroll max-h-72 overflow-y-auto">
          <table>
            <thead className="sticky top-0 z-10 bg-[#0b0b0f]">
              <tr><th>Symbol</th><th>Side</th><th>Volume</th><th>SL</th><th>TP</th><th>P&amp;L</th></tr>
            </thead>
            <tbody>
              {state?.positions.map((position) => (
                <tr key={position.ticket}>
                  <td>{position.symbol}</td>
                  <td>{position.type}</td>
                  <td>{position.volume}</td>
                  <td>{position.sl ?? "—"}</td>
                  <td>{position.tp ?? "—"}</td>
                  <td>{money(position.profit)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    )}
  </section>;
}
