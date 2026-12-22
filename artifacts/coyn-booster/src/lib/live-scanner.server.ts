import { workerFresh } from "./vps-protocol.server";

export interface M1Candle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
}

export interface ScannerRuleCheck {
  id: string;
  label: string;
  passed: boolean | null;
  detail: string;
}

export interface SymbolScanResult {
  pair: "XAUUSD" | "BTCUSD";
  brokerSymbol: string | null;
  feedStatus: "LIVE_SIGNAL" | "SCANNING_WAIT" | "STALE_FEED" | "NO_FEED_FOR_SYMBOL" | "WORKER_OFFLINE";
  signal: "BUY" | "SELL" | "WAIT" | null;
  reason: string;
  bid: number | null;
  ask: number | null;
  spreadPoints: number | null;
  ema9: number | null;
  ema21: number | null;
  rsi14: number | null;
  atr14: number | null;
  candleCount: number;
  lastBarTime: number | null;
  observedAt: string | null;
  rules: ScannerRuleCheck[];
}

export interface LiveScannerPayload {
  engine: "deterministic-m1-scalper-v1";
  aiApiRequired: false;
  workerOnline: boolean;
  mt5Connected: boolean;
  accountLastFour: string | null;
  server: string | null;
  activeSymbol: string | null;
  receivedAt: string | null;
  scannedAt: string;
  symbols: SymbolScanResult[];
}

function isFiniteNum(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function computeEma(values: number[], period: number): number {
  let acc = 0;
  for (let i = 0; i < period; i += 1) acc += values[i];
  let value = acc / period;
  const k = 2 / (period + 1);
  for (let i = period; i < values.length; i += 1) {
    value += (values[i] - value) * k;
  }
  return value;
}

/**
 * Mirrors workers/mt5-monitor/demo_scalper.py analyze_m1 deterministic rules:
 * - 60+ chronologically ordered closed M1 candles with valid OHLC and no gaps
 * - Fresh last closed bar (<= 90s old)
 * - EMA(9) vs EMA(21) trend alignment
 * - 10-bar closed breakout (close > prior 10 highs for BUY; close < prior 10 lows for SELL)
 * - RSI(14) exhaustion filter (50 < RSI < 80 for BUY; 20 < RSI < 50 for SELL)
 * - ATR(14) > 0 measurable volatility
 */
export function evaluateDeterministicM1(
  candles: M1Candle[],
  nowMs: number,
): {
  signal: "BUY" | "SELL" | "WAIT";
  reason: string;
  ema9: number | null;
  ema21: number | null;
  rsi14: number | null;
  atr14: number | null;
  lastBarTime: number | null;
  rules: ScannerRuleCheck[];
} {
  const enoughCandles = Array.isArray(candles) && candles.length >= 60;
  if (!enoughCandles || !isFiniteNum(nowMs)) {
    return {
      signal: "WAIT",
      reason: "At least 60 closed M1 candles from MT5 are required before evaluating setups.",
      ema9: null,
      ema21: null,
      rsi14: null,
      atr14: null,
      lastBarTime: candles?.length ? candles[candles.length - 1].time : null,
      rules: [
        {
          id: "candles",
          label: "Closed M1 History (>= 60 bars)",
          passed: false,
          detail: `${candles?.length ?? 0} / 60 closed bars received`,
        },
        { id: "freshness", label: "Candle Freshness (<= 90s)", passed: null, detail: "Waiting for candle history" },
        { id: "ema", label: "EMA 9 / EMA 21 Trend Alignment", passed: null, detail: "Waiting for candle history" },
        { id: "breakout", label: "10-Bar Closed Breakout", passed: null, detail: "Waiting for candle history" },
        { id: "rsi", label: "RSI(14) Momentum Filter", passed: null, detail: "Waiting for candle history" },
      ],
    };
  }

  for (let i = 0; i < candles.length; i += 1) {
    const c = candles[i];
    if (
      !isFiniteNum(c.time) ||
      !isFiniteNum(c.open) ||
      !isFiniteNum(c.high) ||
      !isFiniteNum(c.low) ||
      !isFiniteNum(c.close) ||
      c.low <= 0 ||
      c.low > Math.min(c.open, c.close) ||
      c.high < Math.max(c.open, c.close)
    ) {
      return {
        signal: "WAIT",
        reason: "Invalid OHLC bar data received from terminal.",
        ema9: null,
        ema21: null,
        rsi14: null,
        atr14: null,
        lastBarTime: candles[candles.length - 1].time,
        rules: [
          { id: "candles", label: "Closed M1 History (>= 60 bars)", passed: false, detail: "Malformed OHLC bar detected" },
        ],
      };
    }
    if (c.time * 1000 + 60000 > nowMs) {
      return {
        signal: "WAIT",
        reason: "An unfinished M1 candle cannot generate a signal.",
        ema9: null,
        ema21: null,
        rsi14: null,
        atr14: null,
        lastBarTime: c.time,
        rules: [
          { id: "candles", label: "Closed M1 History (>= 60 bars)", passed: false, detail: "Unfinished candle rejected" },
        ],
      };
    }
    if (i > 0 && c.time - candles[i - 1].time !== 60) {
      return {
        signal: "WAIT",
        reason: "M1 candle sequence contains a gap or duplicate timestamp.",
        ema9: null,
        ema21: null,
        rsi14: null,
        atr14: null,
        lastBarTime: candles[candles.length - 1].time,
        rules: [
          { id: "candles", label: "Closed M1 History (>= 60 bars)", passed: false, detail: "Gap or duplicate in M1 bars" },
        ],
      };
    }
  }

  const last = candles[candles.length - 1];
  const barAgeMs = nowMs - (last.time * 1000 + 60000);
  const fresh = barAgeMs <= 90000;
  const closes = candles.map((c) => c.close);
  const ema9 = computeEma(closes, 9);
  const ema21 = computeEma(closes, 21);

  let gains = 0;
  let losses = 0;
  for (let i = closes.length - 14; i < closes.length; i += 1) {
    const diff = closes[i] - closes[i - 1];
    if (diff > 0) gains += diff;
    else losses += -diff;
  }
  const rsi14 = gains === 0 && losses === 0 ? 50 : losses === 0 ? 100 : 100 - 100 / (1 + gains / losses);

  let trSum = 0;
  for (let i = candles.length - 14; i < candles.length; i += 1) {
    const tr = Math.max(
      candles[i].high - candles[i].low,
      Math.abs(candles[i].high - candles[i - 1].close),
      Math.abs(candles[i].low - candles[i - 1].close),
    );
    trSum += tr;
  }
  const atr14 = trSum / 14;

  const prior = candles.slice(-11, -1);
  const priorHigh = Math.max(...prior.map((c) => c.high));
  const priorLow = Math.min(...prior.map((c) => c.low));

  const bullTrend = ema9 > ema21;
  const bearTrend = ema9 < ema21;
  const bullBreakout = last.close > priorHigh;
  const bearBreakout = last.close < priorLow;
  const bullRsi = rsi14 > 50 && rsi14 < 80;
  const bearRsi = rsi14 > 20 && rsi14 < 50;

  let signal: "BUY" | "SELL" | "WAIT" = "WAIT";
  let reason = "No aligned closed-bar breakout; waiting for setup.";
  if (!fresh) {
    reason = "Latest closed M1 candle is stale (> 90s old).";
  } else if (atr14 <= 0) {
    reason = "No measurable ATR(14) volatility.";
  } else if (bullTrend && bullBreakout && bullRsi) {
    signal = "BUY";
    reason = "Closed M1 bullish breakout confirmed with EMA 9 > 21 alignment and RSI(14) filter.";
  } else if (bearTrend && bearBreakout && bearRsi) {
    signal = "SELL";
    reason = "Closed M1 bearish breakout confirmed with EMA 9 < 21 alignment and RSI(14) filter.";
  }

  return {
    signal,
    reason,
    ema9,
    ema21,
    rsi14,
    atr14,
    lastBarTime: last.time,
    rules: [
      {
        id: "candles",
        label: "Closed M1 History (>= 60 bars)",
        passed: true,
        detail: `${candles.length} contiguous closed M1 bars`,
      },
      {
        id: "freshness",
        label: "Candle Freshness (<= 90s)",
        passed: fresh,
        detail: fresh ? `${Math.max(0, Math.round(barAgeMs / 1000))}s since close` : `Stale (${Math.round(barAgeMs / 1000)}s old)`,
      },
      {
        id: "ema",
        label: "EMA 9 / EMA 21 Trend Alignment",
        passed: bullTrend || bearTrend,
        detail: bullTrend ? "Bullish (EMA 9 > EMA 21)" : bearTrend ? "Bearish (EMA 9 < EMA 21)" : "Flat (EMA 9 = EMA 21)",
      },
      {
        id: "breakout",
        label: "10-Bar Closed Breakout",
        passed: (bullTrend && bullBreakout) || (bearTrend && bearBreakout),
        detail: bullBreakout
          ? "Closed above 10-bar high"
          : bearBreakout
            ? "Closed below 10-bar low"
            : "Inside 10-bar range",
      },
      {
        id: "rsi",
        label: "RSI(14) Momentum Filter",
        passed: (bullTrend && bullRsi) || (bearTrend && bearRsi),
        detail: `RSI(14) = ${rsi14.toFixed(1)}`,
      },
      {
        id: "atr",
        label: "ATR(14) Volatility Active",
        passed: atr14 > 0,
        detail: `ATR(14) = ${atr14.toFixed(3)}`,
      },
    ],
  };
}

function normalizeBasePair(symbol: string | null | undefined): "XAUUSD" | "BTCUSD" | null {
  if (!symbol) return null;
  const upper = symbol.toUpperCase();
  if (upper.startsWith("XAUUSD")) return "XAUUSD";
  if (upper.startsWith("BTCUSD")) return "BTCUSD";
  return null;
}

type WorkerRow = {
  account_number: string;
  server: string;
  symbol: string;
  received_at: string | Date | null;
  report: {
    mt5Connected?: boolean;
    market?: {
      timeMs?: number;
      bid?: number;
      ask?: number;
      point?: number;
      m1?: M1Candle[];
    } | null;
  } | null;
};

export function buildLiveScannerPayload(worker?: WorkerRow | null, nowMs = Date.now()): LiveScannerPayload {
  const receivedIso = worker?.received_at ? new Date(worker.received_at).toISOString() : null;
  const fresh = workerFresh(worker?.received_at ?? null, nowMs);
  const mt5Connected = Boolean(worker?.report?.mt5Connected === true);
  const workerOnline = Boolean(fresh && mt5Connected);
  const workerPair = normalizeBasePair(worker?.symbol);
  const market = worker?.report?.market ?? null;

  const targetPairs: Array<"XAUUSD" | "BTCUSD"> = ["XAUUSD", "BTCUSD"];

  const symbols: SymbolScanResult[] = targetPairs.map((pair) => {
    if (!worker) {
      return {
        pair,
        brokerSymbol: null,
        feedStatus: "WORKER_OFFLINE",
        signal: null,
        reason: "No MT5 worker is bound to this account yet. Connect your Exness MT5 worker to stream live market data.",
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
        rules: [
          { id: "feed", label: "Live MT5 Market Feed", passed: false, detail: "No worker configured" },
        ],
      };
    }

    if (workerPair !== pair) {
      return {
        pair,
        brokerSymbol: null,
        feedStatus: workerOnline ? "NO_FEED_FOR_SYMBOL" : "WORKER_OFFLINE",
        signal: null,
        reason: workerOnline
          ? `Connected MT5 worker is currently streaming ${worker.symbol}. Switch or add a ${pair} worker stream to scan ${pair} live.`
          : `MT5 worker is offline and currently bound to ${worker.symbol}. No live ${pair} feed.`,
        bid: null,
        ask: null,
        spreadPoints: null,
        ema9: null,
        ema21: null,
        rsi14: null,
        atr14: null,
        candleCount: 0,
        lastBarTime: null,
        observedAt: receivedIso,
        rules: [
          {
            id: "feed",
            label: `Live ${pair} MT5 Feed`,
            passed: false,
            detail: workerOnline ? `Worker bound to ${worker.symbol}` : "Worker offline",
          },
        ],
      };
    }

    if (!workerOnline || !market) {
      return {
        pair,
        brokerSymbol: worker.symbol,
        feedStatus: fresh ? "STALE_FEED" : "WORKER_OFFLINE",
        signal: null,
        reason: !fresh
          ? "Windows MT5 worker is offline (no report within 45s). Waiting for fresh live quotes and M1 candles."
          : "MT5 terminal is not connected or market snapshot is missing.",
        bid: null,
        ask: null,
        spreadPoints: null,
        ema9: null,
        ema21: null,
        rsi14: null,
        atr14: null,
        candleCount: market?.m1?.length ?? 0,
        lastBarTime: market?.m1?.length ? market.m1[market.m1.length - 1].time : null,
        observedAt: receivedIso,
        rules: [
          {
            id: "feed",
            label: `Live ${worker.symbol} MT5 Feed`,
            passed: false,
            detail: receivedIso ? `Last report at ${receivedIso}` : "No reports received yet",
          },
        ],
      };
    }

    const candles = Array.isArray(market.m1) ? market.m1 : [];
    const evalResult = evaluateDeterministicM1(candles, nowMs);
    const bid = isFiniteNum(market.bid) ? market.bid : null;
    const ask = isFiniteNum(market.ask) ? market.ask : null;
    const point = isFiniteNum(market.point) && market.point > 0 ? market.point : null;
    const spreadPoints = bid !== null && ask !== null && point !== null ? Math.round((ask - bid) / point) : null;

    return {
      pair,
      brokerSymbol: worker.symbol,
      feedStatus: evalResult.signal === "WAIT" ? "SCANNING_WAIT" : "LIVE_SIGNAL",
      signal: evalResult.signal,
      reason: evalResult.reason,
      bid,
      ask,
      spreadPoints,
      ema9: evalResult.ema9,
      ema21: evalResult.ema21,
      rsi14: evalResult.rsi14,
      atr14: evalResult.atr14,
      candleCount: candles.length,
      lastBarTime: evalResult.lastBarTime,
      observedAt: receivedIso,
      rules: evalResult.rules,
    };
  });

  return {
    engine: "deterministic-m1-scalper-v1",
    aiApiRequired: false,
    workerOnline,
    mt5Connected,
    accountLastFour: worker?.account_number ? worker.account_number.slice(-4) : null,
    server: worker?.server ?? null,
    activeSymbol: worker?.symbol ?? null,
    receivedAt: receivedIso,
    scannedAt: new Date(nowMs).toISOString(),
    symbols,
  };
}
