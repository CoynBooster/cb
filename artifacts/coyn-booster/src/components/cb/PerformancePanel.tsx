import { useEffect, useState } from "react";
import { AlertTriangle, BarChart3 } from "lucide-react";
import { memberFetch } from "./SiteAuth";
import type { PerformanceReport, PerformanceRow } from "../../lib/trade-performance";

type Report = PerformanceReport & { days: number };
type View = "symbol" | "strategy" | "both";
const RANGES = [1, 7, 30, 90] as const;
const VIEWS: { id: View; label: string }[] = [
  { id: "symbol", label: "By symbol" },
  { id: "strategy", label: "By strategy" },
  { id: "both", label: "Symbol + strategy" },
];

function money(value: number, currency: string, signed = false) {
  const text = `${currency} ${Math.abs(value).toFixed(2)}`;
  if (!signed) return text;
  return value > 0 ? `+${text}` : value < 0 ? `−${text}` : text;
}
const tone = (value: number) => (value > 0 ? "#4ade80" : value < 0 ? "#f87171" : undefined);

function Table({ rows, currency, firstColumn }: { rows: PerformanceRow[]; currency: string; firstColumn: string }) {
  if (rows.length === 0) return <p className="cw-help">No closed trades in this period.</p>;
  return <div className="cw-table-scroll"><table>
    <thead><tr>
      <th>{firstColumn}</th><th>Trades</th><th>Wins / losses</th><th>Win rate</th><th>Avg win</th><th>Avg loss</th>
      <th>Fees</th><th>Max drawdown</th><th>Profit factor</th><th>Net</th>
    </tr></thead>
    <tbody>{rows.map((row) => <tr key={row.key}>
      <td style={{ color: "#e4e4e7", whiteSpace: "nowrap" }}>{row.key}</td>
      <td>{row.trades}</td>
      <td><span style={{ color: "#4ade80" }}>{row.wins}</span> / <span style={{ color: "#f87171" }}>{row.losses}</span></td>
      <td>{row.winRatePct}%</td>
      <td>{money(row.avgWin, currency)}</td>
      <td>{money(row.avgLoss, currency)}</td>
      <td>{money(row.fees, currency)}</td>
      <td>{money(row.maxDrawdown, currency)}</td>
      <td style={{ color: row.profitFactor === null ? undefined : row.profitFactor < 1 ? "#f87171" : "#4ade80" }}>{row.profitFactor === null ? "—" : row.profitFactor.toFixed(2)}</td>
      <td style={{ color: tone(row.net), fontWeight: 600, whiteSpace: "nowrap" }}>{money(row.net, currency, true)}</td>
    </tr>)}</tbody>
  </table></div>;
}

export function PerformancePanel({ preview = false }: { preview?: boolean }) {
  const [days, setDays] = useState<(typeof RANGES)[number]>(30);
  const [view, setView] = useState<View>("symbol");
  const [report, setReport] = useState<Report | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function load(range = days) {
    if (preview) return;
    setLoading(true);
    setError("");
    try {
      const response = await memberFetch(`/api/cb/owner/tickwire-engine/performance?days=${range}`);
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Performance could not be loaded.");
      setReport(data as Report);
    } catch (err) {
      setReport(null);
      setError(err instanceof Error ? err.message : "Performance could not be loaded.");
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => { void load(days); }, [days, preview]);

  const c = report?.currency ?? "USD";
  const t = report?.totals;
  const rows = report ? (view === "symbol" ? report.bySymbol : view === "strategy" ? report.byStrategy : report.bySymbolStrategy) : [];

  return <>
    <section className="cw-panel">
      <div className="cw-panel-heading">
        <div><h2>Performance</h2><p>Closed trades on your demo account, read from the broker's history. Worst results are listed first.</p></div>
        <span className="cw-tag">CLOSED TRADES ONLY</span>
      </div>
      <div className="cw-actions" style={{ margin: 0 }}>
        {RANGES.map((range) => <button key={range} type="button" className={days === range ? "cw-primary" : "cw-secondary"} aria-pressed={days === range} disabled={loading} onClick={() => setDays(range)}>{range === 1 ? "Last 24 hours" : `Last ${range} days`}</button>)}
        <button type="button" className="cw-secondary" disabled={loading || preview} onClick={() => void load()}>{loading ? "Loading…" : "Refresh"}</button>
      </div>
      {preview && <p className="cw-help">Layout preview: sign in as the owner to see real trade results.</p>}
      {error && <p role="alert" className="cw-notice" style={{ marginTop: 16 }}>{error}</p>}
    </section>

    {t && <div className="cw-metrics">
      {[
        ["Net result", money(t.net, c, true), `${t.trades} closed trade${t.trades === 1 ? "" : "s"}`],
        ["Win rate", `${t.winRatePct}%`, `${t.wins} wins · ${t.losses} losses`],
        ["Fees paid", money(t.fees, c), "Commission and swap"],
        ["Max drawdown", money(t.maxDrawdown, c), "Biggest fall from a high point"],
      ].map(([label, value, note]) => <article className="cw-metric" key={label}><div>{label}</div><strong style={label === "Net result" ? { color: tone(t.net) } : undefined}>{value}</strong><small>{note}</small></article>)}
    </div>}

    {report && report.biggestDrags.length > 0 && <section className="cw-panel">
      <div className="cw-panel-heading"><div><h2>What's hurting results</h2><p>The symbol and strategy pairs losing the most money, and why.</p></div><AlertTriangle size={18} color="#f87171" /></div>
      <ul className="cw-checklist">{report.biggestDrags.map((row) => <li key={row.key}>
        <span><BarChart3 size={14} /></span>
        <div><strong>{row.key}: <span style={{ color: "#f87171" }}>{money(row.net, c, true)}</span></strong>
          {row.problems.map((problem) => <p key={problem}>{problem}</p>)}</div>
      </li>)}</ul>
    </section>}
    {report && t && t.trades > 0 && report.biggestDrags.length === 0 && <section className="cw-panel"><h2>What's hurting results</h2><p className="cw-help">No symbol and strategy pair lost money in this period.</p></section>}

    {report && <section className="cw-panel">
      <div className="cw-actions" style={{ marginTop: 0 }}>{VIEWS.map((v) => <button key={v.id} type="button" className={view === v.id ? "cw-primary" : "cw-secondary"} aria-pressed={view === v.id} onClick={() => setView(v.id)}>{v.label}</button>)}</div>
      <Table rows={rows} currency={c} firstColumn={view === "symbol" ? "Symbol" : view === "strategy" ? "Strategy" : "Symbol · strategy"} />
      <p className="cw-help">Fees are commission plus swap; the spread is already inside each trade's price result. Drawdown is measured on closed results in time order. Trades opened before this update are listed as "Robot (before strategy tagging)".</p>
    </section>}
  </>;
}
