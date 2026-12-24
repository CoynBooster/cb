import { createHmac, timingSafeEqual } from "node:crypto";

export interface TickwireWebhookVerification {
  ok: boolean;
  code:
    | "VERIFIED"
    | "WEBHOOK_SECRET_MISSING"
    | "SIGNATURE_MISSING"
    | "TIMESTAMP_INVALID"
    | "TIMESTAMP_EXPIRED"
    | "SIGNATURE_INVALID";
}

export interface SanitizedTickwireWebhookEvent {
  eventId: string;
  eventType: string;
  accountId: string | null;
  status: string | null;
  receivedAt: string;
}

/**
 * Verifies an incoming Tickwire webhook body using HMAC-SHA256 and constant-time comparison.
 * Fail-closed: rejects when secret or signature is missing or malformed.
 */
export function verifyTickwireWebhookSignature(
  rawBody: string,
  signatureHeader: string | null | undefined,
  secret: string | null | undefined,
  timestampHeader: string | null | undefined,
  nowMs = Date.now(),
): TickwireWebhookVerification {
  if (!secret || secret.length < 16) return { ok: false, code: "WEBHOOK_SECRET_MISSING" };
  // Tickwire signs timestamp + "." + the exact raw bytes, NOT the body alone.
  if (!timestampHeader || !/^[0-9]{10,11}$/.test(timestampHeader) || !Number.isFinite(nowMs))
    return { ok: false, code: "TIMESTAMP_INVALID" };
  if (Math.abs(nowMs / 1000 - Number(timestampHeader)) > 300)
    return { ok: false, code: "TIMESTAMP_EXPIRED" };

  const rawSig = signatureHeader?.trim();
  if (!rawSig) return { ok: false, code: "SIGNATURE_MISSING" };

  if (rawSig.length > 1024) return { ok: false, code: "SIGNATURE_INVALID" };
  const expectedBuf = createHmac("sha256", secret)
    .update(`${timestampHeader}.`, "utf8")
    .update(rawBody, "utf8")
    .digest();
  // X-Tickwire-Signatures carries both active signatures during rotation.
  const match = rawSig.split(",").some((value) => {
    const hex = value.trim().replace(/^sha256=/, "");
    return /^[a-fA-F0-9]{64}$/.test(hex) &&
      timingSafeEqual(Buffer.from(hex, "hex"), expectedBuf);
  });
  return match
    ? { ok: true, code: "VERIFIED" }
    : { ok: false, code: "SIGNATURE_INVALID" };
}

export function sanitizeTickwireWebhookPayload(
  payload: unknown,
): SanitizedTickwireWebhookEvent | null {
  const obj =
    payload && typeof payload === "object" && !Array.isArray(payload)
      ? (payload as Record<string, unknown>)
      : {};
  if (typeof obj.id !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(obj.id) ||
      typeof obj.type !== "string" || !/^[a-z][a-z0-9_.]{0,63}$/.test(obj.type)) return null;
  const eventType = obj.type;
  const data = obj.data && typeof obj.data === "object" && !Array.isArray(obj.data)
    ? obj.data as Record<string, unknown> : {};
  const accountId =
    typeof data.accountId === "string"
      ? data.accountId.slice(0, 128)
      : typeof data.account_id === "string"
        ? data.account_id.slice(0, 128)
        : null;
  const status =
    typeof data.status === "string"
      ? data.status.slice(0, 64)
      : typeof data.state === "string"
        ? data.state.slice(0, 64)
        : null;

  return {
    eventId: obj.id,
    eventType,
    accountId,
    status,
    receivedAt: new Date().toISOString(),
  };
}

let lastRejected: { code: string; at: string } | null = null;
export function noteRejectedWebhook(code: string): void {
  lastRejected = { code, at: new Date().toISOString() };
}
export function lastRejectedWebhook() {
  return lastRejected;
}
