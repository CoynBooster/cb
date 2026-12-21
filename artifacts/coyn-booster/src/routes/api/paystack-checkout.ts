import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/api/paystack-checkout")({
  server: { handlers: { POST: () => Response.json({ error: "Payments are coming soon. No charge was created." },
    { status: 503, headers: { "cache-control": "no-store" } }) } },
});
