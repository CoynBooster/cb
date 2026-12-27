import { Play, Square, Activity } from "lucide-react";

type Props = {
  running: boolean; busy: boolean; preview: boolean; canStop: boolean;
  accountAvailable: boolean; positions: number | null; floatingProfit: number | null;
  currency: string; wins?: number; losses?: number;
  onStart: () => void; onStop: () => void;
};
/** Reference-style presentation of reported data only. No execution behaviour lives here. */
export function BotControlDeck(p: Props) {
  const settled = typeof p.wins === "number" && typeof p.losses === "number" ? p.wins + p.losses : 0;
  const pnl = p.floatingProfit !== null && Number.isFinite(p.floatingProfit)
    ? `${p.floatingProfit > 0 ? "+" : ""}${p.floatingProfit.toFixed(2)} ${p.currency}` : "—";
  return <>
    <header className="cb-trader-heading">
      <div><span className="cb-trader-kicker">COYN BOOSTER</span><h2>Trading workspace</h2></div>
      <span className={`cb-trader-state ${p.running ? "is-running" : ""}`} role="status"><i aria-hidden="true" />{p.running ? "Running" : "Stopped"}</span>
    </header>
    <div className="cb-trader-metrics" aria-label="Reported trading results">
      <div><span>Floating P&amp;L</span><strong className={p.floatingProfit !== null && p.floatingProfit < 0 ? "cb-negative" : ""}>{pnl}</strong></div>
      <div><span>Open trades</span><strong>{p.positions ?? "—"}</strong></div>
      <div><span>Closed win rate</span><strong>{settled ? `${Math.round(p.wins! / settled * 100)}%` : "—"}</strong><small>{settled ? `${settled} settled trades` : "No settled results"}</small></div>
    </div>
    <div className="cb-trader-controls" aria-label="Bot Controls">
      <button type="button" className="cb-trader-start" disabled={p.busy || p.preview || p.running} onClick={p.onStart}><Play size={17} aria-hidden="true" />{p.busy && !p.running ? "Starting…" : "Start bot"}</button>
      <button type="button" className="cb-trader-stop" disabled={p.busy || p.preview || !p.canStop} onClick={p.onStop}><Square size={16} aria-hidden="true" />{p.busy && p.running ? "Stopping…" : "Stop bot"}</button>
    </div>
    <p className="cb-trader-connection"><Activity size={13} aria-hidden="true" />{p.accountAvailable ? "Account report available" : "Waiting for account data"}</p>
  </>;
}
