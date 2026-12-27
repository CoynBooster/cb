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

  return (
    <CBPublicEntry
      onSignIn={() => void navigate({ to: "/sign-in" })}
      onCreateAccount={() => void navigate({ to: "/sign-up" })}
      authCard={<SiteAuthForm mode="sign-up" embedded />}
    />
  );
}
