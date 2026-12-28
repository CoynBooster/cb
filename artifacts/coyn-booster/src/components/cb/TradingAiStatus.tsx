import { ModelProviderMark } from "./ModelProviderMark";
import { useEffect, useState } from "react";
import { memberFetch } from "./SiteAuth";

type Usage = {
  inputTokens: number | null;
  outputTokens: number | null;
  estimatedCostUsd: number | null;
};
type ReviewResult = {
  decision?: "APPROVE" | "REJECT" | "UNCERTAIN" | null;
  confidence?: number | null;
  reason?: string;
  requestedModel?: string | null;
  returnedModel?: string | null;
  failureCategory?: string;
  calls?: number;
  usage?: Usage;
};
type ReviewRow = { id: string; created_at: string; status: string; result: ReviewResult };
type Status = {
  configured: boolean;
  primary: { provider: string; model: string; endpoint: string } | null;
  fallback: { provider: string; model: string; endpoint: string } | null;
  routerlab: {
    mode: string;
    modeLabel: string;
    configured: boolean;
    connectionVerified: boolean;
    primaryModel: string;
    fallbackModel: string;
    endpoint: string | null;
    maxTokens: number;
    timeoutSeconds: number;
    callsUsed: number;
    maxCallsPerHour: number;
    lastDecision: string | null;
    lastModel: string | null;
    lastResultAt: string | null;
    lastFailure: string | null;
    notice: string;
  };
  routerlabReviews: ReviewRow[];
  recentRequests: { id: string; created_at: string; status: string }[];
};

function cost(value: number | null | undefined) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? `$${value.toFixed(6)}`
    : "Not reported";
}

export function TradingAiStatus({ preview = false }: { preview?: boolean }) {
  const [state, setState] = useState<Status | null>(null);
  const [error, setError] = useState("");
  async function refresh() {
    if (preview) {
      setError("Layout preview: provider settings and account data are not read.");
      return;
    }
    try {
      const response = await memberFetch("/api/cb/owner/trading-ai");
      const value = await response.json();
      if (!response.ok) throw new Error(value.error || "AI status unavailable.");
      setState(value);
      setError("");
    } catch (error) {
      setError(error instanceof Error ? error.message : "AI status unavailable.");
    }
  }
  useEffect(() => { if (!preview) void refresh(); }, [preview]);
  const ai = state?.routerlab;
  const modeTone = ai?.mode === "HYBRID_AI"
    ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
    : ai?.mode === "AUTONOMOUS"
      ? "border-sky-500/40 bg-sky-500/10 text-sky-300"
      : "border-amber-500/40 bg-amber-500/10 text-amber-300";

  return <section className="cw-panel">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h2>RouterLab trading review</h2><p className="cw-help">Standalone legacy reviewer status, kept for reference only. Live bot entries are decided only by your OpenRouter AI Brain models above — never a local strategy or silent fallback.</p></div>
      {ai && <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${modeTone}`}>{ai.modeLabel}</span>}
    </div>
    <div className="cb-model-overview" aria-label="Analysis configuration summary">
      <div><span>Configured models</span><strong>{ai ? [ai.primaryModel, ai.fallbackModel].filter(Boolean).length : "—"}</strong></div>
      <div><span>Provider review</span><strong>{ai?.connectionVerified ? "Recent response" : "Not verified"}</strong></div>
      <div><span>API pricing</span><strong>Usage based</strong></div>
    </div>
    <h3 className="mt-5 text-base font-semibold text-white">Your analysis models</h3>
    <p className="cw-help">Primary and fallback configuration—not a model marketplace. Provider logos identify configured namespaces, not verified API access.</p>
    <div className="cb-model-grid mt-5" aria-label="Configured analysis models">
      {([
        ["Primary analyst", ai?.primaryModel],
        ["Fallback model", ai?.fallbackModel],
      ] as const).map(([role, model]) => <article key={role} className="cb-model-card">
        <ModelProviderMark model={model} />
        <div><p>{role}</p><h3>{model || "No configuration loaded"}</h3><small>{model ? "Configured model ID · availability requires provider verification" : "Sign in and refresh to read server configuration"}</small></div>
      </article>)}
    </div>
    <p className="cw-help">Model IDs are managed by an authorized administrator on the server. API usage is billed separately; no model purchase or checkout is offered here.</p>
    <dl className="cw-ai-status mt-4">
      <dt>Provider</dt><dd>RouterLab</dd>
      <dt>Endpoint</dt><dd>{ai?.endpoint ?? "Invalid or unset base URL"}</dd>
      <dt>Configuration</dt><dd>{ai?.configured ? "Server settings present" : "Not configured"}</dd>
      <dt>Successful model review</dt><dd>{ai?.connectionVerified ? "Verified by a real successful review" : "Not yet verified"}</dd>
      <dt>Last decision</dt><dd>{ai?.lastDecision ?? "None recorded"}{ai?.lastModel ? ` · ${ai.lastModel}` : ""}</dd>
      <dt>Provider call budget</dt><dd>{ai ? `${ai.callsUsed} / ${ai.maxCallsPerHour} calls this hour` : "—"}</dd>
      <dt>Request limits</dt><dd>{ai ? `${ai.maxTokens} tokens · ${ai.timeoutSeconds}s timeout` : "512 tokens · 20s timeout"}</dd>
      <dt>Last review</dt><dd>{ai?.lastResultAt ? new Date(ai.lastResultAt).toLocaleString() : "No review yet"}</dd>
    </dl>
    {ai && <p className="cw-help mt-3">{ai.notice}{ai.lastFailure ? ` Latest safe failure code: ${ai.lastFailure}.` : ""}</p>}

    <button className="cw-secondary mt-3" onClick={() => void refresh()}>Refresh AI status</button>
    {error && <p className="cw-notice mt-3" role="status">{error}</p>}

    <details className="mt-5 rounded-xl border border-white/10 bg-black/30 p-4">
      <summary className="cursor-pointer text-sm font-semibold text-white">Render environment settings</summary>
      <p className="cw-help mt-2">Set these in the Render service environment. Keep the key server-side; never put it in browser code, this panel, logs, or Git.</p>
      <ul className="mt-3 space-y-1 font-mono text-[11px] text-zinc-300">
        <li>AI_PROVIDER=routerlab</li>
        <li>AI_ENABLED=true</li>
        <li>ROUTERLAB_API_KEY=&lt;private server secret&gt;</li>
        <li>ROUTERLAB_BASE_URL=https://api.routerlab.ch/v1</li>
        <li>ROUTERLAB_MODEL=gpt-6-luna-trial</li>
        <li>ROUTERLAB_FALLBACK_MODEL=minimax-m3.1-flash-trial</li>
        <li>AI_MAX_TOKENS=512</li>
        <li>AI_TIMEOUT_SECONDS=20</li>
        <li>ROUTERLAB_INPUT_COST_USD_PER_MILLION=&lt;optional provider rate&gt;</li>
        <li>ROUTERLAB_OUTPUT_COST_USD_PER_MILLION=&lt;optional provider rate&gt;</li>
      </ul>
      <p className="cw-help mt-3">Reference only — these legacy RouterLab environment variables are NOT used by the live bot loop. Live entries use your OpenRouter AI Brain models above (set OPENROUTER_API_KEY on the server) and open nothing new when AI is unavailable, invalid, or unconfigured. No local strategy fallback runs.</p>
    </details>

    <h3 className="mt-6">Recent RouterLab reviews</h3>
    <p className="cw-help">Only hashed candidate IDs, decisions, model names, timing, and usage metadata are retained. Full market/account snapshots and API keys are not stored.</p>
    {state?.routerlabReviews.length ? <ul className="mt-2 space-y-2">
      {state.routerlabReviews.map((row) => {
        const result = row.result || {};
        const usage = result.usage;
        return <li key={row.id} className="rounded-lg border border-white/10 bg-black/30 p-3 text-xs">
          <div className="flex flex-wrap justify-between gap-2">
            <strong>{result.decision ?? (row.status === "unavailable" ? "AI TEMPORARILY UNAVAILABLE" : row.status.toUpperCase())}</strong>
            <span>{new Date(row.created_at).toLocaleString()}</span>
          </div>
          <p className="mt-1 text-zinc-400">{result.returnedModel ?? result.requestedModel ?? "No model response"}{typeof result.confidence === "number" ? ` · ${result.confidence}/100 confidence` : ""}</p>
          {result.reason && <p className="mt-1 text-zinc-300">{result.reason}</p>}
          <p className="mt-1 text-zinc-500">
            Calls: {result.calls ?? "—"} · Tokens: {usage?.inputTokens ?? "?"} in / {usage?.outputTokens ?? "?"} out · Estimated cost: {cost(usage?.estimatedCostUsd)}
          </p>
        </li>;
      })}
    </ul> : <p className="cw-help mt-2">No RouterLab candidate review has run. Configuration does not count as a successful connection.</p>}

    <details className="mt-6">
      <summary className="cursor-pointer text-sm">Legacy contextual candle analysis</summary>
      <p className="cw-help mt-2">This separate owner-supplied-candle endpoint is not connected to automatic order execution.</p>
      <p className="cw-help">Provider: {state?.primary?.provider ?? "Not configured"} · Model: {state?.primary?.model ?? "None"}</p>
      <p className="cw-help">Recent contextual requests: {state?.recentRequests.length ?? 0}</p>
    </details>
  </section>;
}
