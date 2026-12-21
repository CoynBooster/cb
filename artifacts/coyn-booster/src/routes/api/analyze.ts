import { createFileRoute } from "@tanstack/react-router";
import { authenticate } from "@/lib/server-auth.server";
import { toErrorResponse } from "@/lib/api-error.server";

/** Legacy scanner is not migrated: no PIN guest bypass or unmetered paid requests.
 * Restore only with transactional durable reservations/refunds, not deletable history.
 * The reusable scan engine remains for separately verified owner operations.
 */
async function unavailable(request: Request) {
  try { await authenticate(request); }
  catch (error) { return toErrorResponse(error, "analyze"); }
  return Response.json({ error: "Legacy chart scanning is unavailable until durable usage accounting is migrated." },
    { status: 503, headers: { "cache-control": "no-store" } });
}
export const Route = createFileRoute("/api/analyze")({
  server: { handlers: { GET: ({ request }) => unavailable(request), POST: ({ request }) => unavailable(request) } },
});
