import { createFileRoute, Link, Outlet } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { CBMark, CBPageFrame } from "@/components/cb";

export const Route = createFileRoute("/sign-in")({
  component: CBSignInLayout,
});

function CBSignInLayout() {
  return (
    <CBPageFrame tradingBackdrop>
      <header className="mx-auto flex max-w-7xl items-center justify-between px-4 py-5 sm:px-7">
        <Link to="/" className="inline-flex items-center gap-2.5">
          <CBMark compact />
          <span className="font-display text-sm font-extrabold tracking-[0.12em] text-white sm:text-base">COYN BOOSTER</span>
        </Link>
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 rounded-lg border border-sky-400/20 bg-white/[0.03] px-3.5 py-2 text-xs font-semibold text-slate-200 transition hover:border-sky-400/50 hover:text-sky-200"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back
        </Link>
      </header>
      <main className="mx-auto grid min-h-[calc(100vh-6rem)] max-w-7xl place-items-center px-4 pb-16 pt-4 sm:px-7">
        <div className="flex w-full max-w-md flex-col items-center gap-5">
          <div className="text-center">
            <p className="text-[11px] font-bold uppercase tracking-[.18em] text-sky-400">
              Member access
            </p>
            <h1 className="mt-2 font-display text-2xl font-semibold tracking-[-.04em] text-white sm:text-3xl">
              Sign in to Coyn Booster
            </h1>
          </div>
          <Outlet />
        </div>
      </main>
    </CBPageFrame>
  );
}
