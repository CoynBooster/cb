/**
 * Crisp inline SVG broker logos supporting Exness and any other MT5 broker.
 * Known brokers get their dedicated brand badge; any other broker gets a clean
 * monogram derived from its real broker/server name (never mislabelled as Exness).
 */
type BrokerMeta = {
  id: string;
  label: string;
  bg: string;
  fg: string;
  ring: string;
  short: string;
};

const BROKERS: Record<string, BrokerMeta> = {
  exness: { id: "exness", label: "EXNESS", bg: "#ffcf01", fg: "#09090b", ring: "rgba(255,207,1,0.45)", short: "EX" },
  weltrade: { id: "weltrade", label: "WELTRADE", bg: "#10b981", fg: "#052e16", ring: "rgba(16,185,129,0.4)", short: "WT" },
  deriv: { id: "deriv", label: "DERIV", bg: "#ff444f", fg: "#ffffff", ring: "rgba(255,68,79,0.45)", short: "DV" },
  xm: { id: "xm", label: "XM GLOBAL", bg: "#dc2626", fg: "#ffffff", ring: "rgba(220,38,38,0.45)", short: "XM" },
  icmarkets: { id: "icmarkets", label: "IC MARKETS", bg: "#22c55e", fg: "#052e16", ring: "rgba(34,197,94,0.4)", short: "IC" },
  pepperstone: { id: "pepperstone", label: "PEPPERSTONE", bg: "#ea580c", fg: "#ffffff", ring: "rgba(234,88,12,0.45)", short: "PS" },
  justmarkets: { id: "justmarkets", label: "JUSTMARKETS", bg: "#2563eb", fg: "#ffffff", ring: "rgba(37,99,235,0.45)", short: "JM" },
  fbs: { id: "fbs", label: "FBS", bg: "#16a34a", fg: "#ffffff", ring: "rgba(22,163,74,0.45)", short: "FB" },
  hfm: { id: "hfm", label: "HFM", bg: "#b91c1c", fg: "#ffffff", ring: "rgba(185,28,28,0.45)", short: "HF" },
  vantage: { id: "vantage", label: "VANTAGE", bg: "#f97316", fg: "#09090b", ring: "rgba(249,115,22,0.45)", short: "VT" },
  octa: { id: "octa", label: "OCTA", bg: "#2563eb", fg: "#ffffff", ring: "rgba(37,99,235,0.45)", short: "OC" },
  roboforex: { id: "roboforex", label: "ROBOFOREX", bg: "#0284c7", fg: "#ffffff", ring: "rgba(2,132,199,0.45)", short: "RF" },
  ftmo: { id: "ftmo", label: "FTMO", bg: "#f4f4f5", fg: "#09090b", ring: "rgba(244,244,245,0.35)", short: "FT" },
  fundednext: { id: "fundednext", label: "FUNDEDNEXT", bg: "#7c3aed", fg: "#ffffff", ring: "rgba(124,58,237,0.45)", short: "FN" },
  fundingpips: { id: "fundingpips", label: "FUNDING PIPS", bg: "#0284c7", fg: "#ffffff", ring: "rgba(2,132,199,0.45)", short: "FP" },
  the5ers: { id: "the5ers", label: "THE5ERS", bg: "#d97706", fg: "#ffffff", ring: "rgba(217,119,6,0.45)", short: "5%" },
  alphacapital: { id: "alphacapital", label: "ALPHA CAPITAL", bg: "#0d9488", fg: "#ffffff", ring: "rgba(13,148,136,0.45)", short: "AC" },
};

export function detectBrokerId(nameOrServer?: string | null): string | null {
  const value = (nameOrServer || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  if (!value) return null;
  if (value.includes("exness")) return "exness";
  if (value.includes("weltrade")) return "weltrade";
  if (value.includes("deriv")) return "deriv";
  if (value.includes("xmglobal") || value.startsWith("xm")) return "xm";
  if (value.includes("icmarkets")) return "icmarkets";
  if (value.includes("pepperstone")) return "pepperstone";
  if (value.includes("justmarkets")) return "justmarkets";
  if (value.includes("fbs")) return "fbs";
  if (value.includes("hfm") || value.includes("hotforex")) return "hfm";
  if (value.includes("vantage")) return "vantage";
  if (value.includes("octa")) return "octa";
  if (value.includes("roboforex")) return "roboforex";
  if (value.includes("ftmo")) return "ftmo";
  if (value.includes("fundednext")) return "fundednext";
  if (value.includes("fundingpips")) return "fundingpips";
  if (value.includes("5ers")) return "the5ers";
  if (value.includes("alphacapital")) return "alphacapital";
  return null;
}

function fallbackBrokerMeta(broker?: string | null, server?: string | null): BrokerMeta {
  const raw = (broker || server || "MT5").trim();
  const words = raw
    .replace(/[-_./]+/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 0 && !/^mt[45]$/i.test(w) && !/^(demo|real|live|trial|server)$/i.test(w));
  const initials =
    words.length >= 2
      ? `${words[0][0]}${words[1][0]}`.toUpperCase()
      : (words[0] || raw).slice(0, 2).toUpperCase();
  return {
    id: "custom",
    label: (words[0] || raw).toUpperCase(),
    bg: "#1f1216",
    fg: "#fca5a5",
    ring: "rgba(239,68,68,0.45)",
    short: initials || "MT",
  };
}

export function BrokerLogo({
  broker,
  server,
  size = "md",
  showWordmark = false,
}: {
  broker?: string | null;
  server?: string | null;
  size?: "sm" | "md" | "lg";
  showWordmark?: boolean;
}) {
  const key = detectBrokerId(`${broker ?? ""} ${server ?? ""}`);
  const meta = (key && BROKERS[key]) || fallbackBrokerMeta(broker, server);
  const px = size === "sm" ? 22 : size === "lg" ? 42 : 34;

  return (
    <span className="inline-flex items-center gap-2.5">
      <svg
        width={px}
        height={px}
        viewBox="0 0 40 40"
        fill="none"
        role="img"
        aria-label={`${meta.label} logo`}
        className="shrink-0 rounded-xl shadow-[0_6px_18px_-6px_rgba(0,0,0,0.8)]"
        style={{ boxShadow: `0 0 0 1px ${meta.ring}, 0 6px 18px -6px rgba(0,0,0,0.85)` }}
      >
        <rect width="40" height="40" rx="10" fill={meta.bg} />
        {meta.id === "exness" ? (
          <g transform="translate(-2.1 0)">
            {/* Signature Exness geometric "ex" mark centered inside 40x40 */}
            <path
              d="M9 20.2C9 15.8 12.1 13 16.4 13C20.5 13 23.1 15.7 23.1 20.1V21.2H12.7C13 23.3 14.5 24.5 16.7 24.5C18.3 24.5 19.6 23.9 20.5 22.9L22.6 24.9C21.2 26.5 19.1 27.4 16.5 27.4C11.9 27.4 9 24.5 9 20.2ZM19.5 18.8C19.3 16.9 18.1 15.8 16.3 15.8C14.5 15.8 13.1 16.9 12.8 18.8H19.5Z"
              fill={meta.fg}
            />
            <path
              d="M24.2 13.4H28L29.6 17.5L31.2 13.4H34.9L31.6 20.1L35.2 27H31.3L29.5 22.7L27.7 27H23.9L27.5 20.1L24.2 13.4Z"
              fill={meta.fg}
            />
          </g>
        ) : (
          <text
            x="20"
            y="25"
            textAnchor="middle"
            fill={meta.fg}
            fontFamily="Inter, system-ui, sans-serif"
            fontWeight="900"
            fontSize="14"
            letterSpacing="-0.03em"
          >
            {meta.short}
          </text>
        )}
      </svg>
      {showWordmark && (
        <span className="font-display text-xs font-black tracking-[0.14em] text-zinc-200">
          {meta.label}
        </span>
      )}
    </span>
  );
}

/** Circular currency flag + subtle wallet badge for USD, EUR, GBP, ZAR, JPY, etc. */
export function CurrencyBadgeIcon({ currency, size = 20 }: { currency?: string | null; size?: number }) {
  const code = (currency || "USD").trim().toUpperCase();
  return (
    <span
      style={{ width: size, height: size }}
      className="inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-white/20 bg-black/80 shadow-sm"
      title={code}
    >
      {code === "USD" ? (
        <svg viewBox="0 0 24 24" className="h-full w-full" aria-hidden="true">
          <rect width="24" height="24" fill="#b91c1c" />
          <rect y="3.5" width="24" height="2.4" fill="#ffffff" />
          <rect y="8.5" width="24" height="2.4" fill="#ffffff" />
          <rect y="13.5" width="24" height="2.4" fill="#ffffff" />
          <rect y="18.5" width="24" height="2.4" fill="#ffffff" />
          <rect width="12" height="12" fill="#1d4ed8" />
          <circle cx="3.5" cy="3.5" r="1" fill="#ffffff" />
          <circle cx="8.5" cy="3.5" r="1" fill="#ffffff" />
          <circle cx="6" cy="6" r="1" fill="#ffffff" />
          <circle cx="3.5" cy="8.5" r="1" fill="#ffffff" />
          <circle cx="8.5" cy="8.5" r="1" fill="#ffffff" />
        </svg>
      ) : code === "ZAR" ? (
        <svg viewBox="0 0 24 24" className="h-full w-full" aria-hidden="true">
          <rect width="24" height="12" fill="#dc2626" />
          <rect y="12" width="24" height="12" fill="#1d4ed8" />
          <path d="M0 0L11 12L0 24V0Z" fill="#09090b" />
          <path d="M0 3L9 12L0 21M9 12H24" stroke="#16a34a" strokeWidth="4" fill="none" />
        </svg>
      ) : code === "EUR" ? (
        <svg viewBox="0 0 24 24" className="h-full w-full" aria-hidden="true">
          <rect width="24" height="24" fill="#1d4ed8" />
          <circle cx="12" cy="12" r="6" stroke="#facc15" strokeWidth="1.6" strokeDasharray="2 2.2" fill="none" />
        </svg>
      ) : code === "GBP" ? (
        <svg viewBox="0 0 24 24" className="h-full w-full" aria-hidden="true">
          <rect width="24" height="24" fill="#1e3a8a" />
          <path d="M0 12H24M12 0V24" stroke="#ffffff" strokeWidth="5" />
          <path d="M0 12H24M12 0V24" stroke="#dc2626" strokeWidth="3" />
        </svg>
      ) : (
        <span className="text-[8px] font-black text-amber-300">{code.slice(0, 3)}</span>
      )}
    </span>
  );
}
