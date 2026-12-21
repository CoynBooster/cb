import { createFileRoute } from "@tanstack/react-router";
import { SiteAuthForm } from "@/components/cb/SiteAuthForm";
export const Route = createFileRoute("/sign-in/$")({ component: () => <SiteAuthForm mode="sign-in" /> });
