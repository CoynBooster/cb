import { createFileRoute, Link } from "@tanstack/react-router";
import { LegalLayout } from "@/components/LegalLayout";
import { SUPPORT_EMAIL, TELEGRAM_HANDLE, TELEGRAM_URL } from "@/components/cb/SocialLinks";

export const Route = createFileRoute("/legal/terms")({
  head: () => ({ meta: [{ title: "Terms & Conditions — Coyn Booster" }] }),
  component: TermsPage,
});

function TermsPage() {
  return (
    <LegalLayout title="Terms & Conditions" updated="22 December 2026">
      <p>
        These Terms &amp; Conditions ("Terms") govern your access to and use of Coyn Booster (the
        "Service"), operated by Coyn Booster ("we," "us," or "our"). By creating an account or using
        the Service, you agree to these Terms and our{" "}
        <Link to="/legal/refund">Refund Policy</Link>,{" "}
        <Link to="/legal/privacy">Privacy Policy</Link>, and{" "}
        <Link to="/legal/disclaimer">Risk Disclaimer</Link>. If you do not agree, do not use the
        Service.
      </p>

      <h2>1. The Service</h2>
      <p>
        Coyn Booster provides a MetaTrader 5 (MT5) trading robot control dashboard, live market
        scanning tools, and rules-based strategy automation. Coyn Booster is a software provider —
        we are not a broker, financial advisor, fund manager, or financial institution. Your funds
        always remain in your own broker account under your sole control.
      </p>

      <h2>2. Accounts &amp; Eligibility</h2>
      <p>
        You must be at least 18 years old (or the age of majority in your jurisdiction) to register
        and use Coyn Booster. You are responsible for keeping your website login credentials secure
        and for all activity that occurs under your account. Never share your account credentials
        with others.
      </p>

      <h2>3. Broker Connection &amp; Demo Testing</h2>
      <p>
        When connecting an MT5 account, you are solely responsible for verifying your broker, exact
        server name, account type (demo or live), lot size, and risk limits before enabling any
        trading command. Real-money automated trading remains locked until demo testing and
        applicable validation steps are completed.
      </p>

      <h2>4. Subscriptions &amp; Billing</h2>
      <p>
        Paid plans are currently processed through our payment processor, Paystack. As Coyn Booster
        grows, we plan to add or upgrade to additional payment platforms and methods so members can
        pay using the options that work best for them. Subscriptions renew automatically at the end
        of each billing cycle unless cancelled beforehand. We do not store your payment card details
        — Paystack (and any future payment processor we add) handles all payment processing under
        its own security standards.
      </p>

      <h2>5. Refund Policy</h2>
      <p>
        Our full refund terms are set out in our <Link to="/legal/refund">Refund Policy</Link>. In
        summary:
      </p>
      <ul>
        <li>
          If you subscribed and <strong>never started the robot and never took any trade</strong>,
          you may request a refund within 7 days subject to a <strong>25% administrative and
          processing fee</strong> (75% refunded).
        </li>
        <li>
          Once you <strong>start the robot or it executes any trade</strong> (demo or live), your
          payment is <strong>strictly non-refundable</strong>.
        </li>
        <li>Trading outcomes and market losses are never grounds for a refund.</li>
      </ul>

      <h2>6. Acceptable Use</h2>
      <p>You agree not to:</p>
      <ul>
        <li>Reverse-engineer, copy, scrape, or redistribute Coyn Booster&apos;s software or strategies.</li>
        <li>Share, resell, rent, or sublicense your account access to third parties.</li>
        <li>Create multiple accounts to abuse trials, promotions, or refund rules.</li>
        <li>Use the Service in violation of any local financial or regulatory laws.</li>
      </ul>

      <h2>7. Intellectual Property</h2>
      <p>
        All Coyn Booster software, branding, mascot artwork, strategy rules, and dashboard interfaces
        belong to Coyn Booster. Your subscription grants a limited, personal, non-transferable
        license to use the Service while your account is in good standing.
      </p>

      <h2>8. No Financial Advice &amp; Risk Disclosure</h2>
      <p>
        Nothing on Coyn Booster is financial, investment, or trading advice. Leveraged trading
        carries a high risk of loss, and you may lose all capital deposited with your broker. Read
        our full <Link to="/legal/disclaimer">Risk Disclaimer</Link> before using the platform.
      </p>

      <h2>9. Suspension &amp; Termination</h2>
      <p>
        We may suspend or terminate access if we reasonably believe you violated these Terms, abused
        billing or refund rules, or compromised platform security. You may cancel your subscription
        at any time; cancellation takes effect at the end of your current billing period.
      </p>

      <h2>10. Limitation of Liability</h2>
      <p>
        The Service is provided &quot;as is&quot; and &quot;as available&quot; without warranties of
        profitability, uninterrupted uptime, or broker execution speed. To the fullest extent
        permitted by law, Coyn Booster is not liable for any trading losses, missed trades, broker
        disconnections, slippage, or indirect damages arising from use of the Service.
      </p>

      <h2>11. Changes to These Terms</h2>
      <p>
        We may update these Terms as the platform evolves. Continued use of Coyn Booster after
        updates take effect means you accept the revised Terms.
      </p>

      <h2>12. Contact &amp; Support</h2>
      <p>
        Questions about these Terms can be sent to{" "}
        <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a> or via Telegram at{" "}
        <a href={TELEGRAM_URL} target="_blank" rel="noopener noreferrer">
          {TELEGRAM_HANDLE}
        </a>
        .
      </p>
    </LegalLayout>
  );
}
