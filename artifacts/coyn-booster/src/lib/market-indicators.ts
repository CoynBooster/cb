/**
 * Pure market-data feature helpers for AI context and display only.
 *
 * These compute simple moving-average / recent-swing trend summaries from broker
 * OHLC candles. They NEVER emit order decisions and are never used to authorize a
 * trade on their own. Trade direction must come from a validated, current AI Brain
 * decision plus deterministic broker/risk execution gates.
 */

export interface IndicatorCandle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
}

export type TrendBias = "BULLISH" | "BEARISH" | "RANGING";

export function simpleEma(values: number[], period: number): number {
  if (!values.length) return Number.NaN;
  const n = Math.max(1, Math.floor(period));
  const k = 2 / (n + 1);
  let ema = values[0];
  for (let i = 1; i < values.length; i++) ema = values[i] * k + ema * (1 - k);
  return ema;
}

/** Simple EMA20/EMA50 separation relative to ATR proxy + last close position. */
export function computeTrendBias(candles: ReadonlyArray<IndicatorCandle>): TrendBias {
  if (candles.length < 20) return "RANGING";
  const closes = candles.map((c) => c.close);
  const fast = simpleEma(closes, 20);
  const slow = simpleEma(closes, Math.min(50, candles.length));
  let rangeSum = 0;
  const slice = candles.slice(-14);
  for (const c of slice) rangeSum += Math.max(0, c.high - c.low);
  const avgRange = rangeSum / Math.max(1, slice.length) || Math.abs(closes[closes.length - 1]) * 0.001 || 1;
  const separation = fast - slow;
  if (separation > avgRange * 0.25 && closes[closes.length - 1] >= fast) return "BULLISH";
  if (separation < -avgRange * 0.25 && closes[closes.length - 1] <= fast) return "BEARISH";
  return "RANGING";
}

export type ContextTimeframe = "1w" | "1d" | "4h" | "1h" | "30m" | "15m" | "5m" | "1m";

export interface TopDownContext {
  line: string;
  perTf: Array<{ tf: ContextTimeframe; direction: TrendBias | "—" }>;
}

export const CONTEXT_TIMEFRAMES: ReadonlyArray<ContextTimeframe> = [
  "1w",
  "1d",
  "4h",
  "1h",
  "30m",
  "15m",
  "5m",
  "1m",
];

export function buildTopDownContext(
  candlesByTf: Partial<Record<ContextTimeframe, ReadonlyArray<IndicatorCandle> | undefined>>,
): TopDownContext {
  const perTf = CONTEXT_TIMEFRAMES.map((tf) => {
    const bars = candlesByTf[tf];
    return { tf, direction: (bars && bars.length >= 20 ? computeTrendBias(bars) : "—") as TrendBias | "—" };
  });
  const summaryLine = perTf
    .filter((row) => row.direction !== "—")
    .slice(0, 6)
    .map((row) => `${row.tf.toUpperCase()}${row.direction === "BULLISH" ? "↑" : row.direction === "BEARISH" ? "↓" : "↔"}`)
    .join(" · ");
  return { line: summaryLine, perTf };
}
