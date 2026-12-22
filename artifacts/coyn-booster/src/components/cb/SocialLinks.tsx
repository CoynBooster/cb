import { Mail } from "lucide-react";

export const SUPPORT_EMAIL = "coynbooster@gmail.com";
export const TELEGRAM_HANDLE = "@coynbooster";
export const TELEGRAM_URL = "https://t.me/coynbooster";

export function TelegramIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M21.94 4.66c.29-1.22-.44-1.7-1.24-1.4L2.97 10.1c-1.21.48-1.2 1.16-.22 1.46l4.55 1.42 10.54-6.65c.5-.3.96-.14.58.2l-8.54 7.71-.33 4.86c.48 0 .69-.22.96-.48l2.31-2.24 4.8 3.55c.88.49 1.52.24 1.74-.82l3.58-14.45Z" />
    </svg>
  );
}

const SOCIALS = [
  {
    name: "Instagram",
    href: "https://instagram.com/coynbooster",
    style: {
      background: "radial-gradient(circle at 30% 107%, #fdf497 0%, #fdf497 5%, #fd5949 45%, #d6249f 60%, #285AEB 90%)",
    },
    className: "text-white shadow-[0_4px_14px_-4px_rgba(214,36,159,0.75)] hover:brightness-110",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="h-4 w-4">
        <rect x="2.5" y="2.5" width="19" height="19" rx="5.5" />
        <circle cx="12" cy="12" r="4.2" />
        <circle cx="17.4" cy="6.6" r="1.1" fill="currentColor" stroke="none" />
      </svg>
    ),
  },
  {
    name: "Facebook",
    href: "https://facebook.com/coynbooster",
    style: { backgroundColor: "#1877F2" },
    className: "text-white shadow-[0_4px_14px_-4px_rgba(24,119,242,0.75)] hover:brightness-110",
    icon: (
      <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="h-4 w-4">
        <path d="M13.5 21.5v-8h2.7l.4-3.1h-3.1V8.4c0-.9.25-1.5 1.54-1.5h1.66V4.1c-.29-.04-1.27-.12-2.42-.12-2.4 0-4.03 1.46-4.03 4.14v2.28H7.5v3.1h2.75v8h3.25Z" />
      </svg>
    ),
  },
  {
    name: "TikTok",
    href: "https://tiktok.com/@coynbooster",
    style: { backgroundColor: "#010101" },
    className: "border border-white/25 text-white shadow-[0_4px_14px_-4px_rgba(37,244,238,0.45)] hover:border-cyan-400/70",
    icon: (
      <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4">
        <path
          fill="#25F4EE"
          d="M18.9 6.2a4.83 4.83 0 0 1-3.77-4.25V1.5h-3.18v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64c.29 0 .58.04.86.12V9.14a6.1 6.1 0 0 0-.86-.06A6.08 6.08 0 0 0 2.98 15.16a6.08 6.08 0 0 0 12.16 0V8.23a8.02 8.02 0 0 0 4.7 1.52V6.62c-.32 0-.64-.15-.94-.42Z"
        />
        <path
          fill="#FE2C55"
          d="M20.25 7.15a4.83 4.83 0 0 1-3.77-4.25V2.45h-3.18v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64c.29 0 .58.04.86.12v-3.25a6.1 6.1 0 0 0-.86-.06 6.08 6.08 0 0 0-6.08 6.08 6.08 6.08 0 0 0 12.16 0V9.18a8.02 8.02 0 0 0 4.7 1.52V7.57c-.32 0-.64-.15-.94-.42Z"
        />
        <path
          fill="#FFFFFF"
          d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.18v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64c.29 0 .58.04.86.12V9.64a6.1 6.1 0 0 0-.86-.06A6.08 6.08 0 0 0 3.67 15.66a6.08 6.08 0 0 0 12.16 0V8.73a8.02 8.02 0 0 0 4.7 1.52V7.12c-.32 0-.64-.15-.94-.43Z"
        />
      </svg>
    ),
  },
  {
    name: "YouTube",
    href: "https://youtube.com/@coynbooster",
    style: { backgroundColor: "#FF0000" },
    className: "text-white shadow-[0_4px_14px_-4px_rgba(255,0,0,0.75)] hover:brightness-110",
    icon: (
      <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="h-4 w-4">
        <path d="M21.8 8.0a2.75 2.75 0 0 0-1.94-1.95C18.14 5.6 12 5.6 12 5.6s-6.14 0-7.86.45A2.75 2.75 0 0 0 2.2 8.0 28.9 28.9 0 0 0 1.75 12a28.9 28.9 0 0 0 .45 4.0 2.75 2.75 0 0 0 1.94 1.95c1.72.45 7.86.45 7.86.45s6.14 0 7.86-.45a2.75 2.75 0 0 0 1.94-1.95c.3-1.32.45-2.66.45-4.0a28.9 28.9 0 0 0-.45-4.0ZM10 14.85V9.15L15 12l-5 2.85Z" />
      </svg>
    ),
  },
  {
    name: "Telegram",
    href: TELEGRAM_URL,
    style: { backgroundColor: "#26A5E4" },
    className: "text-white shadow-[0_4px_14px_-4px_rgba(38,165,228,0.75)] hover:brightness-110",
    icon: <TelegramIcon className="h-4 w-4" />,
  },
];

export function CBSocialLinks({ className = "" }: { className?: string }) {
  return (
    <div className={`flex flex-wrap items-center gap-2.5 ${className}`} aria-label="Coyn Booster social channels">
      {SOCIALS.map((item) => (
        <a
          key={item.name}
          href={item.href}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Coyn Booster on ${item.name} (@coynbooster)`}
          title={`${item.name} · @coynbooster`}
          style={item.style}
          className={`inline-flex h-9 w-9 items-center justify-center rounded-xl transition-transform hover:-translate-y-0.5 active:scale-95 ${item.className}`}
        >
          {item.icon}
        </a>
      ))}
    </div>
  );
}

export function CBSupportButtons({ className = "" }: { className?: string }) {
  return (
    <div className={`flex flex-wrap items-center gap-2.5 ${className}`}>
      <a
        href={`mailto:${SUPPORT_EMAIL}?subject=Coyn%20Booster%20Support`}
        className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/[0.05] px-4 py-2.5 text-xs font-semibold text-zinc-100 transition hover:border-red-500/50 hover:bg-white/[0.09]"
      >
        <Mail className="h-4 w-4 text-red-400" />
        {SUPPORT_EMAIL}
      </a>
      <a
        href={TELEGRAM_URL}
        target="_blank"
        rel="noopener noreferrer"
        style={{ backgroundColor: "#26A5E4" }}
        className="inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold text-white shadow-[0_6px_18px_-6px_rgba(38,165,228,0.85)] transition hover:brightness-110"
      >
        <TelegramIcon className="h-4 w-4 text-white" />
        Telegram Support ({TELEGRAM_HANDLE})
      </a>
    </div>
  );
}

export function CBSupportQuickActions() {
  const emailTopics = [
    {
      label: "Request a Refund",
      desc: "Unused accounts (75% refund within 7 days) or duplicate Paystack charges",
      subject: "Refund Request - Coyn Booster",
      body: "Account Email:%0D%0APayment Reference:%0D%0APayment Date:%0D%0AReason:%0D%0A",
    },
    {
      label: "Cancel Subscription",
      desc: "Stop future billing renewals for your Coyn Booster plan",
      subject: "Subscription Cancellation - Coyn Booster",
      body: "Account Email:%0D%0APlan Name:%0D%0AReason (optional):%0D%0A",
    },
    {
      label: "General Email Support",
      desc: "Account, billing, or MT5 connection questions by email",
      subject: "Support Question - Coyn Booster",
      body: "Account Email:%0D%0AHow can we help:%0D%0A",
    },
  ];
  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-[#26A5E4]/40 bg-[#26A5E4]/10 p-4">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <p className="text-sm font-bold text-white">Fast Questions? Chat on Telegram</p>
            <p className="mt-0.5 text-xs text-zinc-300">
              Message us directly at {TELEGRAM_HANDLE} for quick setup help and live questions.
            </p>
          </div>
          <a
            href={TELEGRAM_URL}
            target="_blank"
            rel="noopener noreferrer"
            style={{ backgroundColor: "#26A5E4" }}
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold text-white shadow-[0_6px_18px_-6px_rgba(38,165,228,0.85)] transition hover:brightness-110"
          >
            <TelegramIcon className="h-4 w-4 text-white" />
            Open Telegram ({TELEGRAM_HANDLE})
          </a>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        {emailTopics.map((topic) => (
          <a
            key={topic.label}
            href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(topic.subject)}&body=${topic.body}`}
            className="group flex flex-col justify-between rounded-2xl border border-white/10 bg-black/50 p-4 transition hover:border-red-500/50 hover:bg-red-950/20"
          >
            <div>
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-red-500/15 text-red-400">
                <Mail className="h-4 w-4" />
              </span>
              <p className="mt-3 text-sm font-semibold text-white group-hover:text-red-300">
                {topic.label}
              </p>
              <p className="mt-1 text-[11px] leading-4 text-zinc-400">{topic.desc}</p>
            </div>
            <span className="mt-3 text-[11px] font-semibold text-red-400">
              Email {SUPPORT_EMAIL} →
            </span>
          </a>
        ))}
      </div>
    </div>
  );
}
