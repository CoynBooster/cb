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

export interface StrategyVote {
  id: string;
  name: string;
  vote: -1 | 0 | 1;
  weight: number;
}

export interface PlaybookCouncilSummary {
  buyVotes: number;
  sellVotes: number;
  buyWeight: number;
  sellWeight: number;
  totalStrategies: number;
  activeBuyNames: string[];
  activeSellNames: string[];
  htfBias: StructureBias;
  votes: StrategyVote[];
}

export interface PlaybookDecision {
  side: "BUY" | "SELL";
  setupType: "LSD_SWEEP_ZONE" | "SND_PULSE_RETURN" | "EAGLE_REACTION" | "BOS_CHOCH_CONTINUATION" | "COUNCIL_CONFLUENCE";
  score: number;
  /** Exact structural invalidation boundary OUTSIDE the zone (SL sits beyond this + buffer, never inside). */
  zoneInvalidationPrice: number;
  htfBias: StructureBias;
  confluences: string[];
  council: PlaybookCouncilSummary;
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

function calcEma(values: number[], period: number): number {
  if (values.length === 0) return 0;
  const k = 2 / (period + 1);
  let ema = values[0];
  for (let i = 1; i < values.length; i++) ema = values[i] * k + ema * (1 - k);
  return ema;
}

function calcSma(values: number[], period: number): number {
  const slice = values.slice(-period);
  if (slice.length === 0) return 0;
  return slice.reduce((a, b) => a + b, 0) / slice.length;
}

function calcRsi(closes: number[], period = 14): number {
  if (closes.length < period + 1) return 50;
  let gains = 0;
  let losses = 0;
  for (let i = closes.length - period; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff > 0) gains += diff;
    else losses += -diff;
  }
  if (losses === 0) return 80;
  const rs = gains / losses;
  return 100 - 100 / (1 + rs);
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
 * Higher-Timeframe (M15) Market Structure Bias (BOS / CHoCH / Higher Highs & Higher Lows).
 */
export function evaluateHtfBias(htfCandles: PlaybookCandle[]): {
  bias: StructureBias;
  choch: "BULLISH_CHOCH" | "BEARISH_CHOCH" | null;
} {
  if (htfCandles.length < 10) return { bias: "RANGING", choch: null };
  const { highs, lows } = findSwings(htfCandles);
  const lastClose = htfCandles[htfCandles.length - 1].close;
  if (highs.length >= 2 && lows.length >= 2) {
    const h1 = highs[highs.length - 2].price;
    const h2 = highs[highs.length - 1].price;
    const l1 = lows[lows.length - 2].price;
    const l2 = lows[lows.length - 1].price;
    if (h2 > h1 && l2 > l1 && lastClose < l2) return { bias: "BEARISH", choch: "BEARISH_CHOCH" };
    if (h2 < h1 && l2 < l1 && lastClose > h2) return { bias: "BULLISH", choch: "BULLISH_CHOCH" };
    if (h2 > h1 && l2 >= l1) return { bias: "BULLISH", choch: null };
    if (l2 < l1 && h2 <= h1) return { bias: "BEARISH", choch: null };
  }
  const firstClose = htfCandles[Math.max(0, htfCandles.length - 10)].close;
  const atr = Math.max(calcAtr(htfCandles, 10), 1e-6);
  if (lastClose - firstClose > atr * 0.5) return { bias: "BULLISH", choch: null };
  if (firstClose - lastClose > atr * 0.5) return { bias: "BEARISH", choch: null };
  return { bias: "RANGING", choch: null };
}

/**
 * Detect Fresh Supply & Demand / Order Block Zones and Eagle Way Sensitive Zones on M5.
 */
export function detectM5Zones(m5Candles: PlaybookCandle[]): SupplyDemandZone[] {
  if (m5Candles.length < 12) return [];
  const atr = Math.max(calcAtr(m5Candles, 14), 1e-6);
  const zones: SupplyDemandZone[] = [];

  const start = Math.max(1, m5Candles.length - 36);
  const end = m5Candles.length - 3;

  for (let i = start; i < end; i++) {
    const base = m5Candles[i];
    const dep1 = m5Candles[i + 1];
    const dep2 = m5Candles[i + 2];

    const dropMove = base.low - Math.min(dep1.close, dep2.close);
    const rallyMove = Math.max(dep1.close, dep2.close) - base.high;

    if (dropMove >= atr * 1.1 && dep1.close < dep1.open) {
      const nearLine = Math.min(base.open, base.close);
      const farLine = Math.max(base.high, dep1.high);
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

    if (rallyMove >= atr * 1.1 && dep1.close > dep1.open) {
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

  return zones.slice(-12);
}

/**
 * 16-Strategy Independent Confluence Council (EazyXPro Strategy Playbook):
 * Every strategy evaluates independently (+1 BUY, -1 SELL, 0 NEUTRAL) and can receive
 * adaptive weights based on proven historical performance from Postgres.
 * Returns BOTH the full live council breakdown (for the /home scanner panel) AND a trade decision
 * whenever a clean confluence majority agrees (with SL placed strictly outside the zone boundary).
 */
export function evaluatePlaybookCouncil(input: {
  m1Candles: PlaybookCandle[];
  m5Candles: PlaybookCandle[];
  m15Candles: PlaybookCandle[];
  topDown?: TopDownSummary | null;
  isReEntry?: boolean;
  executionMode?: "standard_scalping" | "hft_tick";
  strategyWeights?: Record<string, number>;
}): { council: PlaybookCouncilSummary; decision: PlaybookDecision | null } {
  const {
    m1Candles,
    m5Candles: rawM5,
    m15Candles: rawM15,
    topDown = null,
    isReEntry = false,
    strategyWeights = {},
    executionMode = "standard_scalping",
  } = input;
  const emptyCouncil: PlaybookCouncilSummary = {
    buyVotes: 0,
    sellVotes: 0,
    buyWeight: 0,
    sellWeight: 0,
    totalStrategies: 22,
    activeBuyNames: [],
    activeSellNames: [],
    htfBias: "RANGING",
    votes: [],
  };
  if (m1Candles.length < 15) return { council: emptyCouncil, decision: null };

  const m5Candles = rawM5.length >= 12 ? rawM5 : m1Candles;
  const m15Candles = rawM15.length >= 10 ? rawM15 : m5Candles;

  const { bias: m15Bias, choch } = evaluateHtfBias(m15Candles);
  const htfBias: StructureBias =
    topDown && topDown.perTf.length >= 3 && topDown.overall !== "RANGING"
      ? topDown.overall
      : m15Bias;
  const zones = detectM5Zones(m5Candles);
  const m5Atr = Math.max(calcAtr(m5Candles, 14), 1e-6);
  const m1Atr = Math.max(calcAtr(m1Candles, 14), 1e-6);
  const m1Last = m1Candles[m1Candles.length - 1];
  const m1Prev = m1Candles[m1Candles.length - 2];
  const m1Prev2 = m1Candles[m1Candles.length - 3];
  const m5Last = m5Candles[m5Candles.length - 1];
  const m5Prev = m5Candles[m5Candles.length - 2];

  // Two-way spike / chop filter: abstain when the last 3 M1 candles whip both ways with tiny bodies
  const recent3M1 = m1Candles.slice(-3);
  const twoWayChop = recent3M1.every((c) => {
    const range = Math.max(c.high - c.low, 1e-9);
    const body = Math.abs(c.close - c.open);
    const upper = c.high - Math.max(c.open, c.close);
    const lower = Math.min(c.open, c.close) - c.low;
    return body < range * 0.2 && upper > m1Atr * 0.65 && lower > m1Atr * 0.65 && range > m1Atr * 1.4;
  });
  if (twoWayChop) return { council: { ...emptyCouncil, htfBias }, decision: null };

  const m1Closes = m1Candles.map((c) => c.close);
  const m5Closes = m5Candles.map((c) => c.close);
  const w = (id: string, base: number) => Math.max(0.5, Math.min(3.5, strategyWeights[id] ?? base));

  const votes: StrategyVote[] = [];
  const addVote = (id: string, name: string, vote: -1 | 0 | 1, baseWeight: number) => {
    votes.push({ id, name, vote, weight: w(id, baseWeight) });
  };

  // 1. Multi-Timeframe Structure (Top-Down W1→M15)
  addVote("M15_STRUCTURE", "HTF Structure", htfBias === "BULLISH" ? 1 : htfBias === "BEARISH" ? -1 : 0, 2.0);

  // 2. M5 BOS (Break of Structure)
  const m5RecentHigh = Math.max(...m5Candles.slice(-12, -2).map((c) => c.high));
  const m5RecentLow = Math.min(...m5Candles.slice(-12, -2).map((c) => c.low));
  addVote(
    "M5_BOS",
    "M5 BOS",
    m5Last.close > m5RecentHigh ? 1 : m5Last.close < m5RecentLow ? -1 : 0,
    1.5,
  );

  // 3. CHoCH (Change of Character)
  const topDownChoch = topDown?.perTf.find((t) => (t.tf === "4h" || t.tf === "1h" || t.tf === "30m") && t.choch)?.choch ?? null;
  const activeChoch = topDownChoch ?? choch;
  addVote(
    "M5_CHOCH",
    "CHoCH Shift",
    activeChoch === "BULLISH_CHOCH" ? 1 : activeChoch === "BEARISH_CHOCH" ? -1 : 0,
    1.5,
  );

  // 4. Fresh Supply & Demand Zone (SND) + HTF Zone Reaction
  const nearSupply = zones.find(
    (z) => z.type === "SUPPLY" && Math.max(m1Last.high, m1Prev.high, m5Last.high) >= z.nearLine - m5Atr * 0.25 && m1Last.close < z.farLine,
  );
  const nearDemand = zones.find(
    (z) => z.type === "DEMAND" && Math.min(m1Last.low, m1Prev.low, m5Last.low) <= z.nearLine + m5Atr * 0.25 && m1Last.close > z.farLine,
  );
  const htfSupplyHit = topDown?.zoneReaction?.type === "SUPPLY";
  const htfDemandHit = topDown?.zoneReaction?.type === "DEMAND";
  addVote(
    "SND_ZONE",
    "Supply & Demand",
    (nearDemand || htfDemandHit) && !nearSupply && !htfSupplyHit
      ? 1
      : (nearSupply || htfSupplyHit) && !nearDemand && !htfDemandHit
        ? -1
        : 0,
    2.0,
  );

  // 5. Institutional Order Block (OB)
  const freshObSupply = zones.find((z) => z.type === "SUPPLY" && z.label === "SND_OB" && z.fresh && Math.max(m1Last.high, m1Prev.high) >= z.nearLine - m5Atr * 0.2 && m1Last.close < z.farLine);
  const freshObDemand = zones.find((z) => z.type === "DEMAND" && z.label === "SND_OB" && z.fresh && Math.min(m1Last.low, m1Prev.low) <= z.nearLine + m5Atr * 0.2 && m1Last.close > z.farLine);
  addVote("ORDER_BLOCK", "Order Block", freshObDemand && !freshObSupply ? 1 : freshObSupply && !freshObDemand ? -1 : 0, 1.8);

  // 6. Fair Value Gap (FVG)
  let fvgVote: -1 | 0 | 1 = 0;
  for (let i = m5Candles.length - 6; i < m5Candles.length - 2; i++) {
    if (i < 1) continue;
    if (m5Candles[i + 2].low > m5Candles[i].high && m1Last.low <= m5Candles[i + 2].low && m1Last.close >= m5Candles[i].high) {
      fvgVote = 1;
    }
    if (m5Candles[i + 2].high < m5Candles[i].low && m1Last.high >= m5Candles[i + 2].high && m1Last.close <= m5Candles[i].low) {
      fvgVote = -1;
    }
  }
  addVote("FVG_GAP", "Fair Value Gap", fvgVote, 1.4);

  // 7. Liquidity Sweep & Reclaim
  const prev10High = Math.max(...m1Candles.slice(-12, -2).map((c) => c.high));
  const prev10Low = Math.min(...m1Candles.slice(-12, -2).map((c) => c.low));
  const sweptHighReclaim = Math.max(m1Last.high, m1Prev.high) > prev10High && m1Last.close < prev10High;
  const sweptLowReclaim = Math.min(m1Last.low, m1Prev.low) < prev10Low && m1Last.close > prev10Low;
  addVote("LSD_SWEEP", "Liquidity Sweep", sweptLowReclaim ? 1 : sweptHighReclaim ? -1 : 0, 2.2);

  // 8. Candle Range Raid (M5 range sweep + reclaim)
  const crtBull = m5Last.low < m5Prev.low && m5Last.close > m5Prev.low;
  const crtBear = m5Last.high > m5Prev.high && m5Last.close < m5Prev.high;
  addVote("CRT_RAID", "Candle Range Raid", crtBull && !crtBear ? 1 : crtBear && !crtBull ? -1 : 0, 1.6);

  // 9. Multi-Touch Sensitive Zone
  const eagleSupply = zones.find((z) => z.label === "EAGLE_ZONE" && z.type === "SUPPLY" && m1Last.high >= z.nearLine - m5Atr * 0.2 && m1Last.close < z.farLine);
  const eagleDemand = zones.find((z) => z.label === "EAGLE_ZONE" && z.type === "DEMAND" && m1Last.low <= z.nearLine + m5Atr * 0.2 && m1Last.close > z.farLine);
  addVote("EAGLE_ZONE", "Sensitive Zone", eagleDemand && !eagleSupply ? 1 : eagleSupply && !eagleDemand ? -1 : 0, 1.4);

  // 10. Candlestick Confirmation: Full-Range Engulfing, Inside-Bar Break, & 2x Rejection Wick
  const m1Body = Math.abs(m1Last.close - m1Last.open);
  const m1Range = Math.max(m1Last.high - m1Last.low, 1e-9);
  const m1UpperWick = m1Last.high - Math.max(m1Last.open, m1Last.close);
  const m1LowerWick = Math.min(m1Last.open, m1Last.close) - m1Last.low;
  const minBodyRef = Math.max(m1Body, m1Atr * 0.05);
  const bull2xWick = m1LowerWick >= minBodyRef * 2 && m1UpperWick <= Math.max(m1Body * 0.6, m1Atr * 0.15) && m1Last.close >= m1Last.open;
  const bear2xWick = m1UpperWick >= minBodyRef * 2 && m1LowerWick <= Math.max(m1Body * 0.6, m1Atr * 0.15) && m1Last.close <= m1Last.open;
  const bullRangeEngulf = m1Last.close > m1Last.open && m1Last.high >= m1Prev.high && m1Last.low <= m1Prev.low && m1Last.close > m1Prev.close;
  const bearRangeEngulf = m1Last.close < m1Last.open && m1Last.high >= m1Prev.high && m1Last.low <= m1Prev.low && m1Last.close < m1Prev.close;
  const isInsideBarPrev = m1Prev.high <= m1Prev2.high && m1Prev.low >= m1Prev2.low;
  const bullInsideBreak = isInsideBarPrev && m1Last.close > m1Prev.high && m1Last.close > m1Last.open;
  const bearInsideBreak = isInsideBarPrev && m1Last.close < m1Prev.low && m1Last.close < m1Last.open;
  const bullRej =
    bull2xWick ||
    bullRangeEngulf ||
    bullInsideBreak ||
    (m1Last.close > m1Last.open && (m1LowerWick >= m1Body * 0.9 || m1Last.close > m1Prev.high));
  const bearRej =
    bear2xWick ||
    bearRangeEngulf ||
    bearInsideBreak ||
    (m1Last.close < m1Last.open && (m1UpperWick >= m1Body * 0.9 || m1Last.close < m1Prev.low));

  // 11. Mechanical Pulse Entry Sequence: Zone -> Push Away (>=1.1x ATR) -> Return Inside Zone -> Closed Confirmation
  const prior10M1 = m1Candles.slice(-11, -1);
  const pulsePushUp = Boolean(
    nearDemand &&
      prior10M1.some((c) => c.high >= nearDemand.nearLine + m1Atr * 1.1) &&
      m1Last.low <= nearDemand.nearLine + m1Atr * 0.15 &&
      m1Last.close > nearDemand.farLine,
  );
  const pulsePushDown = Boolean(
    nearSupply &&
      prior10M1.some((c) => c.low <= nearSupply.nearLine - m1Atr * 1.1) &&
      m1Last.high >= nearSupply.nearLine - m1Atr * 0.15 &&
      m1Last.close < nearSupply.farLine,
  );
  const pulseBullConfirmed = pulsePushUp && (bullRej || sweptLowReclaim);
  const pulseBearConfirmed = pulsePushDown && (bearRej || sweptHighReclaim);
  addVote("PULSE_RETURN", "Pulse Return", pulseBullConfirmed && !pulseBearConfirmed ? 1 : pulseBearConfirmed && !pulseBullConfirmed ? -1 : 0, 1.8);

  // 12. S/R Break & Retest
  const srHigh = Math.max(...m1Candles.slice(-17, -2).map((c) => c.high));
  const srLow = Math.min(...m1Candles.slice(-17, -2).map((c) => c.low));
  const srBull = m1Last.close > srHigh - m1Atr * 0.25 && m1Last.close > m1Last.open && m1Last.low <= srHigh + m1Atr * 0.4;
  const srBear = m1Last.close < srLow + m1Atr * 0.25 && m1Last.close < m1Last.open && m1Last.high >= srLow - m1Atr * 0.4;
  addVote("SR_RETEST", "S/R Retest", srBull && !srBear ? 1 : srBear && !srBull ? -1 : 0, 1.3);

  // 13. Candlestick Confirmation Vote
  addVote("CANDLE_CONF", "Candle Confirmation", bullRej && !bearRej ? 1 : bearRej && !bullRej ? -1 : 0, 1.4);

  // 14. Body-to-Body Fibonacci 62–79% Optimal Trade Entry (OTE)
  const fibWindow = m5Candles.slice(-15);
  const legHighBody = Math.max(...fibWindow.map((c) => Math.max(c.open, c.close)));
  const legLowBody = Math.min(...fibWindow.map((c) => Math.min(c.open, c.close)));
  const legRange = Math.max(legHighBody - legLowBody, 1e-9);
  const posInLeg = (m1Last.close - legLowBody) / legRange; // 0 = low, 1 = high
  const fibBull = htfBias !== "BEARISH" && posInLeg >= 0.21 && posInLeg <= 0.382 && m1Last.close > m1Last.open;
  const fibBear = htfBias !== "BULLISH" && posInLeg >= 0.618 && posInLeg <= 0.79 && m1Last.close < m1Last.open;
  addVote("FIB_OTE", "Fib OTE Zone", fibBull ? 1 : fibBear ? -1 : 0, 1.3);

  // 15. EMA 9/21 + SMA 50 Confluence
  const ema9 = calcEma(m1Closes.slice(-25), 9);
  const ema21 = calcEma(m1Closes.slice(-35), 21);
  const sma50 = calcSma(m5Closes, Math.min(50, m5Closes.length));
  const emaBull = ema9 > ema21 && m1Last.close > ema9 && m1Last.close >= sma50;
  const emaBear = ema9 < ema21 && m1Last.close < ema9 && m1Last.close <= sma50;
  addVote("EMA_CONFLUENCE", "EMA 9/21 + SMA 50", emaBull ? 1 : emaBear ? -1 : 0, 1.4);

  // 16. RSI Momentum Alignment
  const rsiM1 = calcRsi(m1Closes, 14);
  const rsiBull = rsiM1 >= 52 && rsiM1 <= 72;
  const rsiBear = rsiM1 <= 48 && rsiM1 >= 28;
  addVote("RSI_MOMENTUM", "RSI Momentum", rsiBull ? 1 : rsiBear ? -1 : 0, 1.1);

  // 17. M1 Closed-Candle Momentum Trigger
  const m1TrigBull = m1Last.close > m1Last.open && m1Last.close > m1Prev.close && m5Last.close >= m5Last.open;
  const m1TrigBear = m1Last.close < m1Last.open && m1Last.close < m1Prev.close && m5Last.close <= m5Last.open;
  addVote("M1_TRIGGER", "M1 Trigger", m1TrigBull ? 1 : m1TrigBear ? -1 : 0, 1.2);

  // 18. Chart Patterns: Bull/Bear Flags, Rising/Falling Channels, Wedges & Symmetrical Triangles
  let patternVote: -1 | 0 | 1 = 0;
  if (m1Candles.length >= 16) {
    const ch = m1Candles.slice(-14, -2);
    const chFirstHalfHigh = Math.max(...ch.slice(0, 6).map((c) => c.high));
    const chSecondHalfHigh = Math.max(...ch.slice(6).map((c) => c.high));
    const chFirstHalfLow = Math.min(...ch.slice(0, 6).map((c) => c.low));
    const chSecondHalfLow = Math.min(...ch.slice(6).map((c) => c.low));
    const firstRange = Math.max(chFirstHalfHigh - chFirstHalfLow, 1e-9);
    const secondRange = Math.max(chSecondHalfHigh - chSecondHalfLow, 1e-9);
    const fallingChannelOrFlag = chSecondHalfHigh < chFirstHalfHigh && chSecondHalfLow < chFirstHalfLow;
    const risingChannelOrFlag = chSecondHalfHigh > chFirstHalfHigh && chSecondHalfLow > chFirstHalfLow;
    const triangleOrWedgeSqueeze =
      chSecondHalfHigh < chFirstHalfHigh &&
      chSecondHalfLow > chFirstHalfLow &&
      secondRange < firstRange * 0.8;
    if (
      (fallingChannelOrFlag || triangleOrWedgeSqueeze) &&
      m1Last.close > chSecondHalfHigh &&
      m1Last.close > m1Last.open &&
      m1Prev.low <= chSecondHalfHigh + m1Atr * 0.5
    ) {
      patternVote = 1;
    } else if (
      (risingChannelOrFlag || triangleOrWedgeSqueeze) &&
      m1Last.close < chSecondHalfLow &&
      m1Last.close < m1Last.open &&
      m1Prev.high >= chSecondHalfLow - m1Atr * 0.5
    ) {
      patternVote = -1;
    }
  }
  addVote("CHART_PATTERN", "Flag / Wedge / Triangle", patternVote, 1.9);

  // 19. Double-Top (M) / Double-Bottom (W) Second-Leg Rejection
  const m5Swings = findSwings(m5Candles);
  let mwVote: -1 | 0 | 1 = 0;
  if (m5Swings.lows.length >= 2) {
    const lA = m5Swings.lows[m5Swings.lows.length - 2];
    const lB = m5Swings.lows[m5Swings.lows.length - 1];
    if (Math.abs(lA.price - lB.price) <= m5Atr * 0.6 && m1Last.low <= Math.max(lA.price, lB.price) + m5Atr * 0.45 && bullRej) {
      mwVote = 1;
    }
  }
  if (mwVote === 0 && m5Swings.highs.length >= 2) {
    const hA = m5Swings.highs[m5Swings.highs.length - 2];
    const hB = m5Swings.highs[m5Swings.highs.length - 1];
    if (Math.abs(hA.price - hB.price) <= m5Atr * 0.6 && m1Last.high >= Math.min(hA.price, hB.price) - m5Atr * 0.45 && bearRej) {
      mwVote = -1;
    }
  }
  addVote("MW_PATTERN", "Double-Top/Bottom Rejection", mwVote, 1.6);

  // 20. Trendline Break & Retest / 3rd-Touch Bounce (M5 swing-high & swing-low trendlines)
  let trendlineVote: -1 | 0 | 1 = 0;
  const lastM5Idx = m5Candles.length - 1;
  if (m5Swings.highs.length >= 2) {
    const h1 = m5Swings.highs[m5Swings.highs.length - 2];
    const h2 = m5Swings.highs[m5Swings.highs.length - 1];
    if (h2.idx > h1.idx && h2.price < h1.price) {
      const slope = (h2.price - h1.price) / (h2.idx - h1.idx);
      const tlNow = h2.price + slope * (lastM5Idx - h2.idx);
      // Descending trendline broken upside & retested from above -> BUY
      if (m1Last.close > tlNow && m1Last.close > m1Last.open && Math.min(m1Last.low, m1Prev.low) <= tlNow + m5Atr * 0.45) {
        trendlineVote = 1;
      } else if (m1Last.high >= tlNow - m5Atr * 0.3 && m1Last.close < tlNow && bearRej) {
        // 3rd touch rejection off descending trendline -> SELL
        trendlineVote = -1;
      }
    }
  }
  if (trendlineVote === 0 && m5Swings.lows.length >= 2) {
    const l1 = m5Swings.lows[m5Swings.lows.length - 2];
    const l2 = m5Swings.lows[m5Swings.lows.length - 1];
    if (l2.idx > l1.idx && l2.price > l1.price) {
      const slope = (l2.price - l1.price) / (l2.idx - l1.idx);
      const tlNow = l2.price + slope * (lastM5Idx - l2.idx);
      // Ascending trendline broken downside & retested from below -> SELL
      if (m1Last.close < tlNow && m1Last.close < m1Last.open && Math.max(m1Last.high, m1Prev.high) >= tlNow - m5Atr * 0.45) {
        trendlineVote = -1;
      } else if (m1Last.low <= tlNow + m5Atr * 0.3 && m1Last.close > tlNow && bullRej) {
        // 3rd touch bounce off ascending trendline -> BUY
        trendlineVote = 1;
      }
    }
  }
  addVote("TRENDLINE_BR", "Trendline Break & Retest", trendlineVote, 1.9);

  // 21. Inverse Fair Value Gap (IFVG): disrespected FVG flipped into opposing support/resistance
  let ifvgVote: -1 | 0 | 1 = 0;
  for (let i = Math.max(0, m5Candles.length - 18); i < m5Candles.length - 4; i++) {
    const c0 = m5Candles[i];
    const c2 = m5Candles[i + 2];
    const after = m5Candles.slice(i + 3, -1);
    // Prior bearish FVG (c2.high < c0.low) closed decisively ABOVE c0.low -> Bullish IFVG on retest
    if (c2.high < c0.low && after.some((c) => c.close > c0.low)) {
      if (m1Last.low <= c0.low + m5Atr * 0.3 && m1Last.close >= c2.high && m1Last.close > m1Last.open) {
        ifvgVote = 1;
      }
    }
    // Prior bullish FVG (c2.low > c0.high) closed decisively BELOW c0.high -> Bearish IFVG on retest
    if (c2.low > c0.high && after.some((c) => c.close < c0.high)) {
      if (m1Last.high >= c0.high - m5Atr * 0.3 && m1Last.close <= c2.low && m1Last.close < m1Last.open) {
        ifvgVote = -1;
      }
    }
  }
  addVote("IFVG", "Inverse FVG (IFVG)", ifvgVote, 1.8);

  // 22. Sniper Pullback / Wick Entry Filter (rewards clean pullback/rejection at EMA9/zone, penalizes chasing)
  const distFromEma9 = Math.abs(m1Last.close - ema9);
  const sniperBuy =
    distFromEma9 <= m1Atr * 1.4 &&
    m1Last.close > m1Last.open &&
    (m1LowerWick >= m1Body * 0.45 || m1Last.low <= ema9 + m1Atr * 0.25);
  const sniperSell =
    distFromEma9 <= m1Atr * 1.4 &&
    m1Last.close < m1Last.open &&
    (m1UpperWick >= m1Body * 0.45 || m1Last.high >= ema9 - m1Atr * 0.25);
  addVote("SNIPER_ENTRY", "Sniper Pullback", sniperBuy ? 1 : sniperSell ? -1 : 0, 1.5);

  // 23. Liquidity Sniper (EMA 21/50 trend + 2-bar liquidity grab / strong body momentum + EMA 9 minimal-wick trigger)
  const ema50M1 = calcEma(m1Closes, Math.min(50, m1Closes.length));
  const ema21PrevM1 = calcEma(m1Closes.slice(0, -1), 21);
  const ema50PrevM1 = calcEma(m1Closes.slice(0, -1), Math.min(50, Math.max(2, m1Closes.length - 1)));
  const trend2150 =
    ema21 > ema50M1 && ema21PrevM1 > ema50PrevM1
      ? 1
      : ema21 < ema50M1 && ema21PrevM1 < ema50PrevM1
        ? -1
        : 0;
  const bullLiqGrab =
    m1Last.low < m1Prev.low &&
    m1Last.low < m1Prev2.low &&
    m1Last.close > m1Last.open &&
    m1Last.close > (m1Last.high + m1Last.low) / 2;
  const bearLiqGrab =
    m1Last.high > m1Prev.high &&
    m1Last.high > m1Prev2.high &&
    m1Last.close < m1Last.open &&
    m1Last.close < (m1Last.high + m1Last.low) / 2;
  const bullMomImpulse =
    m1Last.close > m1Last.open &&
    m1Body > m1Range * 0.58 &&
    ((m1Last.high > m1Prev.high && m1Last.high > m1Prev2.high) ||
      (m1Last.close > m1Prev.close && m1Prev.close > m1Prev2.close));
  const bearMomImpulse =
    m1Last.close < m1Last.open &&
    m1Body > m1Range * 0.58 &&
    ((m1Last.low < m1Prev.low && m1Last.low < m1Prev2.low) ||
      (m1Last.close < m1Prev.close && m1Prev.close < m1Prev2.close));
  const liqSniperBuy =
    m1Last.close > ema9 &&
    (m1Last.high - m1Last.close) <= Math.max(m1Body * 0.38, m1Atr * 0.15) &&
    ((bullLiqGrab && trend2150 >= 0) || (bullMomImpulse && trend2150 > 0));
  const liqSniperSell =
    m1Last.close < ema9 &&
    (m1Last.close - m1Last.low) <= Math.max(m1Body * 0.38, m1Atr * 0.15) &&
    ((bearLiqGrab && trend2150 <= 0) || (bearMomImpulse && trend2150 < 0));
  addVote("PHAROAH_SCALPER", "Liquidity Sniper", liqSniperBuy ? 1 : liqSniperSell ? -1 : 0, 2.2);

  // 24. Key Level Flip / Retest (M5 swing level tap + rejection)
  const recentKeySupport = m5Swings.lows.slice(-3);
  const recentKeyResistance = m5Swings.highs.slice(-3);
  const keyLevelBull =
    m1Last.close > m1Last.open &&
    recentKeySupport.some(
      (lv) => m1Last.low <= lv.price + m1Atr * 0.45 && m1Last.close >= lv.price - m1Atr * 0.15,
    );
  const keyLevelBear =
    m1Last.close < m1Last.open &&
    recentKeyResistance.some(
      (lv) => m1Last.high >= lv.price - m1Atr * 0.45 && m1Last.close <= lv.price + m1Atr * 0.15,
    );
  addVote("MSNR_KEY_LEVEL", "Key Level Sniper", keyLevelBull && !keyLevelBear ? 1 : keyLevelBear && !keyLevelBull ? -1 : 0, 1.8);

  // 25. Institutional Sweep + Zone Trigger
  const instSniperBuy =
    (sweptLowReclaim || bullLiqGrab) &&
    (Boolean(nearDemand) || keyLevelBull || m1Last.close > ema9) &&
    m1Last.close > m1Last.open &&
    m1Last.close > m1Prev.open;
  const instSniperSell =
    (sweptHighReclaim || bearLiqGrab) &&
    (Boolean(nearSupply) || keyLevelBear || m1Last.close < ema9) &&
    m1Last.close < m1Last.open &&
    m1Last.close < m1Prev.open;
  addVote("PABIFX_SNIPER", "Institutional Sniper", instSniperBuy && !instSniperSell ? 1 : instSniperSell && !instSniperBuy ? -1 : 0, 1.9);

  const buyList = votes.filter((v) => v.vote === 1);
  const sellList = votes.filter((v) => v.vote === -1);
  const buyWeight = buyList.reduce((acc, v) => acc + v.weight, 0);
  const sellWeight = sellList.reduce((acc, v) => acc + v.weight, 0);

  // Strict 5-family deduplication (BIAS, LOCATION, LIQUIDITY, TRIGGER, MOMENTUM) so one event never double-counts
  const FAMILY_MAP: Record<string, string> = {
    M15_STRUCTURE: "BIAS",
    M5_BOS: "BIAS",
    M5_CHOCH: "BIAS",
    SND_ZONE: "LOCATION",
    ORDER_BLOCK: "LOCATION",
    FVG_GAP: "LOCATION",
    IFVG: "LOCATION",
    EAGLE_ZONE: "LOCATION",
    MSNR_KEY_LEVEL: "LOCATION",
    LSD_SWEEP: "LIQUIDITY",
    CRT_RAID: "LIQUIDITY",
    PULSE_RETURN: "TRIGGER",
    SR_RETEST: "TRIGGER",
    TRENDLINE_BR: "TRIGGER",
    CANDLE_CONF: "TRIGGER",
    CHART_PATTERN: "TRIGGER",
    MW_PATTERN: "TRIGGER",
    PABIFX_SNIPER: "TRIGGER",
    PHAROAH_SCALPER: "TRIGGER",
    FIB_OTE: "MOMENTUM",
    EMA_CONFLUENCE: "MOMENTUM",
    RSI_MOMENTUM: "MOMENTUM",
    M1_TRIGGER: "MOMENTUM",
    SNIPER_ENTRY: "MOMENTUM",
  };
  const buyFamilies = new Set(buyList.map((v) => FAMILY_MAP[v.id] || v.id));
  const sellFamilies = new Set(sellList.map((v) => FAMILY_MAP[v.id] || v.id));
  const isOverextended = distFromEma9 > m1Atr * (executionMode === "hft_tick" ? 2.4 : 1.85);

  const council: PlaybookCouncilSummary = {
    buyVotes: buyList.length,
    sellVotes: sellList.length,
    buyWeight: Math.round(buyWeight * 10) / 10,
    sellWeight: Math.round(sellWeight * 10) / 10,
    totalStrategies: votes.length,
    activeBuyNames: buyList.map((v) => v.name),
    activeSellNames: sellList.map((v) => v.name),
    htfBias,
    votes,
  };

  // Active intraday trend filter: trade continuations with higher-timeframe structure by default
  const m5Ema21Now = calcEma(m5Closes.slice(-25), 21);
  const m5Ema21Prev = calcEma(m5Closes.slice(-28, -3), 21);
  const activeUptrend =
    htfBias === "BULLISH" || (m5Last.close > m5Ema21Now && m5Ema21Now > m5Ema21Prev);
  const activeDowntrend =
    htfBias === "BEARISH" || (m5Last.close < m5Ema21Now && m5Ema21Now < m5Ema21Prev);

  const buyIsCounterTrend = activeDowntrend && !activeUptrend;
  const sellIsCounterTrend = activeUptrend && !activeDowntrend;

  const isFastSniperMode = executionMode === "hft_tick";
  const topDownStrongBull = Boolean(topDown && topDown.perTf.length >= 3 && topDown.overall === "BULLISH");
  const topDownStrongBear = Boolean(topDown && topDown.perTf.length >= 3 && topDown.overall === "BEARISH");
  const minFamilies = isFastSniperMode ? 2 : 3;
  const buyMinFamilies = buyIsCounterTrend ? (isFastSniperMode ? 3 : 4) : topDownStrongBull ? 2 : minFamilies;
  const sellMinFamilies = sellIsCounterTrend ? (isFastSniperMode ? 3 : 4) : topDownStrongBear ? 2 : minFamilies;
  const buyReversalQualified = !buyIsCounterTrend || ((sweptLowReclaim || bullLiqGrab || keyLevelBull) && (Boolean(nearDemand) || activeChoch === "BULLISH_CHOCH" || instSniperBuy));
  const sellReversalQualified = !sellIsCounterTrend || ((sweptHighReclaim || bearLiqGrab || keyLevelBear) && (Boolean(nearSupply) || activeChoch === "BEARISH_CHOCH" || instSniperSell));

  // Re-entry discipline: require a fresh pullback/zone return, sweep reclaim, or BOS retest instead of chasing
  const buyReEntryReady = !isReEntry || pulseBullConfirmed || sniperBuy || sweptLowReclaim || srBull || keyLevelBull || htfDemandHit;
  const sellReEntryReady = !isReEntry || pulseBearConfirmed || sniperSell || sweptHighReclaim || srBear || keyLevelBear || htfSupplyHit;

  const styleLabel = htfBias !== "RANGING" && (m5Last.close > m5RecentHigh || m5Last.close < m5RecentLow) ? "Day-Trade" : "Scalp";

  // Honest separated scoring: 55-72 moderate, 73-84 strong, 85-95 A+ (never fake 98/100 on correlated indicators)
  const computeHonestScore = (familiesCount: number, rawCount: number, hasSniper: boolean, isCounter: boolean): number => {
    const base = 42 + familiesCount * 9 + Math.min(8, Math.floor(rawCount * 0.7)) + (hasSniper ? 5 : 0) - (isCounter ? 4 : 0);
    return Math.max(50, Math.min(95, base));
  };

  // HTF-Aligned Zone Sniper: when higher timeframes strongly agree (e.g. D1/H4/H1/M30/M15 bullish + H4/H1 demand)
  // and M1 prints a closed confirmation candle, do not let lagging M1 pullback oscillators block the entry.
  const m1BullConfirmed =
    m1Last.close > m1Last.open &&
    (bullRej || sweptLowReclaim || bullLiqGrab || m1Last.close > m1Prev.close || m1LowerWick >= m1Body * 0.4);
  const m1BearConfirmed =
    m1Last.close < m1Last.open &&
    (bearRej || sweptHighReclaim || bearLiqGrab || m1Last.close < m1Prev.close || m1UpperWick >= m1Body * 0.4);
  const htfZoneSniperBuy =
    topDownStrongBull &&
    !htfSupplyHit &&
    (htfDemandHit || Boolean(nearDemand) || keyLevelBull || (topDown?.score ?? 0) >= 0.45) &&
    m1BullConfirmed;
  const htfZoneSniperSell =
    topDownStrongBear &&
    !htfDemandHit &&
    (htfSupplyHit || Boolean(nearSupply) || keyLevelBear || (topDown?.score ?? 0) <= -0.45) &&
    m1BearConfirmed;

  // Pulse never triggers alone (must pair with at least one other independent family)
  const sniperBuyBoost = isFastSniperMode && (liqSniperBuy || instSniperBuy) && buyFamilies.size >= 2;
  const sniperSellBoost = isFastSniperMode && (liqSniperSell || instSniperSell) && sellFamilies.size >= 2;
  const buyMinVotes = isFastSniperMode || topDownStrongBull ? 2 : 3;
  const sellMinVotes = isFastSniperMode || topDownStrongBear ? 2 : 3;
  const minLead = isFastSniperMode ? 1 : 2;
  const minWeightEdge = isFastSniperMode ? 1.0 : 1.5;

  const standardBuyPass =
    (buyFamilies.size >= buyMinFamilies || sniperBuyBoost) &&
    buyList.length >= buyMinVotes &&
    buyList.length - sellList.length >= minLead &&
    buyWeight > sellWeight + minWeightEdge;
  const standardSellPass =
    (sellFamilies.size >= sellMinFamilies || sniperSellBoost) &&
    sellList.length >= sellMinVotes &&
    sellList.length - buyList.length >= minLead &&
    sellWeight > buyWeight + minWeightEdge;

  if (
    !isOverextended &&
    buyReversalQualified &&
    buyReEntryReady &&
    (standardBuyPass || htfZoneSniperBuy)
  ) {
    const score = computeHonestScore(
      Math.max(buyFamilies.size, htfZoneSniperBuy ? 3 : 0),
      Math.max(buyList.length, htfZoneSniperBuy ? 3 : 0),
      sniperBuy || liqSniperBuy || instSniperBuy || pulseBullConfirmed || htfZoneSniperBuy,
      buyIsCounterTrend,
    );
    const invPrice = Math.min(
      nearDemand ? nearDemand.farLine : Math.min(...m5Candles.slice(-6).map((c) => c.low)),
      m1Last.low,
      m1Prev.low,
    );
    const setupType = sweptLowReclaim || bullLiqGrab
      ? "LSD_SWEEP_ZONE"
      : pulseBullConfirmed || nearDemand || keyLevelBull || htfDemandHit
        ? "SND_PULSE_RETURN"
        : eagleDemand
          ? "EAGLE_REACTION"
          : "COUNCIL_CONFLUENCE";
    const confluences = buyList.map((v) => v.name);
    const kind = buyIsCounterTrend ? "A+ Reversal" : htfZoneSniperBuy && !standardBuyPass ? "HTF Zone Sniper" : `${styleLabel} Sniper`;
    return {
      council,
      decision: {
        side: "BUY",
        setupType,
        score,
        zoneInvalidationPrice: invPrice,
        htfBias,
        confluences,
        council,
        reason: `${kind} BUY (${buyFamilies.size}/5 families · ${buyList.length} signals: ${confluences.slice(0, 4).join(" + ")}, score ${score}/100).`,
      },
    };
  }

  if (
    !isOverextended &&
    sellReversalQualified &&
    sellReEntryReady &&
    (standardSellPass || htfZoneSniperSell)
  ) {
    const score = computeHonestScore(
      Math.max(sellFamilies.size, htfZoneSniperSell ? 3 : 0),
      Math.max(sellList.length, htfZoneSniperSell ? 3 : 0),
      sniperSell || liqSniperSell || instSniperSell || pulseBearConfirmed || htfZoneSniperSell,
      sellIsCounterTrend,
    );
    const invPrice = Math.max(
      nearSupply ? nearSupply.farLine : Math.max(...m5Candles.slice(-6).map((c) => c.high)),
      m1Last.high,
      m1Prev.high,
    );
    const setupType = sweptHighReclaim || bearLiqGrab
      ? "LSD_SWEEP_ZONE"
      : pulseBearConfirmed || nearSupply || keyLevelBear || htfSupplyHit
        ? "SND_PULSE_RETURN"
        : eagleSupply
          ? "EAGLE_REACTION"
          : "COUNCIL_CONFLUENCE";
    const confluences = sellList.map((v) => v.name);
    const kind = sellIsCounterTrend ? "A+ Reversal" : htfZoneSniperSell && !standardSellPass ? "HTF Zone Sniper" : `${styleLabel} Sniper`;
    return {
      council,
      decision: {
        side: "SELL",
        setupType,
        score,
        zoneInvalidationPrice: invPrice,
        htfBias,
        confluences,
        council,
        reason: `${kind} SELL (${sellFamilies.size}/5 families · ${sellList.length} signals: ${confluences.slice(0, 4).join(" + ")}, score ${score}/100).`,
      },
    };
  }

  return { council, decision: null };
}

/** Backwards-compatible wrapper */
export function evaluatePlaybookMtfSetup(input: {
  m1Candles: PlaybookCandle[];
  m5Candles: PlaybookCandle[];
  m15Candles: PlaybookCandle[];
  isReEntry?: boolean;
}): PlaybookDecision | null {
  return evaluatePlaybookCouncil(input).decision;
}

/* ------------------------------------------------------------------ */
/* Multi-timeframe top-down analysis (W1 > D1 > H4 > H1 > M30 > M15 > M5 > M1) */
/* ------------------------------------------------------------------ */
export type TopDownTf = "1w" | "1d" | "4h" | "1h" | "30m" | "15m" | "5m" | "1m";
export const TOP_DOWN_ORDER: TopDownTf[] = ["1w", "1d", "4h", "1h", "30m", "15m", "5m", "1m"];
const TOP_DOWN_LABEL: Record<TopDownTf, string> = {
  "1w": "W1", "1d": "D1", "4h": "H4", "1h": "H1", "30m": "M30", "15m": "M15", "5m": "M5", "1m": "M1",
};
const TOP_DOWN_WEIGHT: Record<TopDownTf, number> = {
  "1w": 1, "1d": 2, "4h": 3, "1h": 3, "30m": 2, "15m": 2, "5m": 1, "1m": 0.5,
};

export type TopDownSummary = {
  perTf: { tf: TopDownTf; label: string; bias: StructureBias; choch: "BULLISH_CHOCH" | "BEARISH_CHOCH" | null }[];
  overall: StructureBias;
  /** -1 (fully bearish) .. +1 (fully bullish) */
  score: number;
  zoneReaction: { type: "SUPPLY" | "DEMAND"; tf: TopDownTf; label: string } | null;
  line: string;
};

export function evaluateTopDownBias(
  candlesByTf: Partial<Record<TopDownTf, PlaybookCandle[]>>,
): TopDownSummary {
  const perTf: TopDownSummary["perTf"] = [];
  let weighted = 0;
  let totalWeight = 0;
  for (const tf of TOP_DOWN_ORDER) {
    const candles = candlesByTf[tf];
    if (!candles || candles.length < 10) continue;
    const { bias, choch } = evaluateHtfBias(candles);
    perTf.push({ tf, label: TOP_DOWN_LABEL[tf], bias, choch });
    const dir = bias === "BULLISH" ? 1 : bias === "BEARISH" ? -1 : 0;
    // A fresh CHoCH is the earliest sign of a turn: count it a little extra.
    const w = TOP_DOWN_WEIGHT[tf] * (choch ? 1.25 : 1);
    weighted += dir * w;
    totalWeight += w;
  }
  let zoneReaction: TopDownSummary["zoneReaction"] = null;
  for (const tf of ["4h", "1h", "30m"] as TopDownTf[]) {
    const candles = candlesByTf[tf];
    if (!candles || candles.length < 14) continue;
    const price = candles[candles.length - 1].close;
    const atr = Math.max(calcAtr(candles, 14), 1e-6);
    const zones = detectM5Zones(candles);
    const hit = zones.find((z) => {
      const lo = Math.min(z.nearLine, z.farLine) - atr * 0.25;
      const hi = Math.max(z.nearLine, z.farLine) + atr * 0.25;
      return price >= lo && price <= hi;
    });
    if (hit) {
      zoneReaction = { type: hit.type === "SUPPLY" ? "SUPPLY" : "DEMAND", tf, label: TOP_DOWN_LABEL[tf] };
      weighted += (hit.type === "SUPPLY" ? -1 : 1) * 2;
      totalWeight += 2;
      break;
    }
  }
  const score = totalWeight > 0 ? Math.max(-1, Math.min(1, weighted / totalWeight)) : 0;
  const overall: StructureBias = score >= 0.2 ? "BULLISH" : score <= -0.2 ? "BEARISH" : "RANGING";
  const arrow = (b: StructureBias) => (b === "BULLISH" ? "↑" : b === "BEARISH" ? "↓" : "↔");
  const chips = perTf.map((p) => `${p.label}${arrow(p.bias)}${p.choch ? "(CHoCH)" : ""}`).join(" ");
  const line = perTf.length
    ? `${chips} → ${overall}${zoneReaction ? ` · at ${zoneReaction.label} ${zoneReaction.type.toLowerCase()} zone` : ""}`
    : "Higher-timeframe data loading";
  return { perTf, overall, score, zoneReaction, line };
}

/** Returns a block reason if the trade fights the multi-timeframe picture, otherwise null. */
export function topDownBlockReason(side: "BUY" | "SELL", td: TopDownSummary | null): string | null {
  if (!td || td.perTf.length < 3) return null; // fail soft when HTF data is not available yet
  if (side === "BUY" && td.zoneReaction?.type === "SUPPLY") {
    return `Price is reacting from ${td.zoneReaction.label} supply; buys are paused.`;
  }
  if (side === "SELL" && td.zoneReaction?.type === "DEMAND") {
    return `Price is reacting from ${td.zoneReaction.label} demand; sells are paused.`;
  }
  if (side === "BUY" && td.overall === "BEARISH") return "Higher timeframes (H4/H1/D1) are bearish; buys are paused.";
  if (side === "SELL" && td.overall === "BULLISH") return "Higher timeframes (H4/H1/D1) are bullish; sells are paused.";
  return null;
}
