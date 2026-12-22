import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { CBMark, CBPageFrame } from "./cb/shared";
import { CBSocialLinks, CBSupportButtons } from "./cb/SocialLinks";

export function LegalLayout({
  title,
  updated,
  children,
}: {
  title: string;
  updated: string;
  children: ReactNode;
}) {
  return (
    <CBPageFrame className="bg-[#050507]">
      <header className="mx-auto flex max-w-4xl items-center justify-between px-4 py-5 sm:px-7">
        <Link to="/" className="inline-flex items-center gap-3">
          <CBMark compact />
          <span className="font-display text-sm font-bold tracking-[0.12em] text-white">
            COYN BOOSTER
          </span>
        </Link>
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-3.5 py-2 text-xs font-semibold text-zinc-300 transition hover:border-red-500/50 hover:text-red-300"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Home
        </Link>
      </header>
      <main className="mx-auto max-w-3xl px-4 pb-16 pt-6 sm:px-7">
        <div className="rounded-3xl border border-white/10 bg-[#0d0d11] p-6 sm:p-10">
          <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-red-400">
            Coyn Booster Policies
          </p>
          <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-white sm:text-4xl">
            {title}
          </h1>
          <p className="mt-2 text-xs text-zinc-500">Last updated: {updated}</p>
          <div className="mt-8 space-y-4 text-sm leading-relaxed text-zinc-300 [&_h2]:mt-8 [&_h2]:text-base [&_h2]:font-semibold [&_h2]:text-white [&_ul]:list-disc [&_ul]:space-y-1.5 [&_ul]:pl-5 [&_a]:text-red-400 [&_a]:underline [&_strong]:text-white">
            {children}
          </div>
          <div className="mt-10 border-t border-white/10 pt-6">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-zinc-400">
              Need help?
            </p>
            <CBSupportButtons className="mt-3" />
          </div>
        </div>
        <footer className="mt-8 space-y-4 border-t border-white/10 pt-6 text-xs text-zinc-500">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <nav className="flex flex-wrap gap-x-4 gap-y-2">
              <Link to="/about" className="hover:text-white">About Us</Link>
              <Link to="/legal/terms" className="hover:text-white">Terms &amp; Conditions</Link>
              <Link to="/legal/refund" className="hover:text-white">Refund Policy</Link>
              <Link to="/legal/privacy" className="hover:text-white">Privacy Policy</Link>
              <Link to="/legal/disclaimer" className="hover:text-white">Risk Disclaimer</Link>
            </nav>
            <CBSocialLinks />
          </div>
          <p className="text-[11px] text-zinc-500">
            Copyright © 2026 Coyn Booster (Pty) Ltd. All rights reserved.
          </p>
        </footer>
      </main>
    </CBPageFrame>
  );
}
