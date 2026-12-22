import { createFileRoute } from "@tanstack/react-router";
import { LegalLayout } from "@/components/LegalLayout";
import { SUPPORT_EMAIL, TELEGRAM_HANDLE, TELEGRAM_URL } from "@/components/cb/SocialLinks";

export const Route = createFileRoute("/legal/privacy")({
  head: () => ({ meta: [{ title: "Privacy Policy — Coyn Booster" }] }),
  component: PrivacyPage,
});

function PrivacyPage() {
  return (
    <LegalLayout title="Privacy Policy" updated="22 December 2026">
      <p>
        This Privacy Policy explains what information Coyn Booster (&quot;we,&quot; &quot;us&quot;)
        collects, how we use it, and how we protect it. By creating an account or using Coyn
        Booster, you agree to this Policy.
      </p>

      <h2>1. Information We Collect</h2>
      <ul>
        <li>
          <strong>Account information:</strong> your display name, email address, and (if you use
          Google Sign-In) basic profile details provided by Google.
        </li>
        <li>
          <strong>MT5 connection &amp; telemetry data:</strong> broker name, server name, account
          number, connection status, robot start/stop logs, and risk settings needed to display your
          dashboard and enforce safety limits.
        </li>
        <li>
          <strong>Usage &amp; verification logs:</strong> timestamps of robot activation, trade
          activity flags, and subscription status used to operate the Service and verify refund
          eligibility.
        </li>
        <li>
          <strong>Payment information:</strong> processed directly by Paystack. We store only your
          payment status, plan, amount, and transaction reference — never your card numbers.
        </li>
      </ul>

      <h2>2. How We Use Information</h2>
      <ul>
        <li>To authenticate your account and deliver your MT5 dashboard and robot controls.</li>
        <li>To enforce subscription access, risk caps, and fair-use / refund policies.</li>
        <li>To process billing through Paystack and provide customer support.</li>
        <li>To maintain platform security and prevent fraud or abuse.</li>
      </ul>

      <h2>3. Third-Party Service Providers</h2>
      <ul>
        <li>
          <strong>Supabase</strong> — account authentication and encrypted database storage.
        </li>
        <li>
          <strong>Paystack</strong> — secure payment processing.
        </li>
        <li>
          <strong>Google</strong> — optional Google Sign-In when you choose to sign in with Google.
        </li>
      </ul>

      <h2>4. Data Retention &amp; Deletion</h2>
      <p>
        We retain your account information while your account remains active and as needed to comply
        with legal, billing, and anti-fraud obligations. You may request account and data deletion
        at any time by contacting{" "}
        <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a> or Telegram{" "}
        <a href={TELEGRAM_URL} target="_blank" rel="noopener noreferrer">
          {TELEGRAM_HANDLE}
        </a>
        .
      </p>

      <h2>5. Security</h2>
      <p>
        We use encrypted HTTPS connections, server-side authorization checks, and database row-level
        security to protect your data. No online service can guarantee absolute security, so always
        use a strong unique password for Coyn Booster and never reuse your broker password.
      </p>

      <h2>6. Age Restriction</h2>
      <p>
        Coyn Booster is intended strictly for users aged 18 and older. We do not knowingly collect
        personal information from anyone under 18.
      </p>

      <h2>7. Policy Updates</h2>
      <p>
        We may update this Privacy Policy from time to time. Material updates will be reflected by
        updating the date at the top of this page.
      </p>
    </LegalLayout>
  );
}
