import { modelIdentity } from "../../lib/model-identity";

export function ModelProviderMark({ model }: { model?: string | null }) {
  const identity = modelIdentity(model);
  return <span className="cb-model-icon" aria-label={`${identity.label} configuration`}>
    {identity.mark ? <img width={26} height={26} src={`${import.meta.env.BASE_URL}model-providers/${identity.mark}.svg`} alt={`${identity.label} mark`} /> : <span aria-hidden="true">{identity.badge}</span>}
  </span>;
}
