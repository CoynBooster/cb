import { createFileRoute } from "@tanstack/react-router";
import {
  noteRejectedWebhook,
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
          // Only signed attempts are noted, so random visitors do not show up as failed deliveries.
          if (signature) noteRejectedWebhook(check.code);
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

        // A 2xx is returned only after the event is stored; otherwise Tickwire retries for 72 hours.
        try {
          const { handleTickwireWebhook } = await import("@/lib/site-api.server");
          const result = await handleTickwireWebhook(event);
          console.info("Tickwire webhook", event.eventType, event.eventId, result.duplicate ? "duplicate" : "processed");
          return Response.json(
            { ok: true, duplicate: result.duplicate },
            { status: 200, headers: { "cache-control": "no-store" } },
          );
        } catch {
          console.error("Tickwire webhook not stored", event.eventType, event.eventId);
          return Response.json(
            { ok: false, errorCode: "STORAGE_UNAVAILABLE" },
            { status: 503, headers: { "cache-control": "no-store" } },
          );
        }
      },
    },
  },
});
