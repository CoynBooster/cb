import { ControlConsole } from "@/components/cb/ControlConsole";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useSiteAuth, memberFetch } from "@/components/cb/SiteAuth";
import { CBMark, CBPageFrame, CBPanel } from "@/components/cb/shared";

export const Route = createFileRoute("/cb-control-10111-no-access")({ head: () => ({ meta: [{ name: "robots", content: "noindex,nofollow" }] }), component: OwnerPortal });
function OwnerPortal() {
  const { user, loading } = useSiteAuth();
  const [access, setAccess] = useState<"checking" | "owner" | "denied" | "error">("checking");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    if (loading || !user) return;
    setAccess("checking");
    memberFetch("/api/cb/account/access").then(async (response) => {
      if (!response.ok) throw new Error();
      const result = await response.json();
      if (active) setAccess(["owner", "admin"].includes(result.role) ? "owner" : "denied");
    }).catch(() => { if (active) setAccess("error"); });
    return () => { active = false; };
  }, [user?.id, loading, attempt]);
  if (access === "owner") return <ControlConsole />;
  return <CBPageFrame><main className="mx-auto max-w-xl px-5 py-12"><CBMark /><CBPanel className="mt-8 p-6 sm:p-8">
    <h1 className="text-2xl font-semibold">Private owner portal</h1>
    <p className="mt-4 text-sm leading-7 text-zinc-300">{loading ? "Checking your session…" : !user ? "Sign in to check owner access. Opening this page does not ban your IP or disable your account." : access === "checking" ? "Verifying owner access…" : access === "denied" ? "This session does not have verified owner access. Your normal account and homepage remain available. The owner mailbox must be verified through the configured Google provider; typing an owner email is not enough." : "Owner verification is temporarily unavailable. Your account has not been banned by this page."}</p>
    <nav className="mt-6 flex flex-wrap gap-3">
      <Link to="/" className="rounded-lg border border-white/20 px-4 py-3 text-sm">Go home</Link>
      <Link to={user ? "/home" : "/sign-in"} className="rounded-lg bg-emerald-500 px-4 py-3 text-sm font-semibold text-black">{user ? "Open workspace" : "Sign in"}</Link>
      {access === "error" && <button onClick={() => setAttempt((n) => n + 1)} className="rounded-lg border border-white/20 px-4 py-3 text-sm">Retry verification</button>}
    </nav>
  </CBPanel></main></CBPageFrame>;
}
