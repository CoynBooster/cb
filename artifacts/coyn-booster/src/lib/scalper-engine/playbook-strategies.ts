export interface PlaybookCandle {
  time: string | number;
  open: number;
  high: number;
  low: number;
  close: number;
}

export type StructureBias = "BULLISH" | "BEARISH" | "RANGING";

export interface SupplyDemandZone {
  type: "SUPPLY" | "DEMAND";
  nearLine: number;
  farLine: number;
  createdAtIndex: number;
  fresh: boolean;
  label: "SND_OB" | "EAGLE_ZONE";
}

export interface PlaybookDecision {
  side: "BUY" | "SELL";
  setupType: "LSD_SWEEP_ZONE" | "SND_PULSE_RETURN" | "EAGLE_REACTION" | "BOS_CHOCH_CONTINUATION";
  score: number;
  /** Exact structural invalidation boundary OUTSIDE the zone (SL sits beyond this + buffer, never inside). */
  zoneInvalidationPrice: number;
  htfBias: StructureBias;
  confluences: string[];
  reason: string;
}

function calcAtr(candles: PlaybookCandle[], period = 14): number {
  if (candles.length < 2) return 0;
  const start = Math.max(1, candles.length - period);
  let sum = 0;
  let n = 0;
  for (let i = start; i < candles.length; i++) {
    const c = candles[i];
    const prevClose = candles[i - 1].close;
    sum += Math.max(c.high - c.low, Math.abs(c.high - prevClose), Math.abs(c.low - prevClose));
    n += 1;
  }
  return n > 0 ? sum / n : 0;
}

/**
 * Non-repainting swing detection (requires 2 completed bars on each side).
 */
function findSwings(candles: PlaybookCandle[]): { highs: { idx: number; price: number }[]; lows: { idx: number; price: number }[] } {
  const highs: { idx: number; price: number }[] = [];
  const lows: { idx: number; price: number }[] = [];
  for (let i = 2; i < candles.length - 2; i++) {
    const h = candles[i].high;
    const l = candles[i].low;
    if (h > candles[i - 1].high && h >= candles[i - 2].high && h > candles[i + 1].high && h >= candles[i + 2].high) {
      highs.push({ idx: i, price: h });
    }
    if (l < candles[i - 1].low && l <= candles[i - 2].low && l < candles[i + 1].low && l <= candles[i + 2].low) {
      lows.push({ idx: i, price: l });
    }
  }
  return { highs, lows };
}

/**
 * Step 1: Higher-Timeframe (M15) Market Structure Bias (BOS / CHoCH / Higher Highs & Higher Lows).
 */
export function evaluateHtfBias(htfCandles: PlaybookCandle[]): {
  bias: StructureBias;
  choch: "BULLISH_CHOCH" | "BEARISH_CHOCH" | null;
} {
  if (htfCandles.length < 12) return { bias: "RANGING", choch: null };
  const { highs, lows } = findSwings(htfCandles);
  const lastClose = htfCandles[htfCandles.length - 1].close;
  if (highs.length >= 2 && lows.length >= 2) {
    const h1 = highs[highs.length - 2].price;
    const h2 = highs[highs.length - 1].price;
    const l1 = lows[lows.length - 2].price;
    const l2 = lows[lows.length - 1].price;
    // Detect Change of Character (CHoCH) first when protected swing is broken by candle close
    if (h2 > h1 && l2 > l1 && lastClose < l2) {
      return { bias: "BEARISH", choch: "BEARISH_CHOCH" };
    }
    if (h2 < h1 && l2 < l1 && lastClose > h2) {
      return { bias: "BULLISH", choch: "BULLISH_CHOCH" };
    }
    if (h2 > h1 && l2 >= l1) return { bias: "BULLISH", choch: null };
    if (l2 < l1 && h2 <= h1) return { bias: "BEARISH", choch: null };
  }
  const firstClose = htfCandles[Math.max(0, htfCandles.length - 12)].close;
  const atr = Math.max(calcAtr(htfCandles, 10), 1e-6);
  if (lastClose - firstClose > atr * 0.8) return { bias: "BULLISH", choch: null };
  if (firstClose - lastClose > atr * 0.8) return { bias: "BEARISH", choch: null };
  return { bias: "RANGING", choch: null };
}

/**
 * Step 2: Detect Fresh Supply & Demand / Order Block Zones and Eagle Way Sensitive Zones on M5.
 * Near line = base body edge, Far line = extreme wick (Stop Loss MUST sit outside Far Line).
 */
export function detectM5Zones(m5Candles: PlaybookCandle[]): SupplyDemandZone[] {
  if (m5Candles.length < 15) return [];
  const atr = Math.max(calcAtr(m5Candles, 14), 1e-6);
  const zones: SupplyDemandZone[] = [];

  // Look back up to 35 closed M5 bars (excluding the most recent 2 bars)
  const start = Math.max(1, m5Candles.length - 36);
  const end = m5Candles.length - 3;

  for (let i = start; i < end; i++) {
    const base = m5Candles[i];
    const dep1 = m5Candles[i + 1];
    const dep2 = m5Candles[i + 2];

    const dropMove = base.low - Math.min(dep1.close, dep2.close);
    const rallyMove = Math.max(dep1.close, dep2.close) - base.high;

    // Supply Zone / Bearish Order Block (Rally-Base-Drop or Drop-Base-Drop with strong departure)
    if (dropMove >= atr * 1.15 && dep1.close < dep1.open) {
      const nearLine = Math.min(base.open, base.close);
      const farLine = Math.max(base.high, dep1.high);
      // Verify zone hasn't been decisively invalidated by a close above farLine before the latest bar
      const broken = m5Candles.slice(i + 2, -1).some((c) => c.close > farLine);
      if (!broken) {
        zones.push({
          type: "SUPPLY",
          nearLine,
          farLine,
          createdAtIndex: i,
          fresh: !m5Candles.slice(i + 3, -2).some((c) => c.high >= nearLine),
          label: "SND_OB",
        });
      }
    }

    // Demand Zone / Bullish Order Block (Drop-Base-Rally or Rally-Base-Rally with strong departure)
    if (rallyMove >= atr * 1.15 && dep1.close > dep1.open) {
      const nearLine = Math.max(base.open, base.close);
      const farLine = Math.min(base.low, dep1.low);
      const broken = m5Candles.slice(i + 2, -1).some((c) => c.close < farLine);
      if (!broken) {
        zones.push({
          type: "DEMAND",
          nearLine,
          farLine,
          createdAtIndex: i,
          fresh: !m5Candles.slice(i + 3, -2).some((c) => c.low <= nearLine),
          label: "SND_OB",
        });
      }
    }
  }

  // Eagle Way multi-touch sensitive zone fallback from M5 swing clusters
  const { highs, lows } = findSwings(m5Candles.slice(0, -2));
  if (highs.length > 0) {
    const topSwing = highs[highs.length - 1];
    zones.push({
      type: "SUPPLY",
      nearLine: topSwing.price - atr * 0.45,
      farLine: topSwing.price,
      createdAtIndex: topSwing.idx,
      fresh: true,
      label: "EAGLE_ZONE",
    });
  }
  if (lows.length > 0) {
    const botSwing = lows[lows.length - 1];
    zones.push({
      type: "DEMAND",
      nearLine: botSwing.price + atr * 0.45,
      farLine: botSwing.price,
      createdAtIndex: botSwing.idx,
      fresh: true,
      label: "EAGLE_ZONE",
    });
  }

  return zones.slice(-10);
}

/**
 * Combined Multi-Timeframe Playbook Evaluator (EazyXPro Strategy Playbook):
 * - Uses M15 for HTF Market Structure Bias (BOS / CHoCH)
 * - Uses M5 for Supply & Demand Zones, Order Blocks, Eagle Way Zones, and LSD Liquidity Sweeps
 * - Uses M1 for crisp closed-candle entry timing (Pulse Return, Pin Bar / Range Engulfing, Structure Shift)
 * - Always returns `zoneInvalidationPrice` OUTSIDE the far line of the zone so SL is never inside the zone.
 */
export function evaluatePlaybookMtfSetup(input: {
  m1Candles: PlaybookCandle[];
  m5Candles: PlaybookCandle[];
  m15Candles: PlaybookCandle[];
  isReEntry?: boolean;
}): PlaybookDecision | null {
  const { m1Candles, m5Candles, m15Candles } = input;
  if (m1Candles.length < 15 || m5Candles.length < 15) return null;

  const { bias: htfBias, choch } = evaluateHtfBias(m15Candles.length >= 12 ? m15Candles : m5Candles);
  const zones = detectM5Zones(m5Candles);
  const m5Atr = Math.max(calcAtr(m5Candles, 14), 1e-6);
  const m1Last = m1Candles[m1Candles.length - 1];
  const m1Prev = m1Candles[m1Candles.length - 2];
  const m5Last = m5Candles[m5Candles.length - 1];
  const m5Prev = m5Candles[m5Candles.length - 2];

  const m1Range = Math.max(m1Last.high - m1Last.low, 1e-9);
  const m1Body = Math.abs(m1Last.close - m1Last.open);
  const m1UpperWick = m1Last.high - Math.max(m1Last.open, m1Last.close);
  const m1LowerWick = Math.min(m1Last.open, m1Last.close) - m1Last.low;

  const bearishRejectionM1 =
    m1Last.close < m1Last.open &&
    (m1UpperWick >= m1Body * 1.1 || (m1Last.high >= m1Prev.high && m1Last.low <= m1Prev.low) || m1Last.close < m1Prev.low);
  const bullishRejectionM1 =
    m1Last.close > m1Last.open &&
    (m1LowerWick >= m1Body * 1.1 || (m1Last.high >= m1Prev.high && m1Last.low <= m1Prev.low) || m1Last.close > m1Prev.high);

  const candidates: PlaybookDecision[] = [];

  // Check Supply Zones (SELL setups: LSD Liquidity Sweep into Supply + Close Below, or Pulse Return)
  for (const zone of zones.filter((z) => z.type === "SUPPLY")) {
    const wickedIntoSupply = Math.max(m1Last.high, m1Prev.high, m5Last.high) >= zone.nearLine - m5Atr * 0.15;
    const closedBelowFar = m1Last.close < zone.farLine && m1Last.close <= zone.nearLine + m5Atr * 0.25;
    const sweptLiquidity = Math.max(m1Last.high, m1Prev.high) > Math.max(...m1Candles.slice(-12, -2).map((c) => c.high));

    if (wickedIntoSupply && closedBelowFar && bearishRejectionM1) {
      const confluences: string[] = [];
      let score = 74;
      if (htfBias === "BEARISH") {
        score += 10;
        confluences.push("M15 Bearish Bias");
      }
      if (choch === "BEARISH_CHOCH") {
        score += 6;
        confluences.push("CHoCH");
      }
      if (zone.fresh) {
        score += 4;
        confluences.push("Fresh M5 Supply");
      } else {
        confluences.push(zone.label === "EAGLE_ZONE" ? "Eagle Resistance" : "M5 Supply");
      }
      if (sweptLiquidity) {
        score += 8;
        confluences.push("LSD Liquidity Sweep");
      }
      confluences.push("Pulse Return + Bearish Close");

      // Only trade counter-trend against bullish M15 if we have a full LSD sweep + fresh supply
      if (htfBias === "BULLISH" && !sweptLiquidity) continue;

      const invPrice = Math.max(zone.farLine, m1Last.high, m1Prev.high);
      candidates.push({
        side: "SELL",
        setupType: sweptLiquidity ? "LSD_SWEEP_ZONE" : zone.label === "EAGLE_ZONE" ? "EAGLE_REACTION" : "SND_PULSE_RETURN",
        score: Math.min(98, score),
        zoneInvalidationPrice: invPrice,
        htfBias,
        confluences,
        reason: `Playbook SELL (${confluences.join(" + ")}, score ${Math.min(98, score)}/100).`,
      });
    }
  }

  // Check Demand Zones (BUY setups: LSD Liquidity Sweep into Demand + Close Above, or Pulse Return)
  for (const zone of zones.filter((z) => z.type === "DEMAND")) {
    const wickedIntoDemand = Math.min(m1Last.low, m1Prev.low, m5Last.low) <= zone.nearLine + m5Atr * 0.15;
    const closedAboveFar = m1Last.close > zone.farLine && m1Last.close >= zone.nearLine - m5Atr * 0.25;
    const sweptLiquidity = Math.min(m1Last.low, m1Prev.low) < Math.min(...m1Candles.slice(-12, -2).map((c) => c.low));

    if (wickedIntoDemand && closedAboveFar && bullishRejectionM1) {
      const confluences: string[] = [];
      let score = 74;
      if (htfBias === "BULLISH") {
        score += 10;
        confluences.push("M15 Bullish Bias");
      }
      if (choch === "BULLISH_CHOCH") {
        score += 6;
        confluences.push("CHoCH");
      }
      if (zone.fresh) {
        score += 4;
        confluences.push("Fresh M5 Demand");
      } else {
        confluences.push(zone.label === "EAGLE_ZONE" ? "Eagle Support" : "M5 Demand");
      }
      if (sweptLiquidity) {
        score += 8;
        confluences.push("LSD Liquidity Sweep");
      }
      confluences.push("Pulse Return + Bullish Close");

      if (htfBias === "BEARISH" && !sweptLiquidity) continue;

      const invPrice = Math.min(zone.farLine, m1Last.low, m1Prev.low);
      candidates.push({
        side: "BUY",
        setupType: sweptLiquidity ? "LSD_SWEEP_ZONE" : zone.label === "EAGLE_ZONE" ? "EAGLE_REACTION" : "SND_PULSE_RETURN",
        score: Math.min(98, score),
        zoneInvalidationPrice: invPrice,
        htfBias,
        confluences,
        reason: `Playbook BUY (${confluences.join(" + ")}, score ${Math.min(98, score)}/100).`,
      });
    }
  }

  // BOS Continuation aligned with M15 HTF Bias + M5 momentum (initial entries only)
  if (!input.isReEntry && candidates.length === 0 && htfBias !== "RANGING") {
    const m1BodyRatio = m1Body / m1Range;
    if (htfBias === "BULLISH" && m5Last.close > m5Prev.open && m1Last.close > m1Prev.high && m1BodyRatio >= 0.45) {
      const recentSwingLow = Math.min(...m5Candles.slice(-5).map((c) => c.low));
      candidates.push({
        side: "BUY",
        setupType: "BOS_CHOCH_CONTINUATION",
        score: 82,
        zoneInvalidationPrice: recentSwingLow,
        htfBias,
        confluences: ["M15 Bullish BOS", "M5 Momentum", "M1 Close Break"],
        reason: `Playbook BUY (M15 Bullish BOS + M5 Momentum + M1 Close Break, score 82/100).`,
      });
    }
    if (htfBias === "BEARISH" && m5Last.close < m5Prev.open && m1Last.close < m1Prev.low && m1BodyRatio >= 0.45) {
      const recentSwingHigh = Math.max(...m5Candles.slice(-5).map((c) => c.high));
      candidates.push({
        side: "SELL",
        setupType: "BOS_CHOCH_CONTINUATION",
        score: 82,
        zoneInvalidationPrice: recentSwingHigh,
        htfBias,
        confluences: ["M15 Bearish BOS", "M5 Momentum", "M1 Close Break"],
        reason: `Playbook SELL (M15 Bearish BOS + M5 Momentum + M1 Close Break, score 82/100).`,
      });
    }
  }

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => b.score - a.score);
  return candidates[0];
}
