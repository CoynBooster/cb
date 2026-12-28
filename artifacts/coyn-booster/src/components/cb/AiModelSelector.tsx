import { useEffect, useState } from "react";
import { Check, RefreshCw, ShieldCheck } from "lucide-react";
import { ModelProviderMark } from "./ModelProviderMark";
import { memberFetch } from "./SiteAuth";
import {
  AI_REVIEW_MODE_LABELS,
  AI_ROLE_LABELS,
  DEFAULT_AI_BRAIN_SELECTION,
  OPENROUTER_ALLOWLISTED_MODELS,
  type AiBrainPublicStatus,
  type AiBrainSelection,
  type AiModelRole,
  type AiReviewMode,
  type ModelVerificationState,
} from "../../lib/ai-brain-config";

function stateBadge(state: ModelVerificationState) {
  switch (state) {
    case "test_passed":
      return { label: "Test passed", cls: "border-emerald-500/40 bg-emerald-500/10 text-emerald-300" };
    case "available":
      return { label: "Available", cls: "border-sky-500/40 bg-sky-500/10 text-sky-300" };
    case "key_configured":
      return { label: "Key configured (untested)", cls: "border-amber-500/40 bg-amber-500/10 text-amber-300" };
    case "selected":
      return { label: "Selected (no key)", cls: "border-zinc-500/40 bg-zinc-500/10 text-zinc-300" };
    case "rate_limited":
      return { label: "Rate limited", cls: "border-amber-500/40 bg-amber-500/10 text-amber-300" };
    case "unavailable":
      return { label: "Unavailable", cls: "border-red-500/40 bg-red-500/10 text-red-300" };
    case "error":
      return { label: "Test failed", cls: "border-red-500/40 bg-red-500/10 text-red-300" };
    default:
      return { label: "Not selected", cls: "border-white/10 bg-white/5 text-zinc-400" };
  }
}

export function AiModelSelector({ preview = false }: { preview?: boolean }) {
  const [status, setStatus] = useState<AiBrainPublicStatus | null>(null);
  const [draft, setDraft] = useState<AiBrainSelection>(DEFAULT_AI_BRAIN_SELECTION);
  const [busy, setBusy] = useState(false);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  async function load() {
    if (preview) {
      setNotice("Layout preview: server keys, live availability, and saved selections are not read.");
      return;
    }
    setError("");
    try {
      const res = await memberFetch("/api/cb/owner/ai-models");
      const data = (await res.json()) as AiBrainPublicStatus & { error?: string };
      if (!res.ok) throw new Error(data.error || "Could not load AI model settings.");
      setStatus(data);
      setDraft(data.selection);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load AI model settings.");
    }
  }

  useEffect(() => {
    void load();
  }, [preview]);

  const models = status?.allowlist ?? OPENROUTER_ALLOWLISTED_MODELS;
  const selectedIds = new Set(
    [draft.primaryModelId, ...draft.reviewerModelIds].filter((id): id is string => Boolean(id)),
  );
  const selectedCount = selectedIds.size;

  function toggleModel(modelId: string, suggestedRole: AiModelRole) {
    setDraft((prev) => {
      if (prev.primaryModelId === modelId) {
        const [nextPrimary, ...rest] = prev.reviewerModelIds;
        return {
          ...prev,
          primaryModelId: nextPrimary ?? null,
          reviewerModelIds: rest,
        };
      }
      if (prev.reviewerModelIds.includes(modelId)) {
        return {
          ...prev,
          reviewerModelIds: prev.reviewerModelIds.filter((id) => id !== modelId),
        };
      }
      if (!prev.primaryModelId) {
        return {
          ...prev,
          primaryModelId: modelId,
          modelRoles: { ...prev.modelRoles, [modelId]: prev.modelRoles[modelId] ?? "primary_analyst" },
        };
      }
      if (prev.reviewerModelIds.length >= 4) return prev;
      return {
        ...prev,
        reviewerModelIds: [...prev.reviewerModelIds, modelId],
        modelRoles: { ...prev.modelRoles, [modelId]: prev.modelRoles[modelId] ?? suggestedRole },
      };
    });
  }

  function makePrimary(modelId: string) {
    setDraft((prev) => {
      const others = [prev.primaryModelId, ...prev.reviewerModelIds].filter(
        (id): id is string => Boolean(id) && id !== modelId,
      );
      return {
        ...prev,
        primaryModelId: modelId,
        reviewerModelIds: [...new Set(others)].slice(0, 4),
        modelRoles: { ...prev.modelRoles, [modelId]: "primary_analyst" },
      };
    });
  }

  async function saveConfiguration() {
    if (preview) return;
    setBusy(true);
    setNotice("");
    setError("");
    try {
      const res = await memberFetch("/api/cb/owner/ai-models", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(draft),
      });
      const data = (await res.json()) as AiBrainPublicStatus & { error?: string };
      if (!res.ok) throw new Error(data.error || "Could not save AI model selection.");
      setStatus(data);
      setDraft(data.selection);
      setNotice("Saved AI model selection on the server. Availability and test status update only after a real server check.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save AI model selection.");
    } finally {
      setBusy(false);
    }
  }

  async function checkAvailability() {
    if (preview) return;
    setBusy(true);
    setNotice("");
    setError("");
    try {
      const res = await memberFetch("/api/cb/owner/ai-models/check", { method: "POST" });
      const data = (await res.json()) as AiBrainPublicStatus & { error?: string; errorCode?: string | null };
      if (!res.ok) throw new Error(data.error || "Availability check failed.");
      setStatus(data);
      setNotice(
        data.errorCode
          ? `Availability check returned: ${data.errorCode}.`
          : "Checked live OpenRouter model availability.",
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Availability check failed.");
    } finally {
      setBusy(false);
    }
  }

  async function runModelTest(modelId: string) {
    if (preview) return;
    setTestingId(modelId);
    setNotice("");
    setError("");
    try {
      const res = await memberFetch("/api/cb/owner/ai-models/test", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ modelId }),
      });
      const data = (await res.json()) as AiBrainPublicStatus & {
        error?: string;
        testResult?: { ok: boolean; errorCode: string | null; latencyMs: number };
      };
      if (!res.ok) throw new Error(data.error || "Model test failed.");
      setStatus(data);
      if (data.testResult?.ok) {
        setNotice(`Live probe passed for ${modelId} (${data.testResult.latencyMs}ms).`);
      } else {
        setError(`Live probe failed for ${modelId}: ${data.testResult?.errorCode ?? "unknown error"}.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Model test failed.");
    } finally {
      setTestingId(null);
    }
  }

  const anyTestPassed = Object.values(status?.modelStates ?? {}).some((m) => m.state === "test_passed");
  const gatewayStatusLabel = preview
    ? "Preview"
    : !status?.keyConfigured
      ? "No key"
      : anyTestPassed
        ? "Test passed"
        : "Untested";

  return (
    <section className="cw-panel space-y-5" aria-label="Choose your AI models">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="cw-eyebrow">AI DECISION BRAIN · DEMO ONLY</p>
          <h2 className="text-xl font-semibold text-white">Choose your AI models</h2>
          <p className="cw-help mt-1">
            Select one primary model for normal candidate analysis and optional reviewer models for secondary checks.
            Reviewers are not called on every market tick. Role descriptions are guidance about intended use — not proof of capability or profitability.
          </p>
        </div>
        {!preview && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="cw-secondary min-h-[44px]"
              disabled={busy}
              onClick={() => void checkAvailability()}
            >
              <RefreshCw size={15} /> Check availability
            </button>
          </div>
        )}
      </div>

      {/* Reference-style 3-tile summary using Coyn Booster theme tokens */}
      <div className="cb-model-overview" aria-label="AI configuration summary">
        <div>
          <span>AI models</span>
          <strong>{selectedCount} Selected</strong>
        </div>
        <div>
          <span>Trading platform</span>
          <strong>MT5 (Demo only)</strong>
        </div>
        <div>
          <span>Gateway status</span>
          <strong>{gatewayStatusLabel}</strong>
        </div>
      </div>

      <div className="rounded-xl border border-white/10 bg-black/30 p-3 text-xs text-zinc-300">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-medium text-white">
            <ShieldCheck size={15} /> OpenRouter server key
          </span>
          <span className="font-mono text-[11px] text-zinc-300">
            {status?.keyConfigured ? `Configured (${status.keyMaskedHint})` : "Not configured"}
          </span>
        </div>
        <p className="mt-1.5 text-[11px] text-zinc-400">
          AI provider billing is separate. Keys stay in server environment variables and are never exposed in browser code. Spend totals depend on provider-reported costs and may be incomplete; set limits with your provider too.
        </p>
      </div>

      {/* Stacked full-width selectable model cards */}
      <div className="grid gap-3" role="group" aria-label="Selectable AI models">
        {models.map((model) => {
          const isSelected = selectedIds.has(model.id);
          const isPrimary = draft.primaryModelId === model.id;
          const mState = status?.modelStates?.[model.id];
          const badge = stateBadge(
            mState?.state ?? (isSelected ? (status?.keyConfigured ? "key_configured" : "selected") : "not_selected"),
          );
          const activeRole: AiModelRole = isPrimary
            ? "primary_analyst"
            : draft.modelRoles[model.id] ?? model.suggestedRole;

          return (
            <article
              key={model.id}
              className={`rounded-2xl border p-4 transition-colors ${
                isSelected
                  ? "border-[var(--cb-accent)] bg-[var(--cb-accent-soft)]"
                  : "border-[var(--cw-line)] bg-[var(--cw-bg)]"
              }`}
            >
              <div className="flex items-start gap-3">
                <ModelProviderMark model={model.id} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-semibold text-white">{model.displayName}</h3>
                    {isPrimary && (
                      <span className="rounded-full border border-[var(--cb-accent-line)] bg-[var(--cb-accent-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--cb-accent-ink)]">
                        Primary
                      </span>
                    )}
                    <span className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${badge.cls}`}>
                      {badge.label}
                    </span>
                  </div>
                  <p className="mt-0.5 font-mono text-[11px] text-zinc-400 break-all">{model.id}</p>
                  <p className="mt-1.5 text-xs text-zinc-300">{model.roleGuidance}</p>

                  <div className="mt-3 flex flex-wrap items-center gap-3 text-[11px] text-zinc-400">
                    <span>Role: <strong className="text-zinc-200">{AI_ROLE_LABELS[activeRole]}</strong></span>
                    <span>
                      Pricing:{" "}
                      {model.pricingUsdPerMillion ? (
                        <strong className="text-zinc-200">
                          ${model.pricingUsdPerMillion.input}/${model.pricingUsdPerMillion.output} per 1M
                        </strong>
                      ) : (
                        <a
                          href={model.pricingUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="underline underline-offset-2 text-zinc-300"
                        >
                          pricing unavailable (view provider rates)
                        </a>
                      )}
                    </span>
                    {mState?.lastLatencyMs != null && <span>Last probe: {mState.lastLatencyMs}ms</span>}
                    {mState?.lastErrorCode && <span className="text-red-300">Error: {mState.lastErrorCode}</span>}
                  </div>

                  {isSelected && (
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      {!isPrimary && (
                        <button
                          type="button"
                          className="cw-secondary min-h-[36px] px-3 py-1 text-xs"
                          onClick={() => makePrimary(model.id)}
                        >
                          Set as primary
                        </button>
                      )}
                      {!isPrimary && (
                        <select
                          aria-label={`Role for ${model.displayName}`}
                          value={activeRole}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              modelRoles: {
                                ...prev.modelRoles,
                                [model.id]: e.target.value as AiModelRole,
                              },
                            }))
                          }
                          className="min-h-[36px] rounded-lg border border-white/15 bg-black/60 px-2.5 text-xs text-white"
                        >
                          <option value="independent_reviewer">Independent reviewer</option>
                          <option value="risk_reviewer">Risk reviewer</option>
                          <option value="context_reviewer">Context reviewer</option>
                        </select>
                      )}
                      {!preview && (
                        <button
                          type="button"
                          className="cw-secondary min-h-[36px] px-3 py-1 text-xs"
                          disabled={testingId === model.id || !status?.keyConfigured}
                          onClick={() => void runModelTest(model.id)}
                        >
                          {testingId === model.id ? "Testing..." : "Run live test"}
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Right-side circular selector matching reference hierarchy */}
                <button
                  type="button"
                  aria-label={isSelected ? `Deselect ${model.displayName}` : `Select ${model.displayName}`}
                  aria-pressed={isSelected}
                  onClick={() => toggleModel(model.id, model.suggestedRole)}
                  className={`mt-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border transition-colors ${
                    isSelected
                      ? "border-[var(--cb-accent)] bg-[var(--cb-accent)] text-[#080b0e]"
                      : "border-white/25 bg-transparent text-transparent hover:border-white/50"
                  }`}
                >
                  <Check size={16} strokeWidth={3} />
                </button>
              </div>
            </article>
          );
        })}
      </div>

      {/* Empty state */}
      {selectedCount === 0 && (
        <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
          No AI model is selected yet. The bot will stay on <strong>WAIT</strong> and will not fall back to retired strategies.
        </p>
      )}

      {/* Review mode + spend caps */}
      <div className="grid gap-3 rounded-xl border border-white/10 bg-black/30 p-4 sm:grid-cols-2">
        <label className="grid gap-1 text-xs text-zinc-300 sm:col-span-2">
          <span>Reviewer call policy</span>
          <select
            value={draft.reviewMode}
            onChange={(e) => setDraft((prev) => ({ ...prev, reviewMode: e.target.value as AiReviewMode }))}
            className="min-h-[44px] rounded-xl border border-white/15 bg-black/60 px-3 text-xs text-white"
          >
            {(Object.keys(AI_REVIEW_MODE_LABELS) as AiReviewMode[]).map((mode) => (
              <option key={mode} value={mode}>
                {AI_REVIEW_MODE_LABELS[mode]}
              </option>
            ))}
          </select>
        </label>

        <label className="grid gap-1 text-xs text-zinc-300">
          <span>Daily spend cap (USD)</span>
          <input
            type="number"
            min="0"
            max="500"
            step="0.5"
            value={draft.dailySpendCapUsd}
            onChange={(e) =>
              setDraft((prev) => ({ ...prev, dailySpendCapUsd: Math.max(0, Number(e.target.value) || 0) }))
            }
            className="min-h-[44px] rounded-xl border border-white/15 bg-black/60 px-3 text-xs text-white"
          />
        </label>

        <label className="grid gap-1 text-xs text-zinc-300">
          <span>Monthly spend cap (USD)</span>
          <input
            type="number"
            min="0"
            max="5000"
            step="1"
            value={draft.monthlySpendCapUsd}
            onChange={(e) =>
              setDraft((prev) => ({ ...prev, monthlySpendCapUsd: Math.max(0, Number(e.target.value) || 0) }))
            }
            className="min-h-[44px] rounded-xl border border-white/15 bg-black/60 px-3 text-xs text-white"
          />
        </label>

        <label className="flex min-h-[44px] items-center gap-2 text-xs text-zinc-200 sm:col-span-2">
          <input
            type="checkbox"
            checked={draft.enabled}
            onChange={(e) => setDraft((prev) => ({ ...prev, enabled: e.target.checked }))}
            className="h-4 w-4 accent-[var(--cb-accent)]"
          />
          Enable OpenRouter AI decision brain (demo accounts only; WAIT on error/disagreement)
        </label>
      </div>

      {/* Truthful usage/cost summary */}
      <div className="rounded-xl border border-white/10 bg-black/40 p-4 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-zinc-400">Provider-reported usage (may be incomplete)</span>
          <strong className="text-white">
            {status
              ? `$${status.usage.dailySpendUsd.toFixed(4)} today · $${status.usage.monthlySpendUsd.toFixed(4)} month`
              : "No usage loaded"}
          </strong>
        </div>
        <p className="mt-1 text-[11px] text-zinc-400">
          Calls today: {status?.usage.callsToday ?? 0} · Spend caps: ${draft.dailySpendCapUsd.toFixed(2)}/day, ${draft.monthlySpendCapUsd.toFixed(2)}/month.
          {status?.usage.dailyCapReached || status?.usage.monthlyCapReached
            ? " Spend cap reached — new AI calls are paused."
            : ""}
          {status?.usage.lowBalanceWarning ? " Low balance warning active." : ""}
        </p>
        <p className="mt-1 text-[11px] text-zinc-500">
          Pay-as-you-go removes fixed chat-subscription limits but is NOT unlimited: provider rate limits, outages, and balance still apply.
        </p>
      </div>

      <button
        type="button"
        className="cw-primary cw-full min-h-[48px]"
        disabled={busy || preview}
        onClick={() => void saveConfiguration()}
      >
        {busy ? "Saving..." : "Configure & save AI model selection"}
      </button>

      {notice && <p role="status" className="cw-help text-zinc-200">{notice}</p>}
      {error && <p role="alert" className="cw-notice">{error}</p>}
    </section>
  );
}
