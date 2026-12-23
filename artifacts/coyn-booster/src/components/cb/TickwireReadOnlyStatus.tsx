import { useState } from "react";
import { memberFetch } from "./SiteAuth";

type TickwireStatus = {
  state: "not_configured" | "connected" | "blocked";
  checkedAt: string | null;
  missing?: string[];
  errorCode?: string;
  message: string;
  accountVerified?: boolean;
  symbols?: Array<{
    symbol: string;
    available: boolean;
    specificationVerified: boolean;
  }>;
};

export function TickwireReadOnlyStatus({ preview = false }: { preview?: boolean }) {
  const [status, setStatus] = useState<TickwireStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [requestError, setRequestError] = useState("");

  async function checkConnection() {
    if (preview || busy) return;
    setBusy(true);
    setRequestError("");
    try {
      const response = await memberFetch("/api/cb/owner/tickwire-status", { method: "GET" });
      const value = (await response.json().catch(() => null)) as (TickwireStatus & { error?: string }) | null;
      if (!value || !["not_configured", "connected", "blocked"].includes(value.state)) {
        const detail =
          typeof value?.error === "string" && value.error.trim()
            ? value.error
            : response.status === 404
              ? "The Tickwire status endpoint is missing from this deployment. Deploy the latest merged code."
              : response.status === 401
                ? "Your sign-in session may have expired. Sign out, sign in again, and retry."
                : response.status === 403
                  ? "This signed-in account is not authorized to check Tickwire."
                  : `The website returned HTTP ${response.status} instead of a Tickwire status.`;
        throw new Error(detail);
      }
      setStatus(value);
    } catch (error) {
      setRequestError(error instanceof Error ? error.message : "Tickwire status could not be checked.");
    } finally {
      setBusy(false);
    }
  }

  const badge =
    status?.state === "connected"
      ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
      : status?.state === "blocked"
        ? "border-amber-500/40 bg-amber-500/10 text-amber-200"
        : "border-white/15 bg-white/5 text-zinc-300";

  return (
    <section className="cw-panel space-y-4" aria-live="polite">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="cw-eyebrow">READ-ONLY PROVIDER CHECK</p>
          <h2>Tickwire connection</h2>
        </div>
        <span className={`rounded-full border px-3 py-1 text-xs font-bold ${badge}`}>
          {preview ? "Preview only" : status?.state === "connected" ? "Verified" : status?.state === "blocked" ? "Needs attention" : status?.state === "not_configured" ? "Not configured" : "Not checked"}
        </span>
      </div>

      <p className="cw-help">
        Checks the server-configured Exness demo account and its exact symbols. The API key stays on the server. This check does not stream live prices or place, change, or close trades.
      </p>

      {preview ? (
        <p className="cw-notice">The isolated preview does not contact Tickwire or load account data.</p>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className="cw-secondary" disabled={busy} onClick={() => void checkConnection()}>
            {busy ? "Checking…" : "Check Tickwire"}
          </button>
          {status?.checkedAt && (
            <span className="text-xs text-zinc-400">
              Checked {new Date(status.checkedAt).toLocaleString()}
            </span>
          )}
        </div>
      )}

      {requestError && <p role="alert" className="cw-notice">{requestError}</p>}
      {status && (
        <div className="space-y-3">
          <p className="text-sm text-zinc-200">{status.message}</p>
          {status.missing && status.missing.length > 0 && (
            <p className="text-xs text-zinc-400">
              Missing server settings: <code>{status.missing.join(", ")}</code>
            </p>
          )}
          {status.errorCode && <p className="text-xs text-zinc-400">Check code: <code>{status.errorCode}</code></p>}
          {status.symbols && status.symbols.length > 0 && (
            <ul className="grid gap-2 sm:grid-cols-2">
              {status.symbols.map((item) => (
                <li key={item.symbol} className="rounded-lg border border-white/10 bg-black/25 px-3 py-2 text-sm">
                  <strong className="text-white">{item.symbol}</strong>
                  <span className="ml-2 text-zinc-400">
                    {!item.available ? "Not available" : item.specificationVerified ? "Verified" : "Specification not verified"}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
