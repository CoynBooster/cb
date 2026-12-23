import { createFileRoute } from "@tanstack/react-router";
import { siteApi } from "@/lib/site-api.server";

export const Route = createFileRoute("/api/tickwire-status")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        url.pathname = "/api/cb/owner/tickwire-status";
        const forwarded = new Request(url, { method: "GET", headers: request.headers });
        const response = await siteApi(forwarded);
        const body = (await response.json().catch(() => null)) as Record<string, unknown> | null;
        if (body && typeof body.state === "string") {
          return Response.json(body, {
            status: response.status,
            headers: { "cache-control": "no-store" },
          });
        }

        const status = response.status;
        const authFailure =
          status === 401
            ? {
                errorCode: "SIGN_IN_REQUIRED",
                message: "Your sign-in session is missing or expired. Sign in again, then retry.",
              }
            : status === 403
              ? {
                  errorCode: "OWNER_ACCESS_REQUIRED",
                  message: "This signed-in account is not authorized to check Tickwire.",
                }
              : {
                  errorCode: "OWNER_CHECK_UNAVAILABLE",
                  message:
                    typeof body?.error === "string" && body.error.trim()
                      ? body.error
                      : "The website could not verify administrator access. Try again later.",
                };
        return Response.json(
          {
            state: "blocked",
            checkedAt: new Date().toISOString(),
            ...authFailure,
            accountVerified: false,
            symbols: [],
          },
          { status, headers: { "cache-control": "no-store" } },
        );
      },
    },
  },
});
