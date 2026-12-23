import { createFileRoute } from "@tanstack/react-router";
import {
  sanitizeTickwireWebhookPayload,
  verifyTickwireWebhookSignature,
} from "@/lib/tickwire-webhook.server";

export const Route = createFileRoute("/api/tickwire-webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const rawBody = await request.text();
        if (new TextEncoder().encode(rawBody).length > 131_072) {
          return Response.json(
            { ok: false, errorCode: "PAYLOAD_TOO_LARGE" },
            { status: 413, headers: { "cache-control": "no-store" } },
          );
        }

        const signature =
          request.headers.get("x-tickwire-signatures") ||
          request.headers.get("x-tickwire-signature");
        const timestamp = request.headers.get("x-tickwire-timestamp");
        const check = verifyTickwireWebhookSignature(
          rawBody,
          signature,
          process.env.TICKWIRE_WEBHOOK_SECRET,
          timestamp,
        );

        if (!check.ok) {
          const status = check.code === "WEBHOOK_SECRET_MISSING" ? 503 : 401;
          return Response.json(
            { ok: false, errorCode: check.code },
            { status, headers: { "cache-control": "no-store" } },
          );
        }

        let parsed: unknown = null;
        try {
          parsed = JSON.parse(rawBody);
        } catch {
          return Response.json(
            { ok: false, errorCode: "INVALID_JSON" },
            { status: 400, headers: { "cache-control": "no-store" } },
          );
        }

        const event = sanitizeTickwireWebhookPayload(parsed);
        if (!event) {
          return Response.json(
            { ok: false, errorCode: "INVALID_EVENT_PAYLOAD" },
            { status: 400, headers: { "cache-control": "no-store" } },
          );
        }

        const expectedAccount = process.env.TICKWIRE_ACCOUNT_ID?.trim();
        if (expectedAccount && event.accountId && event.accountId !== expectedAccount) {
          return Response.json(
            { ok: false, errorCode: "ACCOUNT_MISMATCH" },
            { status: 403, headers: { "cache-control": "no-store" } },
          );
        }

        return Response.json(
          { ok: true, event },
          { status: 200, headers: { "cache-control": "no-store" } },
        );
      },
    },
  },
});
