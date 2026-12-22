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
    accent: "hover:border-pink-500/50 hover:text-pink-400",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="h-4 w-4">
        <rect x="2.5" y="2.5" width="19" height="19" rx="5" />
        <circle cx="12" cy="12" r="4.2" />
        <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
      </svg>
    ),
  },
  {
    name: "Facebook",
    href: "https://facebook.com/coynbooster",
    accent: "hover:border-blue-500/50 hover:text-blue-400",
    icon: (
      <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="h-4 w-4">
        <path d="M13.5 21.5v-8h2.7l.4-3.1h-3.1V8.4c0-.9.25-1.5 1.54-1.5h1.66V4.1c-.29-.04-1.27-.12-2.42-.12-2.4 0-4.03 1.46-4.03 4.14v2.28H7.5v3.1h2.75v8h3.25Z" />
      </svg>
    ),
  },
  {
    name: "TikTok",
    href: "https://tiktok.com/@coynbooster",
    accent: "hover:border-cyan-400/50 hover:text-cyan-300",
    icon: (
      <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="h-4 w-4">
        <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.18v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64c.29 0 .58.04.86.12V9.64a6.1 6.1 0 0 0-.86-.06A6.08 6.08 0 0 0 3.67 15.66a6.08 6.08 0 0 0 12.16 0V8.73a8.02 8.02 0 0 0 4.7 1.52V7.12c-.32 0-.64-.15-.94-.43Z" />
      </svg>
    ),
  },
  {
    name: "YouTube",
    href: "https://youtube.com/@coynbooster",
    accent: "hover:border-red-500/60 hover:text-red-400",
    icon: (
      <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="h-4 w-4">
        <path d="M23.1 7.2a2.96 2.96 0 0 0-2.08-2.1C19.18 4.6 12 4.6 12 4.6s-7.18 0-9.02.5A2.96 2.96 0 0 0 .9 7.2 31.1 31.1 0 0 0 .4 12a31.1 31.1 0 0 0 .5 4.8 2.96 2.96 0 0 0 2.08 2.1c1.84.5 9.02.5 9.02.5s7.18 0 9.02-.5a2.96 2.96 0 0 0 2.08-2.1 31.1 31.1 0 0 0 .5-4.8 31.1 31.1 0 0 0-.5-4.8ZM9.75 15.15V8.85L15.4 12l-5.65 3.15Z" />
      </svg>
    ),
  },
  {
    name: "Telegram",
    href: TELEGRAM_URL,
    accent: "hover:border-sky-400/60 hover:text-sky-400",
    icon: <TelegramIcon className="h-4 w-4" />,
  },
];

export function CBSocialLinks({ className = "" }: { className?: string }) {
  return (
    <div className={`flex flex-wrap items-center gap-2 ${className}`} aria-label="Coyn Booster social channels">
      {SOCIALS.map((item) => (
        <a
          key={item.name}
          href={item.href}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Coyn Booster on ${item.name} (@coynbooster)`}
          title={`${item.name} · @coynbooster`}
          className={`inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-white/[0.03] text-zinc-400 transition ${item.accent}`}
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
        href={`mailto:${SUPPORT_EMAIL}`}
        className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/[0.04] px-4 py-2.5 text-xs font-semibold text-zinc-200 transition hover:border-red-500/50 hover:text-white"
      >
        <Mail className="h-4 w-4 text-red-400" />
        {SUPPORT_EMAIL}
      </a>
      <a
        href={TELEGRAM_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-2 rounded-xl border border-sky-500/30 bg-sky-500/10 px-4 py-2.5 text-xs font-semibold text-sky-200 transition hover:border-sky-400/60 hover:bg-sky-500/20 hover:text-white"
      >
        <TelegramIcon className="h-4 w-4 text-sky-400" />
        Telegram Support ({TELEGRAM_HANDLE})
      </a>
    </div>
  );
}
