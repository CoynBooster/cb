import { createFileRoute, Link } from "@tanstack/react-router";
import { LegalLayout } from "@/components/LegalLayout";

export const Route = createFileRoute("/legal/disclaimer")({
  head: () => ({ meta: [{ title: "Risk Disclaimer — Coyn Booster" }] }),
  component: DisclaimerPage,
});

function DisclaimerPage() {
  return (
    <LegalLayout title="Risk Disclaimer" updated="22 December 2026">
      <h2>1. Not Financial Advice</h2>
      <p>
        Coyn Booster provides trading software, market-scanning tools, and rules-based MT5
        automation controls only. Nothing displayed on our website, dashboard, or social channels
        constitutes financial, investment, trading, or legal advice. We are not a licensed broker,
        investment advisor, or financial institution.
      </p>

      <h2>2. High Risk of Trading Leveraged Markets</h2>
      <p>
        Trading Forex, commodities, metals, indices, cryptocurrencies, and synthetic instruments on
        margin carries a high level of risk and is not suitable for every person. Leverage can work
        both for you and against you, and you can lose part or all of your deposited capital. Never
        trade with money you cannot afford to lose.
      </p>

      <h2>3. No Guaranteed Results</h2>
      <p>
        Past performance, demo results, backtests, or historical strategy reviews are never a
        guarantee of future returns. Market regimes, liquidity, spreads, slippage, and broker
        execution conditions change continuously.
      </p>

      <h2>4. Software &amp; Connectivity Limitations</h2>
      <p>
        Automated trading software depends on internet connectivity, broker server uptime, VPS
        stability, and accurate risk settings. Technical interruptions, broker re-quotes, price
        gaps, or news spikes can cause fills to differ from expected levels. Always test on a demo
        account first and monitor your risk limits actively.
      </p>

      <h2>5. Your Sole Responsibility</h2>
      <p>
        You acknowledge that every broker connection, lot size, risk cap, and Start/Stop decision is
        made independently at your own risk. Coyn Booster accepts no liability for trading losses,
        missed opportunities, or broker-side execution issues.
      </p>

      <p className="mt-6 text-xs">
        Read alongside our <Link to="/legal/terms">Terms &amp; Conditions</Link>,{" "}
        <Link to="/legal/refund">Refund Policy</Link>, and{" "}
        <Link to="/legal/privacy">Privacy Policy</Link>.
      </p>
    </LegalLayout>
  );
}
