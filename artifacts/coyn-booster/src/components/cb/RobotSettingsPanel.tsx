import { useState } from "react";
import {
  Activity,
  ArrowLeft,
  Check,
  ChevronDown,
  Clock,
  Minus,
  Plus,
  Shield,
  Sliders,
  TrendingUp,
} from "lucide-react";

export interface RobotConfig {
  id: string;
  name: string;
  pairs: string[];
  brokerSymbol: string;
  maxOpenTrades: number;
  lotSize: number;
  tradeDirection: "buy_and_sell" | "buy_only" | "sell_only";
  dailyLossPercent: number;
  maxDrawdownPercent: number;
  maxSpreadPoints: number;
  sessionProfitTargetUsd?: number | null;
  scanCadenceMinutes?: number;
  sessionWindow: "all_sessions" | "london_ny" | "london" | "new_york";
}

export const DEFAULT_ROBOTS: RobotConfig[] = [
  {
    id: "cb-primary-bot",
    name: "Coyn Booster",
    pairs: ["XAUUSD"],
    brokerSymbol: "XAUUSD",
    maxOpenTrades: 1,
    lotSize: 0.01,
    tradeDirection: "buy_and_sell",
    dailyLossPercent: 2,
    maxDrawdownPercent: 5,
    maxSpreadPoints: 30,
    sessionProfitTargetUsd: null,
    scanCadenceMinutes: 1,
    sessionWindow: "all_sessions",
  },
];

type SectionKey =
  | "pairs"
  | "trades"
  | "lot"
  | "direction"
  | "risk"
  | "sessions"
  | "analysis";

type Props = {
  robot: RobotConfig;
  lockedByRunning: boolean;
  onSave: (next: RobotConfig) => void;
  onBack?: () => void;
};

const AVAILABLE_PAIRS = [
  { id: "XAUUSD", label: "XAUUSD", detail: "Gold vs US Dollar · Primary M1/M5 target" },
  { id: "BTCUSD", label: "BTCUSD", detail: "Bitcoin vs US Dollar · 24/7 crypto scalping" },
  { id: "XAUUSDm", label: "XAUUSDm", detail: "Exness Standard Gold suffix" },
  { id: "BTCUSDm", label: "BTCUSDm", detail: "Exness Standard Bitcoin suffix" },
];

export function RobotSettingsPanel({ robot, lockedByRunning, onSave, onBack }: Props) {
  const [draft, setDraft] = useState<RobotConfig>(robot);
  const [openSection, setOpenSection] = useState<SectionKey | null>("pairs");
  const [pairSearch, setPairSearch] = useState("");
  const [savedNotice, setSavedNotice] = useState("");
  const [pendingHighRisk, setPendingHighRisk] = useState<RobotConfig | null>(null);

  const dirty = JSON.stringify(draft) !== JSON.stringify(robot);

  function toggleSection(key: SectionKey) {
    setOpenSection((prev) => (prev === key ? null : key));
  }

  function togglePair(pairId: string) {
    setDraft((prev) => {
      const exists = prev.pairs.includes(pairId);
      const nextPairs = exists
        ? prev.pairs.length > 1
          ? prev.pairs.filter((p) => p !== pairId)
          : prev.pairs
        : [...prev.pairs, pairId];
      return {
        ...prev,
        pairs: nextPairs,
        brokerSymbol: nextPairs[0] ?? prev.brokerSymbol,
      };
    });
    setSavedNotice("");
  }

  function commitSave(cleaned: RobotConfig, note: string) {
    setDraft(cleaned);
    onSave(cleaned);
    setPendingHighRisk(null);
    setSavedNotice(note);
  }

  function handleSave() {
    const clampedLot = Math.min(1, Math.max(0.01, Number(draft.lotSize) || 0.01));
    const rawTarget = draft.sessionProfitTargetUsd;
    const cleanTarget =
      rawTarget !== null && rawTarget !== undefined && Number.isFinite(Number(rawTarget)) && Number(rawTarget) > 0
        ? Number(Number(rawTarget).toFixed(2))
        : null;
    const cleanCadence = Math.min(5, Math.max(1, Math.round(Number(draft.scanCadenceMinutes) || 1)));
    const cleaned: RobotConfig = {
      ...draft,
      lotSize: Number(clampedLot.toFixed(2)),
      maxOpenTrades: Math.min(12, Math.max(1, Math.round(draft.maxOpenTrades))),
      dailyLossPercent: Math.min(10, Math.max(0.5, Number(draft.dailyLossPercent) || 2)),
      maxDrawdownPercent: Math.min(20, Math.max(1, Number(draft.maxDrawdownPercent) || 5)),
      maxSpreadPoints: Math.min(200, Math.max(5, Math.round(draft.maxSpreadPoints) || 30)),
      sessionProfitTargetUsd: cleanTarget,
      scanCadenceMinutes: cleanCadence,
    };
    const isHighRisk =
      cleaned.lotSize > 0.01 ||
      cleaned.maxOpenTrades > 1 ||
      cleaned.dailyLossPercent > 3 ||
      cleaned.maxDrawdownPercent > 8;
    if (isHighRisk) {
      setPendingHighRisk(cleaned);
      return;
    }
    commitSave(
      cleaned,
      "Settings saved. Lot size ceiling is sent directly to your Windows MT5 worker when you press Start.",
    );
  }

  function handleDeclineHighRisk() {
    const safeDefaults: RobotConfig = {
      ...draft,
      lotSize: 0.01,
      maxOpenTrades: 1,
      dailyLossPercent: 2,
      maxDrawdownPercent: 5,
    };
    commitSave(
      safeDefaults,
      "High-risk changes declined. Safe default limits (0.01 lot, max 1 open trade, 2% daily loss, 5% max drawdown) were applied.",
    );
  }

  function handleDiscard() {
    setDraft(robot);
    setSavedNotice("");
  }

  const filteredPairs = AVAILABLE_PAIRS.filter(
    (p) =>
      p.id.toLowerCase().includes(pairSearch.trim().toLowerCase()) ||
      p.detail.toLowerCase().includes(pairSearch.trim().toLowerCase()),
  );

  const sections: Array<{
    key: SectionKey;
    title: string;
    subtitle: string;
    icon: typeof Sliders;
  }> = [
    {
      key: "pairs",
      title: "Trading pairs",
      subtitle: `${draft.pairs.length} market${draft.pairs.length === 1 ? "" : "s"} selected · ${draft.pairs.join(", ")}`,
      icon: TrendingUp,
    },
    {
      key: "trades",
      title: "Maximum open trades",
      subtitle: `${draft.maxOpenTrades} open trade${draft.maxOpenTrades === 1 ? "" : "s"} max per pair`,
      icon: Sliders,
    },
    {
      key: "lot",
      title: "Lot size",
      subtitle: `${draft.lotSize.toFixed(2)} lots ceiling (synced on Start)`,
      icon: Activity,
    },
    {
      key: "direction",
      title: "Trade preferences",
      subtitle:
        draft.tradeDirection === "buy_and_sell"
          ? "Buy & sell"
          : draft.tradeDirection === "buy_only"
            ? "Buy only"
            : "Sell only",
      icon: TrendingUp,
    },
    {
      key: "risk",
      title: "Account risk",
      subtitle: `Daily loss ${draft.dailyLossPercent}% · Drawdown ${draft.maxDrawdownPercent}% · Max spread ${draft.maxSpreadPoints} pts`,
      icon: Shield,
    },
    {
      key: "sessions",
      title: "Trading sessions",
      subtitle:
        draft.sessionWindow === "all_sessions"
          ? "All sessions · 7 days"
          : draft.sessionWindow === "london_ny"
            ? "London & New York overlap"
            : draft.sessionWindow === "london"
              ? "London session"
              : "New York session",
      icon: Clock,
    },
    {
      key: "analysis",
      title: "Analysis & strategy",
      subtitle: "Deterministic M1 closed-candle breakout · EMA 9/21 · RSI 14 · ATR 14",
      icon: Activity,
    },
  ];

  return (
    <div className="space-y-4 cb-fade-in">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="grid h-10 w-10 place-items-center rounded-xl border border-white/10 bg-[#111114] text-zinc-300 transition hover:border-red-500/50 hover:text-white"
              aria-label="Back to robot dashboard"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
          )}
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-red-400">
              Bot Settings
            </p>
            <h2 className="font-display text-xl font-bold text-white">{robot.name}</h2>
          </div>
        </div>

        <span
          className={`rounded-full border px-3 py-1 text-[10px] font-bold uppercase tracking-wider ${
            dirty
              ? "border-amber-500/40 bg-amber-500/15 text-amber-300"
              : "border-emerald-500/35 bg-emerald-500/10 text-emerald-300"
          }`}
        >
          {dirty ? "Unsaved changes" : "Saved"}
        </span>
      </div>

      {lockedByRunning && (
        <div className="rounded-xl border border-amber-500/35 bg-amber-950/25 px-4 py-3 text-xs text-amber-200">
          Stop the active scanning session before changing lot size or trading parameters.
        </div>
      )}

      <div className="space-y-3">
        {sections.map(({ key, title, subtitle, icon: Icon }) => {
          const isOpen = openSection === key;
          return (
            <div
              key={key}
              className={`overflow-hidden rounded-2xl border transition-colors ${
                isOpen
                  ? "border-red-500/55 bg-[#111115]"
                  : "border-red-500/20 bg-[#0d0d11] hover:border-red-500/35"
              }`}
            >
              <button
                type="button"
                onClick={() => toggleSection(key)}
                aria-expanded={isOpen}
                className="flex w-full items-center justify-between gap-3 px-4 py-4 text-left sm:px-5"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-red-500/25 bg-red-500/10 text-red-400">
                    <Icon className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-white">{title}</p>
                    <p className="truncate text-xs text-zinc-400">{subtitle}</p>
                  </div>
                </div>
                <ChevronDown
                  className={`h-4 w-4 shrink-0 text-zinc-400 transition-transform duration-200 ${
                    isOpen ? "rotate-180 text-red-400" : ""
                  }`}
                />
              </button>

              {isOpen && (
                <div className="border-t border-white/10 px-4 pb-5 pt-4 sm:px-5">
                  {key === "pairs" && (
                    <div className="space-y-3">
                      <input
                        type="search"
                        value={pairSearch}
                        onChange={(e) => setPairSearch(e.target.value)}
                        placeholder="Search pairs or markets..."
                        className="h-11 w-full rounded-xl border border-white/15 bg-black px-3.5 text-sm text-white outline-none focus:border-red-500"
                      />
                      <div className="space-y-2">
                        {filteredPairs.map((pair) => {
                          const checked = draft.pairs.includes(pair.id);
                          return (
                            <button
                              key={pair.id}
                              type="button"
                              disabled={lockedByRunning}
                              onClick={() => togglePair(pair.id)}
                              className={`flex w-full items-center justify-between rounded-xl border px-3.5 py-3 text-left transition ${
                                checked
                                  ? "border-red-500/65 bg-red-500/10 text-white"
                                  : "border-white/10 bg-black/40 text-zinc-300 hover:border-white/25"
                              }`}
                            >
                              <div>
                                <p className="font-mono text-sm font-semibold">{pair.label}</p>
                                <p className="text-[11px] text-zinc-400">{pair.detail}</p>
                              </div>
                              <span
                                className={`grid h-5 w-5 place-items-center rounded border ${
                                  checked
                                    ? "border-red-500 bg-red-600 text-white"
                                    : "border-zinc-600 bg-transparent"
                                }`}
                              >
                                {checked && <Check className="h-3.5 w-3.5" />}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {key === "trades" && (
                    <div className="flex items-center justify-between gap-4 rounded-xl border border-white/10 bg-black/50 p-4">
                      <div>
                        <p className="text-sm font-semibold text-white">{draft.brokerSymbol}</p>
                        <p className="text-xs text-zinc-400">Maximum simultaneous open trades</p>
                      </div>
                      <div className="flex items-center gap-3 rounded-xl border border-white/15 bg-[#121216] px-2 py-1.5">
                        <button
                          type="button"
                          disabled={lockedByRunning || draft.maxOpenTrades <= 1}
                          onClick={() =>
                            setDraft((p) => ({ ...p, maxOpenTrades: Math.max(1, p.maxOpenTrades - 1) }))
                          }
                          className="grid h-8 w-8 place-items-center rounded-lg text-zinc-300 hover:bg-white/10 hover:text-white disabled:opacity-40"
                          aria-label="Decrease max open trades"
                        >
                          <Minus className="h-4 w-4" />
                        </button>
                        <span className="min-w-6 text-center font-mono text-base font-bold text-white">
                          {draft.maxOpenTrades}
                        </span>
                        <button
                          type="button"
                          disabled={lockedByRunning || draft.maxOpenTrades >= 12}
                          onClick={() =>
                            setDraft((p) => ({ ...p, maxOpenTrades: Math.min(12, p.maxOpenTrades + 1) }))
                          }
                          className="grid h-8 w-8 place-items-center rounded-lg text-zinc-300 hover:bg-white/10 hover:text-white disabled:opacity-40"
                          aria-label="Increase max open trades"
                        >
                          <Plus className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  )}

                  {key === "lot" && (
                    <div className="space-y-3">
                      <label className="grid gap-1.5 text-xs font-semibold text-zinc-300">
                        Lot size ceiling (0.01 – 1.00 lots)
                        <input
                          type="number"
                          min={0.01}
                          max={1}
                          step={0.01}
                          disabled={lockedByRunning}
                          value={draft.lotSize}
                          onChange={(e) =>
                            setDraft((p) => ({ ...p, lotSize: Number(e.target.value) || 0.01 }))
                          }
                          className="h-12 w-full rounded-xl border border-white/15 bg-black px-3.5 font-mono text-base text-white outline-none focus:border-red-500"
                        />
                      </label>
                      <div className="flex flex-wrap gap-2">
                        {[0.01, 0.02, 0.05, 0.1, 0.25, 0.5].map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            disabled={lockedByRunning}
                            onClick={() => setDraft((p) => ({ ...p, lotSize: preset }))}
                            className={`rounded-lg border px-3 py-1.5 font-mono text-xs font-semibold transition ${
                              draft.lotSize === preset
                                ? "border-red-500 bg-red-600/20 text-white"
                                : "border-white/10 bg-black/50 text-zinc-400 hover:text-white"
                            }`}
                          >
                            {preset.toFixed(2)}
                          </button>
                        ))}
                      </div>
                      <p className="text-[11px] text-zinc-400">
                        Sent directly as the bounded lot ceiling when you Start a demo scan session.
                      </p>
                    </div>
                  )}

                  {key === "direction" && (
                    <div className="grid grid-cols-3 gap-2">
                      {(
                        [
                          ["buy_and_sell", "Buy & Sell"],
                          ["buy_only", "Buy Only"],
                          ["sell_only", "Sell Only"],
                        ] as const
                      ).map(([id, label]) => (
                        <button
                          key={id}
                          type="button"
                          disabled={lockedByRunning}
                          onClick={() => setDraft((p) => ({ ...p, tradeDirection: id }))}
                          className={`min-h-11 rounded-xl border text-xs font-bold transition ${
                            draft.tradeDirection === id
                              ? "border-red-500 bg-red-600/20 text-white"
                              : "border-white/10 bg-black/40 text-zinc-400 hover:text-white"
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  )}

                  {key === "risk" && (
                    <div className="space-y-4">
                      <div className="grid gap-3 sm:grid-cols-3">
                        <label className="grid gap-1 text-xs text-zinc-300">
                          Daily loss limit (%)
                          <input
                            type="number"
                            min={0.5}
                            max={10}
                            step={0.5}
                            disabled={lockedByRunning}
                            value={draft.dailyLossPercent}
                            onChange={(e) =>
                              setDraft((p) => ({ ...p, dailyLossPercent: Number(e.target.value) }))
                            }
                            className="h-11 rounded-xl border border-white/15 bg-black px-3 font-mono text-sm text-white outline-none focus:border-red-500"
                          />
                        </label>
                        <label className="grid gap-1 text-xs text-zinc-300">
                          Max drawdown (%)
                          <input
                            type="number"
                            min={1}
                            max={20}
                            step={0.5}
                            disabled={lockedByRunning}
                            value={draft.maxDrawdownPercent}
                            onChange={(e) =>
                              setDraft((p) => ({ ...p, maxDrawdownPercent: Number(e.target.value) }))
                            }
                            className="h-11 rounded-xl border border-white/15 bg-black px-3 font-mono text-sm text-white outline-none focus:border-red-500"
                          />
                        </label>
                        <label className="grid gap-1 text-xs text-zinc-300">
                          Max spread (points)
                          <input
                            type="number"
                            min={5}
                            max={200}
                            step={5}
                            disabled={lockedByRunning}
                            value={draft.maxSpreadPoints}
                            onChange={(e) =>
                              setDraft((p) => ({ ...p, maxSpreadPoints: Number(e.target.value) }))
                            }
                            className="h-11 rounded-xl border border-white/15 bg-black px-3 font-mono text-sm text-white outline-none focus:border-red-500"
                          />
                        </label>
                      </div>

                      <div className="grid gap-3 border-t border-white/10 pt-3 sm:grid-cols-2">
                        <label className="grid gap-1 text-xs text-zinc-300">
                          Session profit target (USD · optional)
                          <input
                            type="number"
                            min={0}
                            step={5}
                            disabled={lockedByRunning}
                            placeholder="No limit (keep trading)"
                            value={draft.sessionProfitTargetUsd ?? ""}
                            onChange={(e) =>
                              setDraft((p) => ({
                                ...p,
                                sessionProfitTargetUsd:
                                  e.target.value === "" ? null : Number(e.target.value),
                              }))
                            }
                            className="h-11 rounded-xl border border-white/15 bg-black px-3 font-mono text-sm text-white outline-none focus:border-red-500"
                          />
                          <span className="text-[11px] text-zinc-500">
                            Leave blank to keep trading; set a target to pause new entries once reached.
                          </span>
                        </label>
                        <label className="grid gap-1 text-xs text-zinc-300">
                          Scan cadence (minutes · min 1m)
                          <input
                            type="number"
                            min={1}
                            max={5}
                            step={1}
                            disabled={lockedByRunning}
                            value={draft.scanCadenceMinutes ?? 1}
                            onChange={(e) =>
                              setDraft((p) => ({ ...p, scanCadenceMinutes: Number(e.target.value) }))
                            }
                            className="h-11 rounded-xl border border-white/15 bg-black px-3 font-mono text-sm text-white outline-none focus:border-red-500"
                          />
                          <span className="text-[11px] text-zinc-500">
                            1-minute closed-candle scanning. The owner can enable server-side RouterLab review for qualifying demo candidates; local risk checks remain authoritative.
                          </span>
                        </label>
                      </div>
                    </div>
                  )}

                  {key === "sessions" && (
                    <div className="grid grid-cols-2 gap-2">
                      {(
                        [
                          ["all_sessions", "All sessions · 7 days"],
                          ["london_ny", "London & New York"],
                          ["london", "London only"],
                          ["new_york", "New York only"],
                        ] as const
                      ).map(([id, label]) => (
                        <button
                          key={id}
                          type="button"
                          disabled={lockedByRunning}
                          onClick={() => setDraft((p) => ({ ...p, sessionWindow: id }))}
                          className={`min-h-11 rounded-xl border px-3 text-xs font-semibold transition ${
                            draft.sessionWindow === id
                              ? "border-red-500 bg-red-600/20 text-white"
                              : "border-white/10 bg-black/40 text-zinc-400 hover:text-white"
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  )}

                  {key === "analysis" && (
                    <div className="space-y-2 text-xs leading-5 text-zinc-300">
                      <p className="font-semibold text-white">
                        6-Family Price-Action Confluence Engine (derived from your strategy library):
                      </p>
                      <ul className="list-disc space-y-1 pl-4 text-zinc-400">
                        <li>Market Structure &amp; BOS/CHoCH — closed-candle fractal breaks and protected swings.</li>
                        <li>Liquidity Sweep &amp; Stop-Run Reversal — wick raid beyond swing highs/lows with body close back inside.</li>
                        <li>Order Block, FVG &amp; Supply/Demand — impulsive displacement zones with directional confirmation close.</li>
                        <li>Break &amp; Retest / Candle Range (CRT), 2-Bar Failure Wave, and 50%–79% OTE Retracement.</li>
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {savedNotice && (
        <p role="status" className="rounded-xl border border-emerald-500/35 bg-emerald-950/25 px-4 py-3 text-xs text-emerald-200">
          {savedNotice}
        </p>
      )}

      <div className="space-y-2 pt-2">
        <button
          type="button"
          disabled={!dirty || lockedByRunning}
          onClick={handleSave}
          className="min-h-12 w-full rounded-2xl border border-red-500/60 bg-red-600 px-5 py-3 text-sm font-bold text-white shadow-[0_0_24px_-6px_rgba(239,68,68,0.65)] transition hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-45"
        >
          Save settings
        </button>
        {dirty && (
          <button
            type="button"
            onClick={handleDiscard}
            className="min-h-10 w-full text-center text-xs font-medium text-zinc-400 transition hover:text-white"
          >
            Discard unsaved changes
          </button>
        )}
      </div>

      {pendingHighRisk && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="high-risk-title"
          className="fixed inset-0 z-50 grid place-items-center bg-black/80 px-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-md rounded-3xl border border-red-500/45 bg-[#100d10] p-6 shadow-[0_24px_80px_-20px_rgba(239,68,68,0.65)]">
            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-red-400">
              High-Risk Settings Confirmation
            </p>
            <h3 id="high-risk-title" className="mt-2 font-display text-xl font-bold text-white">
              Do you accept these custom risk limits?
            </h3>
            <p className="mt-2 text-xs leading-5 text-zinc-300">
              You set parameters above the safe default limits (0.01 lot / 1 open trade). Larger lot sizes and multiple open trades can increase drawdown quickly.
            </p>
            <ul className="mt-4 space-y-1.5 rounded-xl border border-white/10 bg-black/50 p-3.5 text-xs text-zinc-200">
              <li>• Lot size: <strong className="text-white">{pendingHighRisk.lotSize.toFixed(2)} lots</strong></li>
              <li>• Max open trades: <strong className="text-white">{pendingHighRisk.maxOpenTrades}</strong></li>
              <li>• Daily loss limit: <strong className="text-white">{pendingHighRisk.dailyLossPercent}%</strong></li>
              <li>• Max drawdown: <strong className="text-white">{pendingHighRisk.maxDrawdownPercent}%</strong></li>
            </ul>
            <p className="mt-3 text-[11px] leading-4 text-zinc-400">
              If you accept, you take full responsibility for these custom risk limits. If you decline, Coyn Booster will apply safe default settings instead.
            </p>
            <div className="mt-5 flex flex-col gap-2.5 sm:flex-row">
              <button
                type="button"
                onClick={() =>
                  commitSave(
                    pendingHighRisk,
                    "Custom high-risk settings accepted and saved.",
                  )
                }
                className="min-h-11 flex-1 rounded-xl bg-red-600 px-4 text-xs font-bold text-white transition hover:bg-red-500"
              >
                Accept &amp; Save
              </button>
              <button
                type="button"
                onClick={handleDeclineHighRisk}
                className="min-h-11 flex-1 rounded-xl border border-white/15 bg-white/[0.04] px-4 text-xs font-semibold text-zinc-200 transition hover:border-white/30 hover:text-white"
              >
                Decline (Use Defaults)
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
