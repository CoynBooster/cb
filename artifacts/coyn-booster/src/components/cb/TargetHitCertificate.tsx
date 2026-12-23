import { useState } from "react";
import { Award, Download, X } from "lucide-react";

type Props = {
  open: boolean;
  traderName: string;
  profitAmount: number;
  targetAmount: number;
  startingBalance?: number;
  endingBalance?: number;
  currency?: string;
  symbol: string;
  wins?: number;
  losses?: number;
  winRatePct?: number;
  isPreview?: boolean;
  achievedAt?: string;
  onClose: () => void;
};

export function TargetHitCertificate({
  open,
  traderName,
  profitAmount,
  targetAmount,
  startingBalance,
  endingBalance,
  currency = "USD",
  symbol,
  wins = 0,
  losses = 0,
  winRatePct = 0,
  isPreview = false,
  achievedAt,
  onClose,
}: Props) {
  const [downloading, setDownloading] = useState(false);

  if (!open) return null;

  const displayDate = achievedAt
    ? new Date(achievedAt).toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" })
    : new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" });
  const formattedAmount = `$${profitAmount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  async function downloadPng() {
    setDownloading(true);
    try {
      const canvas = document.createElement("canvas");
      canvas.width = 2400;
      canvas.height = 1600;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.scale(2, 2);

      // Obsidian & crimson prop-firm vault background
      const bg = ctx.createRadialGradient(600, 320, 60, 600, 400, 720);
      bg.addColorStop(0, "#2a0910");
      bg.addColorStop(0.5, "#11070a");
      bg.addColorStop(1, "#050507");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, 1200, 800);

      // Outer & inner metallic frames
      ctx.strokeStyle = "rgba(239, 68, 68, 0.55)";
      ctx.lineWidth = 4;
      ctx.strokeRect(28, 28, 1144, 744);
      ctx.strokeStyle = "rgba(255, 255, 255, 0.14)";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(42, 42, 1116, 716);

      // Load Coyn Booster coin logo for background coins + header emblem
      const coinImg = await new Promise<HTMLImageElement | null>((resolve) => {
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.onload = () => resolve(img);
        img.onerror = () => resolve(null);
        img.src = "/coyn-booster-mascot.png";
      });

      if (coinImg) {
        // Supporting translucent background coins flanking the profit amount
        const bgCoins = [
          { x: 110, y: 210, size: 150, alpha: 0.14 },
          { x: 940, y: 190, size: 165, alpha: 0.14 },
          { x: 190, y: 470, size: 120, alpha: 0.11 },
          { x: 890, y: 480, size: 130, alpha: 0.11 },
          { x: 515, y: 265, size: 170, alpha: 0.08 },
        ];
        for (const c of bgCoins) {
          ctx.save();
          ctx.globalAlpha = c.alpha;
          ctx.drawImage(coinImg, c.x, c.y, c.size, c.size);
          ctx.restore();
        }
        // Crisp center-top coin emblem
        ctx.drawImage(coinImg, 552, 68, 96, 96);
      }

      ctx.textAlign = "center";
      ctx.fillStyle = "#f87171";
      ctx.font = "700 18px Inter, system-ui, sans-serif";
      ctx.fillText(
        isPreview ? "COYN BOOSTER · CERTIFICATE PREVIEW" : "COYN BOOSTER · PROFIT TARGET ACHIEVED",
        600,
        198,
      );

      ctx.fillStyle = "#ffffff";
      ctx.font = "800 44px 'Space Grotesk', Inter, system-ui, sans-serif";
      ctx.fillText("CERTIFICATE OF ACHIEVEMENT", 600, 252);

      ctx.fillStyle = "#a1a1aa";
      ctx.font = "500 20px Inter, system-ui, sans-serif";
      ctx.fillText("PROUDLY PRESENTED TO", 600, 304);

      ctx.fillStyle = "#ffffff";
      ctx.font = "700 36px 'Space Grotesk', Inter, system-ui, sans-serif";
      ctx.fillText(traderName || "Coyn Booster Trader", 600, 352);

      // Profit highlight box
      ctx.fillStyle = "rgba(220, 38, 38, 0.16)";
      ctx.fillRect(310, 384, 580, 138);
      ctx.strokeStyle = "rgba(239, 68, 68, 0.55)";
      ctx.lineWidth = 2;
      ctx.strokeRect(310, 384, 580, 138);

      const balanceLine =
        startingBalance && endingBalance
          ? `FROM ${currency} ${startingBalance.toFixed(2)} → ${currency} ${endingBalance.toFixed(2)} · `
          : "";
      ctx.fillStyle = "#fca5a5";
      ctx.font = "700 14px Inter, system-ui, sans-serif";
      ctx.fillText(
        `${balanceLine}TARGET ${currency} ${targetAmount.toFixed(2)} HIT · ${symbol} · ${wins}W / ${losses}L`,
        600,
        418,
      );

      ctx.fillStyle = "#ffffff";
      ctx.font = "900 66px 'Space Grotesk', Inter, system-ui, sans-serif";
      ctx.fillText(`+${formattedAmount}`, 600, 492);

      const siteUrl =
        typeof window !== "undefined" && window.location.hostname && !window.location.hostname.includes("localhost")
          ? window.location.origin.replace(/^https?:\/\//, "")
          : "coynbooster.com";
      ctx.fillStyle = "#e4e4e7";
      ctx.font = "600 18px Inter, system-ui, sans-serif";
      ctx.fillText("POWERED BY COYN BOOSTER", 600, 560);
      ctx.fillStyle = "#fca5a5";
      ctx.font = "600 15px Inter, system-ui, sans-serif";
      ctx.fillText(siteUrl, 600, 592);

      // Signature & Date footer
      ctx.strokeStyle = "rgba(255, 255, 255, 0.25)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(180, 680);
      ctx.lineTo(440, 680);
      ctx.moveTo(760, 680);
      ctx.lineTo(1020, 680);
      ctx.stroke();

      ctx.fillStyle = "#f87171";
      ctx.font = "italic 700 28px Georgia, serif";
      ctx.fillText("Coyn Booster", 310, 666);

      ctx.fillStyle = "#ffffff";
      ctx.font = "600 20px Inter, system-ui, sans-serif";
      ctx.fillText(displayDate, 890, 666);

      ctx.fillStyle = "#71717a";
      ctx.font = "600 13px Inter, system-ui, sans-serif";
      ctx.fillText("COYN BOOSTER (PTY) LTD · AUTOMATED EXECUTION", 310, 706);
      ctx.fillText("DATE ACHIEVED", 890, 706);

      const url = canvas.toDataURL("image/png");
      const link = document.createElement("a");
      link.download = `coyn-booster-target-${targetAmount.toFixed(0)}.png`;
      link.href = url;
      link.click();
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="cb-cert-title"
      className="fixed inset-0 z-50 grid place-items-center bg-black/85 p-4 backdrop-blur-md"
    >
      <div className="relative w-full max-w-lg overflow-hidden rounded-3xl border border-red-500/50 bg-gradient-to-b from-[#24090f] via-[#10070a] to-[#060608] p-6 text-center shadow-[0_32px_90px_-24px_rgba(220,38,38,0.65)]">
        {/* Decorative supporting coin backdrop */}
        <img
          src="/coyn-booster-mascot.png"
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute -left-8 top-12 h-32 w-32 opacity-[0.13] blur-[0.5px]"
        />
        <img
          src="/coyn-booster-mascot.png"
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute -right-8 top-16 h-36 w-36 opacity-[0.13] blur-[0.5px]"
        />
        <img
          src="/coyn-booster-mascot.png"
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute bottom-12 left-8 h-24 w-24 opacity-[0.09]"
        />
        <img
          src="/coyn-booster-mascot.png"
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute bottom-10 right-8 h-24 w-24 opacity-[0.09]"
        />

        <button
          type="button"
          onClick={onClose}
          aria-label="Close certificate"
          className="absolute right-4 top-4 z-10 grid h-8 w-8 place-items-center rounded-full border border-white/15 bg-black/60 text-zinc-300 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="relative z-10 flex flex-col items-center">
          <img
            src="/coyn-booster-mascot.png"
            alt="Coyn Booster logo"
            className="h-16 w-16 rounded-full border-2 border-red-500/60 shadow-[0_0_28px_rgba(239,68,68,0.65)]"
          />

          <span className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-red-500/40 bg-red-500/15 px-3 py-1 text-[10px] font-extrabold uppercase tracking-[0.18em] text-red-300">
            <Award className="h-3.5 w-3.5" />
            {isPreview ? "Certificate Preview" : "Profit Target Reached"}
          </span>

          <h2 id="cb-cert-title" className="mt-2 font-display text-2xl font-black tracking-tight text-white">
            CERTIFICATE OF ACHIEVEMENT
          </h2>

          <p className="mt-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-zinc-400">
            Proudly Presented To
          </p>
          <p className="mt-0.5 font-display text-lg font-bold text-white">
            {traderName || "Coyn Booster Trader"}
          </p>

          {/* Payout / Target Highlight Box */}
          <div className="mt-4 w-full rounded-2xl border border-red-500/45 bg-gradient-to-b from-red-600/20 to-black/70 px-5 py-4 shadow-inner">
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-red-200">
              Target ${targetAmount.toFixed(2)} {currency} Hit · {symbol}
            </p>
            <p className="mt-1 font-display text-4xl font-black tracking-tight text-white">
              +{formattedAmount}
            </p>
            <p className="mt-1 text-[11px] font-semibold tracking-wider text-zinc-300">
              POWERED BY COYN BOOSTER 1.0
            </p>
          </div>

          {/* Prop-Firm Signature & Date Footer */}
          <div className="mt-5 grid w-full grid-cols-2 gap-4 border-t border-white/15 pt-4 text-center">
            <div>
              <p className="font-serif text-lg italic font-bold text-red-400">Coyn Booster</p>
              <p className="mt-0.5 text-[10px] uppercase tracking-wider text-zinc-500">
                Coyn Booster (Pty) Ltd
              </p>
            </div>
            <div>
              <p className="text-sm font-semibold text-white">{displayDate}</p>
              <p className="mt-0.5 text-[10px] uppercase tracking-wider text-zinc-500">
                Date Achieved
              </p>
            </div>
          </div>

          <div className="mt-5 grid w-full grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="h-11 rounded-xl border border-white/15 bg-white/[0.04] text-xs font-bold text-zinc-200 hover:text-white"
            >
              Close
            </button>
            <button
              type="button"
              disabled={downloading}
              onClick={() => void downloadPng()}
              className="flex h-11 items-center justify-center gap-1.5 rounded-xl bg-red-600 text-xs font-extrabold text-white hover:bg-red-500 disabled:opacity-50"
            >
              <Download className="h-4 w-4" />
              {downloading ? "Saving..." : "Download PNG"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
