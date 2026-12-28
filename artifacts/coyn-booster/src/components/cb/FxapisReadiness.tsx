import { useState } from "react";
import { memberFetch } from "./SiteAuth";

type Readiness = {
  ok: boolean;
  state: string;
  message: string;
  currency: string | null;
  currencyBlocker: string | null;
};

export function FxapisReadiness({ canCheck }: { canCheck: boolean }) {
  const [status, setStatus] = useState<Readiness | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function check() {
    if (busy) return;
    setBusy(true);
    setError("");
    setStatus(null);
    try {
      const response = await memberFetch("/api/cb/owner/fxapis-readiness");
      const data = await response.json();
      if (typeof data.ok !== "boolean" || typeof data.message !== "string") {
        throw new Error("FXAPIS readiness could not be checked. Sign in as the top owner and retry.");
      }
      setStatus(data as Readiness);
    } catch {
      setError("FXAPIS readiness could not be checked. Sign in as the top owner and retry.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mt-4 rounded-2xl border border-amber-400/30 bg-amber-500/10 p-4 text-sm text-amber-100" aria-label="FXAPIS migration readiness">
      <h2 className="font-bold">FXAPIS: read-only, not switched to trading</h2>
      <p className="mt-2">No FXAPIS orders or closes are enabled. Verify prior Tickwire sessions and open positions separately in MT5.</p>
      <p className="mt-2">The owner’s screenshot showed ZAR and a USD break-even blocker on Tickwire. FXAPIS account currency must be checked separately. No AI analysis is requested for entries blocked by this policy.</p>
      {canCheck && <button type="button" disabled={busy} onClick={() => void check()} className="mt-3 rounded-xl border border-amber-300/40 px-4 py-2 font-semibold disabled:opacity-50">{busy ? "Checking…" : "Check FXAPIS readiness"}</button>}
      {error && <p role="alert" className="mt-2">{error}</p>}
      {status && <div role="status" className="mt-3 space-y-1">
        <p>{status.message}</p>
        {status.ok && <p>Provider account state: {status.state}. Provider-reported currency: {status.currency ?? "unavailable"} (freshness not confirmed).</p>}
        {status.currencyBlocker && <p>{status.currencyBlocker}</p>}
        <p>Execution remains disabled, even if the account reports USD.</p>
      </div>}
    </section>
  );
}
