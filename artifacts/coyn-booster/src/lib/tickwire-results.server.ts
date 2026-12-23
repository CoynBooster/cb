/**
 * Tickwire /trade returns HTTP 200 for broker rejections too.
 * Keep acknowledgement, partial fill and verified fill distinct.
 * Sources: https://tickwire.io/docs/idempotency/
 *          https://tickwire.io/docs/reference/trading/
 */
export type TradeDisposition = "ACKNOWLEDGED" | "PARTIAL" | "REJECTED" | "UNKNOWN";
export function classifyTickwireTrade(value: unknown): TradeDisposition {
  if (!value || typeof value !== "object" || Array.isArray(value)) return "UNKNOWN";
  const result = value as Record<string, unknown>;
  if (result.outcome === "unknown") return "UNKNOWN";
  if (result.outcome === "rejected") return "REJECTED";
  if (!Number.isInteger(result.numericCode)) return "UNKNOWN";
  if (![0, 10008, 10009, 10010, 10025].includes(result.numericCode as number)) {
    return "UNKNOWN"; // Contradictory code/outcome is not evidence of rejection.
  }
  if (result.outcome === "partial" || result.numericCode === 10010) return "PARTIAL";
  if (result.outcome === "applied" || result.outcome === "no_change") return "ACKNOWLEDGED";
  return "UNKNOWN";
}

export function classifyTickwireHttp(status: number, body: unknown): TradeDisposition {
  if (status >= 200 && status < 300) return classifyTickwireTrade(body);
  // Only an explicit terminal/provider not-sent statement proves a request
  // cannot have changed exposure. Never auto-resend based just on HTTP status.
  if (body && typeof body === "object" && !Array.isArray(body) &&
      (body as Record<string, unknown>).sent === false) return "REJECTED";
  return "UNKNOWN";
}
