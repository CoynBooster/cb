import {useEffect, useState} from "react";
import {ModelProviderMark} from "./ModelProviderMark";
import {memberFetch} from "./SiteAuth";

/** Owner view only: existing read-only status, no provider requests and no model selection. */
export function ConfiguredAnalysis({enabled, preview = false}: {enabled: boolean; preview?: boolean}) {
  const [models, setModels] = useState<string[]>([]);
  useEffect(() => {
    let cancelled = false;
    setModels([]);
    if (!enabled || preview) return;
    void (async () => {
      try {
        const r = await memberFetch("/api/cb/owner/trading-ai");
        if (!r.ok) return;
        const value = await r.json();
        if (cancelled || value.routerlab?.configured !== true) return;
        setModels([...new Set<string>([value.routerlab.primaryModel, value.routerlab.fallbackModel]
          .filter((m): m is string => typeof m === "string" && m.length > 0 && m.length <= 200))]);
      } catch { /* No configuration claim when status cannot be read. */ }
    })();
    return () => { cancelled = true; };
  }, [enabled, preview]);
  if (!models.length) return null;
  return <div className="cb-analysis-strip" aria-label="Configured analysis models">
    <span>Analysis configuration</span><div>{models.map(model => <span className="cb-analysis-chip" key={model}><ModelProviderMark model={model} /><span>{model}</span></span>)}</div>
    <small>Configured models—not proof of an active response.</small>
  </div>;
}
