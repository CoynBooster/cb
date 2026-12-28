import { createFileRoute, redirect } from "@tanstack/react-router";

/**
 * Canonical admin route is /cb-control-10111-no-access (ControlConsole).
 * The legacy duplicate AdminPage is retired so owners never bounce between two
 * different admin screens with broken strategy/library tools.
 */
export const Route = createFileRoute("/_authenticated/cb-control-no-acces")({
  head: () => ({ meta: [{ title: "CB Control — Coyn Booster" }, { name: "robots", content: "noindex, nofollow" }] }),
  beforeLoad: () => {
    throw redirect({ to: "/cb-control-10111-no-access", replace: true });
  },
});
