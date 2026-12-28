import { useSiteAuth, siteLandingPath } from "@/components/cb/SiteAuth";
import { SiteAuthForm } from "@/components/cb/SiteAuthForm";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { CBPublicEntry } from "@/components/cb";

export const Route = createFileRoute("/")({
  component: CBPublicRoute,
});

function CBPublicRoute() {
  const { user, loading } = useSiteAuth();
  const isLoaded = !loading;
  const isSignedIn = Boolean(user);
  const navigate = useNavigate();

  useEffect(() => {
    if (isLoaded && isSignedIn) void siteLandingPath().then((to) => navigate({ to, replace: true }));
  }, [isLoaded, isSignedIn, navigate]);

  if (loading || user) {
    return (
      <main className="grid min-h-screen place-items-center bg-[#040a14] px-4">
        <div className="flex flex-col items-center gap-4">
          <img src="/coyn-booster-logo-blue.svg" alt="Coyn Booster" className="h-16 w-16 rounded-2xl" />
          <p className="text-sm font-medium text-sky-200">Opening your workspace…</p>
        </div>
      </main>
    );
  }

  return (
    <CBPublicEntry
      onSignIn={() => void navigate({ to: "/sign-in" })}
      onCreateAccount={() => void navigate({ to: "/sign-up" })}
      authCard={<SiteAuthForm mode="sign-up" embedded />}
    />
  );
}
