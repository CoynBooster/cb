import { createFileRoute, Link } from "@tanstack/react-router";
import { LegalLayout } from "@/components/LegalLayout";
import { SUPPORT_EMAIL, TELEGRAM_HANDLE, TELEGRAM_URL } from "@/components/cb/SocialLinks";

export const Route = createFileRoute("/legal/refund")({
  head: () => ({ meta: [{ title: "Refund Policy — Coyn Booster" }] }),
  component: RefundPage,
});

function RefundPage() {
  return (
    <LegalLayout title="Refund Policy" updated="22 December 2026">
      <p>
        This Refund Policy explains when a subscription or platform payment to Coyn Booster is
        eligible for a refund. Because subscriptions grant immediate access to trading software,
        account provisioning, and server resources, please review these rules carefully before
        subscribing.
      </p>

      <h2>1. Unused Accounts (Robot Never Started) — 75% Partial Refund</h2>
      <p>
        You may qualify for a partial refund <strong>only if you have not used the trading robot</strong>.
        Specifically, all of the following conditions must be met:
      </p>
      <ul>
        <li>Your refund request is submitted within <strong>7 calendar days</strong> of payment.</li>
        <li>You have <strong>not started the trading robot</strong> on any account.</li>
        <li>
          The robot has <strong>not opened or executed any trade</strong> (demo or live) on your
          account.
        </li>
      </ul>
      <p>
        Approved refunds for unused accounts are subject to a{" "}
        <strong>25% processing and administrative fee</strong> to cover payment-gateway fees,
        account setup, and onboarding costs. The remaining <strong>75% of your payment</strong>{" "}
        will be refunded to your original payment method.
      </p>

      <h2>2. Used Accounts (Robot Started or Trade Executed) — Non-Refundable</h2>
      <p>
        Once you start the trading robot or the robot executes{" "}
        <strong>even a single trade</strong> (whether on a demo account or a live account), the
        service has been actively delivered and <strong>no refund will be issued</strong>.
      </p>

      <h2>3. Monthly Renewals &amp; Cancellation</h2>
      <p>
        Subscriptions provide access for the billing period purchased. You may cancel at any time to
        stop future renewals; cancellation stops the next billing cycle but does not refund an
        active billing period that has already been used.
      </p>

      <h2>4. No Refunds for Market or Trading Outcomes</h2>
      <p>
        Trading losses, drawdowns, missed trades, broker spreads, slippage, or market conditions are
        never grounds for a refund. Please review our{" "}
        <Link to="/legal/disclaimer">Risk Disclaimer</Link> before trading.
      </p>

      <h2>5. Failed or Duplicate Charges (100% Refund)</h2>
      <p>
        If our payment processor (Paystack) records a verified duplicate charge or a failed payment
        where funds were debited without activating your access, we will refund{" "}
        <strong>100% of the duplicate or failed charge</strong> once confirmed.
      </p>

      <h2>6. How to Request a Refund Review</h2>
      <p>
        To submit a refund request, contact us via email at{" "}
        <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a> or on Telegram at{" "}
        <a href={TELEGRAM_URL} target="_blank" rel="noopener noreferrer">
          {TELEGRAM_HANDLE}
        </a>{" "}
        with your account email, Paystack payment reference, plan name, and payment date. We verify
        robot usage logs and account ownership before processing any refund.
      </p>
      <p>
        Nothing in this policy limits any non-excludable consumer rights under applicable law.
      </p>
    </LegalLayout>
  );
}
