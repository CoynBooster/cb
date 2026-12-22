import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, Bot, ShieldCheck, SlidersHorizontal } from "lucide-react";
import { CBMark, CBPageFrame } from "@/components/cb/shared";
import { AnimatedMascot } from "@/components/cb/AnimatedMascot";
import { CBSocialLinks, CBSupportButtons } from "@/components/cb/SocialLinks";
import { useSiteAuth } from "@/components/cb/SiteAuth";

export const Route = createFileRoute("/about")({
  head: () => ({ meta: [{ title: "About Us — Coyn Booster" }] }),
  component: AboutPage,
});

function AboutPage() {
  const { user } = useSiteAuth();
  return (
    <CBPageFrame className="bg-[#050507]">
      <header className="mx-auto flex max-w-5xl items-center justify-between px-4 py-5 sm:px-7">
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
      <main className="mx-auto max-w-4xl px-4 pb-16 pt-6 sm:px-7">
        <section className="rounded-3xl border border-red-500/25 bg-gradient-to-b from-[#161013] via-[#0e0d11] to-[#0a0a0d] p-7 sm:p-10">
          <div className="flex flex-col items-start gap-6 sm:flex-row sm:items-center">
            <AnimatedMascot variant="workspace" className="shrink-0" />
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-red-400">
                About Coyn Booster
              </p>
              <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-white sm:text-4xl">
                Built for disciplined, direct MT5 trading control.
              </h1>
            </div>
          </div>

          <div className="mt-7 space-y-4 text-sm leading-7 text-zinc-300">
            <p>
              Coyn Booster is an automated MT5 trading robot and market-monitoring platform designed
              to help traders connect their own MetaTrader 5 broker accounts, scan active market
              setups across multiple instruments, and control risk limits from one mobile-first
              dashboard.
            </p>
            <p>
              Your trading capital always stays with your own broker — Coyn Booster never holds
              client deposits, never acts as a broker, and never asks you to transfer funds to us.
              We focus on structured, rules-based multi-timeframe market analysis across Forex,
              metals, indices, crypto, and broker-supported synthetic instruments.
            </p>
            <p>
              Every new setup is built with demo testing first, clear stop-loss and exposure caps,
              and transparent risk disclosure. Trading leveraged markets carries substantial risk
              and no trading profit is ever guaranteed.
            </p>
          </div>

          <div className="mt-8 grid gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
              <Bot className="h-5 w-5 text-red-400" />
              <h2 className="mt-3 text-sm font-semibold text-white">Direct MT5 Control</h2>
              <p className="mt-1 text-xs leading-5 text-zinc-400">
                Start, stop, and adjust lot sizes and trade limits from one clean screen.
              </p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
              <SlidersHorizontal className="h-5 w-5 text-red-400" />
              <h2 className="mt-3 text-sm font-semibold text-white">Multi-Market Ready</h2>
              <p className="mt-1 text-xs leading-5 text-zinc-400">
                Built to work with your MT5 broker and any supported symbol you choose to trade.
              </p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
              <ShieldCheck className="h-5 w-5 text-red-400" />
              <h2 className="mt-3 text-sm font-semibold text-white">Risk-First Design</h2>
              <p className="mt-1 text-xs leading-5 text-zinc-400">
                Demo validation, daily loss caps, and transparent policies before live use.
              </p>
            </div>
          </div>

          <div className="mt-9 border-t border-white/10 pt-6">
            <h2 className="text-sm font-semibold text-white">Contact &amp; Support</h2>
            <p className="mt-1 text-xs text-zinc-400">
              Reach our team directly by email or Telegram for account, billing, or setup help.
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
              <CBSupportButtons />
              {!user && (
                <Link
                  to="/sign-up"
                  className="rounded-xl bg-red-600 px-5 py-2.5 text-xs font-bold text-white transition hover:bg-red-500"
                >
                  Create account
                </Link>
              )}
            </div>
          </div>
        </section>

        <footer className="mt-8 space-y-4 border-t border-white/10 pt-5 text-xs text-zinc-500">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <nav className="flex flex-wrap gap-x-4 gap-y-2">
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
