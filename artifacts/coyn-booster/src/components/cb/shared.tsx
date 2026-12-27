import type { ReactNode } from "react";
import {
  Activity,
  AlertCircle,
  ArrowRight,
  Check,
  CircleHelp,
  ShieldCheck,
  Wifi,
  WifiOff,
} from "lucide-react";
import type { CBAccountStatus, CBEAStatus } from "./types";

const statusCopy: Record<CBAccountStatus, { label: string; icon: typeof Wifi; tone: string }> = {
  connected: { label: "Connected", icon: Wifi, tone: "text-sky-300 bg-sky-500/15 border-sky-400/40" },
  disconnected: { label: "Not connected", icon: WifiOff, tone: "text-slate-300 bg-white/[0.05] border-white/15" },
  error: { label: "Connection issue", icon: AlertCircle, tone: "text-red-400 bg-red-500/10 border-red-500/30" },
};

const eaCopy: Record<CBEAStatus, { label: string; tone: string; note: string }> = {
  running: { label: "Running", tone: "text-sky-300 bg-sky-500/15 border-sky-400/40", note: "Your EA reports that it is running." },
  stopped: { label: "Stopped", tone: "text-slate-300 bg-white/[0.06] border-white/15", note: "The EA is not currently running." },
  "setup-required": { label: "Setup required", tone: "text-slate-200 bg-white/[0.06] border-white/15", note: "Connect your MT5 demo account in Settings to continue." },
};

export function CBMark({ compact = false }: { compact?: boolean }) {
  const size = compact ? 40 : 48;
  return (
    <span className="inline-flex items-center" aria-label="CB · Coyn Booster">
      <img
        width={size}
        height={size}
        src={`${import.meta.env.BASE_URL}coyn-booster-logo-blue.svg`}
        alt="Coyn Booster"
        className="rounded-xl object-contain drop-shadow-[0_6px_18px_rgba(56,189,248,0.38)]"
      />
    </span>
  );
}

export function CBPageFrame({ children, className = "", tradingBackdrop = false }: { children: ReactNode; className?: string; tradingBackdrop?: boolean }) {
  return (
    <main className={`relative min-h-[100dvh] overflow-x-hidden bg-[#040a14] text-white ${className}`}>
      <div
        className="pointer-events-none fixed inset-0"
        aria-hidden="true"
        style={{
          background:
            "radial-gradient(65% 48% at 50% 0%, rgba(14,165,233,0.20), rgba(2,132,199,0.06) 52%, transparent 100%), radial-gradient(45% 40% at 85% 65%, rgba(37,99,235,0.12), transparent 100%)",
        }}
      />
      <div
        className="pointer-events-none fixed inset-0 opacity-[0.14]"
        aria-hidden="true"
        style={{
          backgroundImage: "radial-gradient(rgba(125,211,252,.42) .7px, transparent .7px)",
          backgroundSize: "22px 22px",
          maskImage: "linear-gradient(to bottom, black, transparent 78%)",
        }}
      />
      {tradingBackdrop && (
        <svg
          aria-hidden="true"
          viewBox="0 0 1200 720"
          preserveAspectRatio="xMidYMid slice"
          className="pointer-events-none fixed inset-0 h-full w-full opacity-[0.22]"
        >
          {/* Subtle network constellation lines */}
          <g stroke="#38bdf8" strokeWidth="1" opacity="0.32">
            <line x1="60" y1="140" x2="220" y2="210" />
            <line x1="220" y1="210" x2="360" y2="120" />
            <line x1="220" y1="210" x2="180" y2="380" />
            <line x1="180" y1="380" x2="340" y2="330" />
            <line x1="880" y1="160" x2="1040" y2="240" />
            <line x1="1040" y1="240" x2="1140" y2="130" />
            <line x1="880" y1="160" x2="940" y2="360" />
          </g>
          <g fill="#7dd3fc" opacity="0.55">
            <circle cx="60" cy="140" r="3" />
            <circle cx="220" cy="210" r="3.5" />
            <circle cx="360" cy="120" r="2.5" />
            <circle cx="180" cy="380" r="3" />
            <circle cx="340" cy="330" r="2.5" />
            <circle cx="880" cy="160" r="3" />
            <circle cx="1040" cy="240" r="3.5" />
            <circle cx="1140" cy="130" r="2.5" />
            <circle cx="940" cy="360" r="2.5" />
          </g>
          {/* Subtle background candlestick silhouettes */}
          <g fill="#0ea5e9" stroke="#38bdf8" strokeWidth="1.5" opacity="0.45">
            <line x1="760" y1="430" x2="760" y2="540" /><rect x="750" y="458" width="20" height="52" rx="3" fillOpacity="0.22" />
            <line x1="810" y1="390" x2="810" y2="520" /><rect x="800" y="420" width="20" height="68" rx="3" fillOpacity="0.32" />
            <line x1="860" y1="410" x2="860" y2="535" /><rect x="850" y="438" width="20" height="54" rx="3" fillOpacity="0.18" />
            <line x1="910" y1="340" x2="910" y2="490" /><rect x="900" y="368" width="20" height="84" rx="3" fillOpacity="0.35" />
            <line x1="960" y1="295" x2="960" y2="440" /><rect x="950" y="322" width="20" height="78" rx="3" fillOpacity="0.42" />
            <line x1="1010" y1="315" x2="1010" y2="450" /><rect x="1000" y="340" width="20" height="62" rx="3" fillOpacity="0.20" />
            <line x1="1060" y1="245" x2="1060" y2="410" /><rect x="1050" y="274" width="20" height="92" rx="3" fillOpacity="0.38" />
            <line x1="1110" y1="210" x2="1110" y2="365" /><rect x="1100" y="238" width="20" height="80" rx="3" fillOpacity="0.46" />
          </g>
        </svg>
      )}
      <div className="relative">{children}</div>
    </main>
  );
}

export function CBTopBar({ user, active = "home", onSignOut, onNavigate }: {
  user?: { displayName: string; email: string };
  active?: "home" | "ea" | "settings" | "admin";
  onSignOut?: () => void;
  onNavigate?: (destination: "home" | "ea" | "settings") => void;
}) {
  const items: Array<{ id: "home" | "ea" | "settings"; label: string }> = [
    { id: "home", label: "Home" },
    { id: "ea", label: "EA" },
    { id: "settings", label: "Settings" },
  ];
  return (
    <header className="border-b border-white/10 bg-[#080808]/95 backdrop-blur-xl">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3.5 sm:px-7">
        <CBMark />
        <nav aria-label="Member navigation" className="hidden items-center gap-1 md:flex">
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              data-testid={`nav-${item.id}`}
              onClick={() => onNavigate?.(item.id)}
              disabled={!onNavigate}
              aria-current={active === item.id ? "page" : undefined}
              className={`rounded-lg px-3.5 py-2 text-sm transition-colors disabled:cursor-default ${
                active === item.id
                  ? "bg-white/10 font-semibold text-white"
                  : "text-zinc-400 hover:bg-white/[0.05] hover:text-white disabled:hover:bg-transparent disabled:hover:text-zinc-400"
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>
        {user ? (
          <div className="flex items-center gap-3">
            <div className="hidden text-right sm:block">
              <p className="text-sm font-semibold text-white">{user.displayName}</p>
              <p className="text-xs text-zinc-500">{user.email}</p>
            </div>
            <span className="grid h-9 w-9 place-items-center rounded-full border border-red-500/40 bg-red-500/15 text-xs font-bold text-red-300">
              {initials(user.displayName)}
            </span>
            {onSignOut && (
              <button
                type="button"
                data-testid="button-sign-out"
                onClick={onSignOut}
                className="rounded-lg border border-white/15 px-3 py-2 text-xs font-semibold text-zinc-300 transition hover:border-red-400/40 hover:text-red-300"
              >
                Sign out
              </button>
            )}
          </div>
        ) : (
          <span className="text-xs font-medium text-zinc-500">Account control</span>
        )}
      </div>
      <nav aria-label="Member navigation" className="grid grid-cols-3 border-t border-white/10 px-2 py-1 md:hidden">
        {items.map((item) => (
          <button
            key={item.id}
            type="button"
            data-testid={`mobile-nav-${item.id}`}
            onClick={() => onNavigate?.(item.id)}
            disabled={!onNavigate}
            aria-current={active === item.id ? "page" : undefined}
            className={`py-2.5 text-xs font-semibold transition-colors disabled:cursor-default ${
              active === item.id ? "text-red-400" : "text-zinc-500 hover:text-white disabled:hover:text-zinc-500"
            }`}
          >
            {item.label}
          </button>
        ))}
      </nav>
    </header>
  );
}

export function CBPanel({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-2xl border border-white/10 bg-[#0d0d0d] shadow-[0_16px_50px_-34px_rgba(0,0,0,.95)] ${className}`}>
      {children}
    </section>
  );
}

export function CBPageHeading({ eyebrow, title, description, action }: {
  eyebrow: string;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
      <div>
        <p className="text-[11px] font-bold uppercase tracking-[0.19em] text-red-400">{eyebrow}</p>
        <h1 className="mt-2 font-display text-3xl font-semibold tracking-[-0.045em] text-white sm:text-[2.55rem]">
          {title}
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-zinc-400">{description}</p>
      </div>
      {action}
    </div>
  );
}

export function AccountStatusPill({ status }: { status: CBAccountStatus }) {
  const item = statusCopy[status];
  const Icon = item.icon;
  return (
    <span
      data-testid="status-account-connection"
      className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold ${item.tone}`}
    >
      <Icon className="h-3.5 w-3.5" />
      {item.label}
    </span>
  );
}

export function EAStatusPill({ status }: { status: CBEAStatus }) {
  const item = eaCopy[status];
  return (
    <span
      data-testid="status-ea"
      className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold ${item.tone}`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${
          status === "running" ? "bg-red-500" : status === "stopped" ? "bg-red-400" : "bg-zinc-400"
        }`}
      />
      {item.label}
    </span>
  );
}

export function AccountStatusNotice({ status }: { status: CBAccountStatus }) {
  if (status === "connected") return null;
  const error = status === "error";
  return (
    <div
      role="status"
      data-testid="notice-account-state"
      className={`flex gap-3 rounded-xl border p-4 ${
        error ? "border-red-500/30 bg-red-500/[0.08]" : "border-white/15 bg-white/[0.03]"
      }`}
    >
      {error ? (
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
      ) : (
        <WifiOff className="mt-0.5 h-4 w-4 shrink-0 text-zinc-300" />
      )}
      <div>
        <p className={`text-sm font-semibold ${error ? "text-red-200" : "text-white"}`}>
          {error ? "We can’t read your account right now" : "Connect your Exness account to see live account stats"}
        </p>
        <p className="mt-1 text-xs leading-5 text-zinc-400">
          {error
            ? "Account values are hidden until a verified connection is available. Check your settings and try again."
            : "Your balance, equity, and open positions appear automatically once your Exness API connection is verified."}
        </p>
      </div>
    </div>
  );
}

export function DataValue({ value, currency, fractionDigits = 2 }: {
  value: number | null;
  currency?: string;
  fractionDigits?: number;
}) {
  if (value === null || !Number.isFinite(value)) {
    return <span className="text-zinc-600" aria-label="Not available">—</span>;
  }
  const formatted = new Intl.NumberFormat(undefined, {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(value);
  return <>{currency ? `${currency}\u00A0` : ""}{formatted}</>;
}

export function EmptyState({ title, description, icon = "help" }: {
  title: string;
  description: string;
  icon?: "help" | "activity" | "shield";
}) {
  const Icon = icon === "activity" ? Activity : icon === "shield" ? ShieldCheck : CircleHelp;
  return (
    <div
      className="grid justify-items-center rounded-xl border border-dashed border-white/15 px-5 py-9 text-center"
      data-testid="state-empty"
    >
      <span className="grid h-10 w-10 place-items-center rounded-xl bg-white/[0.05] text-zinc-400">
        <Icon className="h-5 w-5" />
      </span>
      <h3 className="mt-3 text-sm font-semibold text-white">{title}</h3>
      <p className="mt-1 max-w-sm text-xs leading-5 text-zinc-500">{description}</p>
    </div>
  );
}

export function LoadingCards({ count = 3 }: { count?: number }) {
  return (
    <div aria-label="Loading account information" role="status" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="animate-pulse rounded-xl border border-white/10 bg-[#0d0d0d] p-4">
          <div className="h-3 w-24 rounded bg-white/10" />
          <div className="mt-5 h-7 w-32 rounded bg-white/10" />
          <div className="mt-2 h-2.5 w-20 rounded bg-white/[0.06]" />
        </div>
      ))}
    </div>
  );
}

export function InertAction({ children, label, className = "" }: {
  children: ReactNode;
  label: string;
  className?: string;
}) {
  return (
    <button
      type="button"
      disabled
      title={label}
      aria-label={label}
      className={`inline-flex cursor-not-allowed items-center justify-center gap-2 rounded-lg border border-white/10 px-4 py-2.5 text-sm font-semibold text-zinc-500 opacity-75 ${className}`}
    >
      {children}
      <ArrowRight className="h-3.5 w-3.5" />
    </button>
  );
}

export function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("") || "CB";
}

export function CheckLine({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 py-3">
      <span className="flex items-center gap-2 text-sm text-zinc-300">
        <Check className="h-4 w-4 text-red-400" />
        {label}
      </span>
      <span className="text-xs text-zinc-400">{value}</span>
    </div>
  );
}

export function StatusDescription({ status }: { status: CBEAStatus }) {
  return <p className="text-xs leading-5 text-zinc-400">{eaCopy[status].note}</p>;
}
