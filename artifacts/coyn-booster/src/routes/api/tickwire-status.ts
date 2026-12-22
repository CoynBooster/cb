import { createFileRoute } from "@tanstack/react-router";
import { authenticate, requireAdmin } from "@/lib/server-auth.server";
import { checkTickwireReadOnly } from "@/lib/tickwire-readonly.server";

export const Route = createFileRoute("/api/tickwire-status")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        try {
          const auth = await authenticate(request);
          await requireAdmin(auth);
        } catch (error) {
          if (error instanceof Response) return error;
          return new Response("Administrator access required.", { status: 403 });
        }

        const status = await checkTickwireReadOnly(process.env);
        return Response.json(status, {
          status: status.state === "blocked" ? 502 : 200,
          headers: { "cache-control": "no-store" },
        });
      },
    },
  },
});
