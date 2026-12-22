import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Radio,
  RefreshCw,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
  Wifi,
  WifiOff,
  XCircle,
} from "lucide-react";
import { memberFetch } from "./SiteAuth";
import type { LiveScannerPayload, SymbolScanResult } from "@/lib/live-scanner.server";

type Props = {
  preview?: boolean;
  onBack?: () => void;
  onOpenConnection?: () => void;
};

function formatPrice(value: number | null, pair: "XAUUSD" | "BTCUSD"): string {
  if (value === null || !Number.isFinite(value)) return "—";
  return value.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: pair === "XAUUSD" ? 2 : 2,
  });
}

function statusMeta(item: SymbolScanResult) {
  switch (item.feedStatus) {
    case "LIVE_SIGNAL":
      return item.signal === "BUY"
        ? { label: "BUY SETUP", tone: "bg-emerald-500/15 text-emerald-300 border-emerald-500/40" }
        : { label: "SELL SETUP", tone: "bg-red-500/20 text-red-300 border-red-500/50" };
    case "SCANNING_WAIT":
      return { label: "SCANNING · WAIT", tone: "bg-amber-500/15 text-amber-300 border-amber-500/40" };
    case "STALE_FEED":
      return { label: "STALE FEED", tone: "bg-amber-500/15 text-amber-300 border-amber-500/40" };
    case "NO_FEED_FOR_SYMBOL":
      return { label: "NOT STREAMING", tone: "bg-zinc-800/80 text-zinc-300 border-zinc-700" };
    default:
      return { label: "OFFLINE", tone: "bg-red-950/60 text-red-300 border-red-500/35" };
  }
}

export function LiveMarketScanner({ preview = false, onBack, onOpenConnection }: Props) {
  const [data, setData] = useState<LiveScannerPayload | null>(null);
  const [loading, setLoading] = useState(!preview);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const poll = useCallback(async (manual = false) => {
    if (preview) return;
    if (manual) setRefreshing(true);
    try {
      const res = await memberFetch("/api/cb/scanner/live", {
        signal: AbortSignal.timeout(10000),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || "Live scanner status could not be loaded.");
      setData(body as LiveScannerPayload);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to reach live scanner backend.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [preview]);

  useEffect(() => {
    if (preview) return;
    void poll(false);
    const id = window.setInterval(() => void poll(false), 5000);
    return () => window.clearInterval(id);
  }, [preview, poll]);

  const symbols: SymbolScanResult[] = data?.symbols ?? [
    {
      pair: "XAUUSD",
      brokerSymbol: null,
      feedStatus: "WORKER_OFFLINE",
      signal: null,
      reason: preview
        ? "Preview mode: no live MT5 feed is connected. Sign in with a connected Exness MT5 worker to stream live XAUUSD quotes."
        : "Waiting for live MT5 worker data.",
      bid: null,
      ask: null,
      spreadPoints: null,
      ema9: null,
      ema21: null,
      rsi14: null,
      atr14: null,
      candleCount: 0,
      lastBarTime: null,
      observedAt: null,
      rules: [{ id: "feed", label: "Live MT5 Market Feed", passed: false, detail: "Not connected" }],
    },
    {
      pair: "BTCUSD",
      brokerSymbol: null,
      feedStatus: "WORKER_OFFLINE",
      signal: null,
      reason: preview
        ? "Preview mode: no live MT5 feed is connected. Sign in with a connected Exness MT5 worker to stream live BTCUSD quotes."
        : "Waiting for live MT5 worker data.",
      bid: null,
      ask: null,
      spreadPoints: null,
      ema9: null,
      ema21: null,
      rsi14: null,
      atr14: null,
      candleCount: 0,
      lastBarTime: null,
      observedAt: null,
      rules: [{ id: "feed", label: "Live MT5 Market Feed", passed: false, detail: "Not connected" }],
    },
  ];

  return (
    <div className="space-y-5 cb-fade-in">
      <div className="flex flex-wrap items-center justify-between gap-3">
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
              Deterministic Live Market Scanner
            </p>
            <h2 className="font-display text-xl font-bold text-white sm:text-2xl">
              XAUUSD &amp; BTCUSD Live Feed
            </h2>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void poll(true)}
          disabled={preview || refreshing}
          className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2 text-xs font-semibold text-red-200 transition hover:border-red-500/60 hover:bg-red-500/20 disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
          {refreshing ? "Scanning..." : "Refresh feed"}
        </button>
      </div>

      {/* Honest Feed Status Banner */}
      <div
        className={`flex flex-col gap-3 rounded-2xl border p-4 sm:flex-row sm:items-center sm:justify-between ${
          data?.workerOnline
            ? "border-emerald-500/30 bg-emerald-950/20"
            : "border-red-500/30 bg-[#120b0d]"
        }`}
      >
        <div className="flex items-start gap-3">
          <span
            className={`mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-xl border ${
              data?.workerOnline
                ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                : "border-red-500/40 bg-red-500/15 text-red-400"
            }`}
          >
            {data?.workerOnline ? <Wifi className="h-4 w-4" /> : <WifiOff className="h-4 w-4" />}
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm font-semibold text-white">
                {data?.workerOnline
                  ? `Live MT5 stream active · ${data.activeSymbol}`
                  : "Waiting for live Exness MT5 worker stream"}
              </p>
              <span className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-300">
                No AI API key · Deterministic rules
              </span>
            </div>
            <p className="mt-1 text-xs leading-5 text-zinc-400">
              {data?.workerOnline
                ? `Connected to ${data.server} (••••${data.accountLastFour}). Evaluating closed candles with your 6-Family Price-Action Confluence Engine.`
                : "This scanner only reads real quotes and closed M1 candles from your connected MT5 worker. No mock or simulated market prices are displayed."}
            </p>
          </div>
        </div>

        {!data?.workerOnline && onOpenConnection && (
          <button
            type="button"
            onClick={onOpenConnection}
            className="inline-flex min-h-10 shrink-0 items-center justify-center rounded-xl bg-red-600 px-4 py-2 text-xs font-bold text-white shadow-[0_0_24px_-6px_rgba(239,68,68,0.65)] transition hover:bg-red-500"
          >
            Connect Exness MT5
          </button>
        )}
      </div>

      {error && (
        <div role="alert" className="flex items-center gap-2.5 rounded-xl border border-red-500/40 bg-red-950/40 px-4 py-3 text-xs text-red-200">
          <AlertTriangle className="h-4 w-4 shrink-0 text-red-400" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2">
          {[0, 1].map((i) => (
            <div key={i} className="h-64 animate-pulse rounded-2xl border border-white/10 bg-[#0e0e12]" />
          ))}
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {symbols.map((item) => {
            const meta = statusMeta(item);
            return (
              <article
                key={item.pair}
                data-testid={`scanner-card-${item.pair.toLowerCase()}`}
                className="relative overflow-hidden rounded-2xl border border-red-500/20 bg-gradient-to-b from-[#121216] to-[#0a0a0d] p-5 shadow-[0_18px_48px_-32px_rgba(0,0,0,0.95)]"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-display text-lg font-bold tracking-tight text-white">
                        {item.pair}
                      </span>
                      {item.brokerSymbol && item.brokerSymbol !== item.pair && (
                        <span className="rounded-md border border-white/10 bg-white/[0.04] px-2 py-0.5 font-mono text-[11px] text-zinc-300">
                          {item.brokerSymbol}
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-zinc-400">
                      6-Family Confluence · Structure · Liquidity · OB/FVG · CRT · OTE
                    </p>
                  </div>

                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider ${meta.tone}`}
                  >
                    <Radio className="h-3 w-3" />
                    {meta.label}
                  </span>
                </div>

                {/* Live Quote Strip */}
                <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl border border-white/10 bg-black/50 p-3">
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-zinc-500">Bid</p>
                    <p className="mt-1 font-mono text-sm font-semibold text-white">
                      {formatPrice(item.bid, item.pair)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-zinc-500">Ask</p>
                    <p className="mt-1 font-mono text-sm font-semibold text-white">
                      {formatPrice(item.ask, item.pair)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-zinc-500">Spread</p>
                    <p className="mt-1 font-mono text-sm font-semibold text-zinc-200">
                      {item.spreadPoints !== null ? `${item.spreadPoints} pts` : "—"}
                    </p>
                  </div>
                </div>

                {/* Indicator Strip */}
                <div className="mt-3 grid grid-cols-4 gap-2 text-center">
                  {[
                    ["EMA 9", item.ema9 !== null ? item.ema9.toFixed(2) : "—"],
                    ["EMA 21", item.ema21 !== null ? item.ema21.toFixed(2) : "—"],
                    ["RSI 14", item.rsi14 !== null ? item.rsi14.toFixed(1) : "—"],
                    ["ATR 14", item.atr14 !== null ? item.atr14.toFixed(3) : "—"],
                  ].map(([label, val]) => (
                    <div key={label} className="rounded-lg border border-white/[0.07] bg-white/[0.02] px-2 py-2">
                      <p className="text-[10px] text-zinc-500">{label}</p>
                      <p className="mt-0.5 font-mono text-xs font-semibold text-zinc-200">{val}</p>
                    </div>
                  ))}
                </div>

                {/* Signal Reason */}
                <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-white/10 bg-white/[0.03] p-3">
                  {item.signal === "BUY" ? (
                    <TrendingUp className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                  ) : item.signal === "SELL" ? (
                    <TrendingDown className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                  ) : (
                    <Activity className="mt-0.5 h-4 w-4 shrink-0 text-zinc-400" />
                  )}
                  <p className="text-xs leading-5 text-zinc-300">{item.reason}</p>
                </div>

                {/* Deterministic Rule Checklist */}
                <div className="mt-4 space-y-2">
                  <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-zinc-500">
                    Deterministic Setup Rules
                  </p>
                  <ul className="space-y-1.5">
                    {item.rules.map((rule) => (
                      <li
                        key={rule.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.06] bg-black/30 px-3 py-2 text-xs"
                      >
                        <span className="flex items-center gap-2 text-zinc-200">
                          {rule.passed === true ? (
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                          ) : rule.passed === false ? (
                            <XCircle className="h-3.5 w-3.5 shrink-0 text-red-400" />
                          ) : (
                            <Clock className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
                          )}
                          <span>{rule.label}</span>
                        </span>
                        <span className="text-right font-mono text-[11px] text-zinc-400">
                          {rule.detail}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-white/10 pt-3 text-[11px] text-zinc-500">
                  <span>Closed bars: {item.candleCount}</span>
                  <span>
                    {item.observedAt
                      ? `Updated ${new Date(item.observedAt).toLocaleTimeString()}`
                      : "No live report yet"}
                  </span>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-[#0d0d10] px-4 py-3 text-xs text-zinc-400">
        <ShieldCheck className="h-4 w-4 shrink-0 text-red-400" />
        <span>
          Scanner signals are read-only confirmations. Execution stays protected by demo-only gates and requires manual Start on the robot dashboard.
        </span>
      </div>
    </div>
  );
}
