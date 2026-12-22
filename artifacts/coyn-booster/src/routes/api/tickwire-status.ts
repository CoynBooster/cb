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
        } catch (failure) {
          const status = failure instanceof Response ? failure.status : 500;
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
                    message: "The website could not verify administrator access. Try again later.",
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
