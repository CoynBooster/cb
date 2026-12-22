import { useEffect, useState } from "react";
import { memberFetch } from "./SiteAuth";

type Status = { configured: boolean; primary: { provider: string; model: string; endpoint: string } | null;
  fallback: { provider: string; model: string; endpoint: string } | null; recentRequests: { id: string; created_at: string; status: string }[] };
export function TradingAiStatus({ preview = false }: { preview?: boolean }) {
  const [state, setState] = useState<Status | null>(null), [error, setError] = useState("");
  async function refresh() {
    if (preview) { setError("Layout preview: no provider configuration or account data is read."); return; }
    try {
      const response = await memberFetch("/api/cb/owner/trading-ai"); const value = await response.json();
      if (!response.ok) throw new Error(value.error || "AI status unavailable.");
      setState(value); setError("");
    } catch (error) { setError(error instanceof Error ? error.message : "AI status unavailable."); }
  }
  useEffect(() => { if (!preview) void refresh(); }, [preview]);
  return <section className="cw-panel"><h2>Trading AI configuration</h2><p className="cw-help">Contextual analysis only. No model is currently connected to automatic order execution. Configuration alone is not a successful provider test.</p>
    <dl className="cw-ai-status"><dt>Provider</dt><dd>{state?.primary?.provider ?? "Not configured"}</dd><dt>Exact requested model</dt><dd>{state?.primary?.model ?? "None"}</dd><dt>Endpoint</dt><dd>{state?.primary?.endpoint ?? "—"}</dd><dt>Fallback</dt><dd>{state?.fallback ? `${state.fallback.provider} · ${state.fallback.model}` : "None configured"}</dd><dt>Live market connection</dt><dd>Not integrated with analysis</dd><dt>Order execution</dt><dd>Disabled</dd></dl>
    <button className="cw-secondary" onClick={() => void refresh()}>Refresh AI status</button>
    {error && <p className="cw-notice" role="status">{error}</p>}
    <div className="mt-6 rounded-xl border border-white/10 bg-black/40 p-4">
      <h3 className="text-sm font-semibold text-white">Bring Your Own AI Key (On-Demand Wake-Up)</h3>
      <p className="mt-1 text-xs leading-5 text-zinc-400">
        Coyn Booster&apos;s 6-family price-action confluence scans every 1-minute closed candle locally at $0 AI cost. When you configure your own AI key, it stays idle between setups and wakes up only when a live setup or re-entry opportunity forms — sizing within your equity, free margin, lot cap, and daily drawdown limits.
      </p>
      <ul className="mt-2.5 space-y-1 font-mono text-[11px] text-zinc-300">
        <li>TRADING_AI_PROVIDER (e.g. openai, openrouter, gemini)</li>
        <li>TRADING_AI_MODEL (exact model ID you want to use)</li>
        <li>TRADING_AI_API_KEY (your private API key — never pasted in chat)</li>
      </ul>
    </div>
    <h3 className="mt-6">Recent contextual requests</h3><p className="cw-help">Durably reserved before inference; ten per hour per admin. A fallback may use a second provider call. These records are not a broker-trading or provider-billing reconciliation ledger.</p>
    {state?.recentRequests.length ? <ul>{state.recentRequests.map((row) => <li key={row.id}>{new Date(row.created_at).toLocaleString()} · {row.status}</li>)}</ul> : <p className="cw-help">No recorded contextual requests loaded.</p>}
  </section>;
}
