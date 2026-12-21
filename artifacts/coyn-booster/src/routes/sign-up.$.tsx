import { createFileRoute } from "@tanstack/react-router";
import { SiteAuthForm } from "@/components/cb/SiteAuthForm";
export const Route = createFileRoute("/sign-up/$")({ component: () => <SiteAuthForm mode="sign-up" /> });
