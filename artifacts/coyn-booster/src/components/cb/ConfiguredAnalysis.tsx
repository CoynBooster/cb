import { useEffect, useState } from "react";
import { ModelProviderMark } from "./ModelProviderMark";
import { memberFetch } from "./SiteAuth";

type BrainSummary = {
  models: string[];
  platform: string;
  statusLabel: string;
};

/** Owner view only: read-only status from server configuration; no secrets, no fake pricing, no selection mutation. */
export function ConfiguredAnalysis({ enabled, preview = false }: { enabled: boolean; preview?: boolean }) {
  const [summary, setSummary] = useState<BrainSummary | null>(null);

  useEffect(() => {
    let cancelled = false;
    setSummary(null);
    if (!enabled || preview) return;
    void (async () => {
      try {
        const brainRes = await memberFetch("/api/cb/owner/ai-models");
        if (brainRes.ok) {
          const data = await brainRes.json();
          const ids = [
            data?.selection?.primaryModelId,
            ...(Array.isArray(data?.selection?.reviewerModelIds) ? data.selection.reviewerModelIds : []),
          ].filter((m): m is string => typeof m === "string" && m.length > 0 && m.length <= 200);
          const unique = [...new Set(ids)];
          if (unique.length && !cancelled) {
            const anyTestPassed = Object.values(data?.modelStates ?? {}).some(
              (s: any) => s?.state === "test_passed",
            );
            setSummary({
              models: unique,
              platform: "MT5 (Demo)",
              statusLabel: !data?.keyConfigured
                ? "Key missing"
                : anyTestPassed
                  ? "Test passed"
                  : "Configured (untested)",
            });
            return;
          }
        }
        const r = await memberFetch("/api/cb/owner/trading-ai");
        if (!r.ok) return;
        const value = await r.json();
        if (cancelled || value.routerlab?.configured !== true) return;
        const fallbackIds = [
          ...new Set<string>(
            [value.routerlab.primaryModel, value.routerlab.fallbackModel].filter(
              (m): m is string => typeof m === "string" && m.length > 0 && m.length <= 200,
            ),
          ),
        ];
        if (!fallbackIds.length) return;
        setSummary({
          models: fallbackIds,
          platform: "MT5 (Demo)",
          statusLabel: value.routerlab.connectionVerified ? "Recent review" : "Configured (untested)",
        });
      } catch {
        /* No configuration claim when status cannot be read. */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [enabled, preview]);

  if (!summary || !summary.models.length) return null;

  return (
    <div className="cb-analysis-strip" aria-label="Configured analysis models">
      <span>
        AI models: <strong>{summary.models.length}</strong> selected · Platform: <strong>{summary.platform}</strong> · Status:{" "}
        <strong>{summary.statusLabel}</strong>
      </span>
      <div>
        {summary.models.map((model) => (
          <span className="cb-analysis-chip" key={model}>
            <ModelProviderMark model={model} />
            <span>{model}</span>
          </span>
        ))}
      </div>
      <small>Configured models only — not proof of an active response until tested server-side.</small>
    </div>
  );
}
