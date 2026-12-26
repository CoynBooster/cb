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
  isReEntry?: boolean;
  executionMode?: "standard_scalping" | "hft_tick";
  strategyWeights?: Record<string, number>;
}): { council: PlaybookCouncilSummary; decision: PlaybookDecision | null } {
  const { m1Candles, m5Candles: rawM5, m15Candles: rawM15, strategyWeights = {}, executionMode = "standard_scalping" } = input;
  const emptyCouncil: PlaybookCouncilSummary = {
    buyVotes: 0,
    sellVotes: 0,
    buyWeight: 0,
    sellWeight: 0,
    totalStrategies: 16,
    activeBuyNames: [],
    activeSellNames: [],
    htfBias: "RANGING",
    votes: [],
  };
  if (m1Candles.length < 15) return { council: emptyCouncil, decision: null };

  const m5Candles = rawM5.length >= 12 ? rawM5 : m1Candles;
  const m15Candles = rawM15.length >= 10 ? rawM15 : m5Candles;

  const { bias: htfBias, choch } = evaluateHtfBias(m15Candles);
  const zones = detectM5Zones(m5Candles);
  const m5Atr = Math.max(calcAtr(m5Candles, 14), 1e-6);
  const m1Atr = Math.max(calcAtr(m1Candles, 14), 1e-6);
  const m1Last = m1Candles[m1Candles.length - 1];
  const m1Prev = m1Candles[m1Candles.length - 2];
  const m5Last = m5Candles[m5Candles.length - 1];
  const m5Prev = m5Candles[m5Candles.length - 2];

  const m1Closes = m1Candles.map((c) => c.close);
  const m5Closes = m5Candles.map((c) => c.close);
  const w = (id: string, base: number) => Math.max(0.5, Math.min(3.5, strategyWeights[id] ?? base));

  const votes: StrategyVote[] = [];
  const addVote = (id: string, name: string, vote: -1 | 0 | 1, baseWeight: number) => {
    votes.push({ id, name, vote, weight: w(id, baseWeight) });
  };

  // 1. M15 HTF Structure
  addVote("M15_STRUCTURE", "M15 Structure", htfBias === "BULLISH" ? 1 : htfBias === "BEARISH" ? -1 : 0, 2.0);

  // 2. M5 BOS (Break of Structure)
  const m5RecentHigh = Math.max(...m5Candles.slice(-12, -2).map((c) => c.high));
  const m5RecentLow = Math.min(...m5Candles.slice(-12, -2).map((c) => c.low));
  addVote(
    "M5_BOS",
    "M5 BOS",
    m5Last.close > m5RecentHigh ? 1 : m5Last.close < m5RecentLow ? -1 : 0,
    1.5,
  );

  // 3. M5/M15 CHoCH (Change of Character)
  addVote(
    "M5_CHOCH",
    "CHoCH Shift",
    choch === "BULLISH_CHOCH" ? 1 : choch === "BEARISH_CHOCH" ? -1 : 0,
    1.5,
  );

  // 4. Fresh Supply & Demand Zone (SND)
  const nearSupply = zones.find(
    (z) => z.type === "SUPPLY" && Math.max(m1Last.high, m1Prev.high, m5Last.high) >= z.nearLine - m5Atr * 0.25 && m1Last.close < z.farLine,
  );
  const nearDemand = zones.find(
    (z) => z.type === "DEMAND" && Math.min(m1Last.low, m1Prev.low, m5Last.low) <= z.nearLine + m5Atr * 0.25 && m1Last.close > z.farLine,
  );
  addVote("SND_ZONE", "Supply & Demand", nearDemand && !nearSupply ? 1 : nearSupply && !nearDemand ? -1 : 0, 2.0);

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

  // 7. LSD Liquidity Sweep & Reclaim
  const prev10High = Math.max(...m1Candles.slice(-12, -2).map((c) => c.high));
  const prev10Low = Math.min(...m1Candles.slice(-12, -2).map((c) => c.low));
  const sweptHighReclaim = Math.max(m1Last.high, m1Prev.high) > prev10High && m1Last.close < prev10High;
  const sweptLowReclaim = Math.min(m1Last.low, m1Prev.low) < prev10Low && m1Last.close > prev10Low;
  addVote("LSD_SWEEP", "LSD Liq Sweep", sweptLowReclaim ? 1 : sweptHighReclaim ? -1 : 0, 2.2);

  // 8. CRT Candle Range Raid (M5 range sweep + reclaim)
  const crtBull = m5Last.low < m5Prev.low && m5Last.close > m5Prev.low;
  const crtBear = m5Last.high > m5Prev.high && m5Last.close < m5Prev.high;
  addVote("CRT_RAID", "CRT Range Raid", crtBull && !crtBear ? 1 : crtBear && !crtBull ? -1 : 0, 1.6);

  // 9. Eagle Way Sensitive Zone
  const eagleSupply = zones.find((z) => z.label === "EAGLE_ZONE" && z.type === "SUPPLY" && m1Last.high >= z.nearLine - m5Atr * 0.2 && m1Last.close < z.farLine);
  const eagleDemand = zones.find((z) => z.label === "EAGLE_ZONE" && z.type === "DEMAND" && m1Last.low <= z.nearLine + m5Atr * 0.2 && m1Last.close > z.farLine);
  addVote("EAGLE_ZONE", "Eagle Sensitive Zone", eagleDemand && !eagleSupply ? 1 : eagleSupply && !eagleDemand ? -1 : 0, 1.4);

  // 10. Pulse Entry (Zone return + rejection/engulfing)
  const m1Body = Math.abs(m1Last.close - m1Last.open);
  const m1UpperWick = m1Last.high - Math.max(m1Last.open, m1Last.close);
  const m1LowerWick = Math.min(m1Last.open, m1Last.close) - m1Last.low;
  const bullRej = m1Last.close > m1Last.open && (m1LowerWick >= m1Body * 0.9 || m1Last.close > m1Prev.high);
  const bearRej = m1Last.close < m1Last.open && (m1UpperWick >= m1Body * 0.9 || m1Last.close < m1Prev.low);
  addVote("PULSE_RETURN", "Pulse Return", nearDemand && bullRej ? 1 : nearSupply && bearRej ? -1 : 0, 1.6);

  // 11. S/R Break & Retest
  const srHigh = Math.max(...m1Candles.slice(-17, -2).map((c) => c.high));
  const srLow = Math.min(...m1Candles.slice(-17, -2).map((c) => c.low));
  const srBull = m1Last.close > srHigh - m1Atr * 0.25 && m1Last.close > m1Last.open && m1Last.low <= srHigh + m1Atr * 0.4;
  const srBear = m1Last.close < srLow + m1Atr * 0.25 && m1Last.close < m1Last.open && m1Last.high >= srLow - m1Atr * 0.4;
  addVote("SR_RETEST", "S/R Retest", srBull && !srBear ? 1 : srBear && !srBull ? -1 : 0, 1.3);

  // 12. Candlestick Engulfing / Rejection Confirmation
  addVote("CANDLE_CONF", "Candle Confirmation", bullRej && !bearRej ? 1 : bearRej && !bullRej ? -1 : 0, 1.3);

  // 13. Fibonacci 62–79% Optimal Trade Entry (OTE)
  const legHigh = Math.max(...m5Candles.slice(-15).map((c) => c.high));
  const legLow = Math.min(...m5Candles.slice(-15).map((c) => c.low));
  const legRange = Math.max(legHigh - legLow, 1e-9);
  const posInLeg = (m1Last.close - legLow) / legRange; // 0 = low, 1 = high
  const fibBull = htfBias !== "BEARISH" && posInLeg >= 0.18 && posInLeg <= 0.42 && m1Last.close > m1Last.open;
  const fibBear = htfBias !== "BULLISH" && posInLeg >= 0.58 && posInLeg <= 0.82 && m1Last.close < m1Last.open;
  addVote("FIB_OTE", "Fib OTE Zone", fibBull ? 1 : fibBear ? -1 : 0, 1.2);

  // 14. EMA 9/21 + SMA 50 Confluence
  const ema9 = calcEma(m1Closes.slice(-25), 9);
  const ema21 = calcEma(m1Closes.slice(-35), 21);
  const sma50 = calcSma(m5Closes, Math.min(50, m5Closes.length));
  const emaBull = ema9 > ema21 && m1Last.close > ema9 && m1Last.close >= sma50;
  const emaBear = ema9 < ema21 && m1Last.close < ema9 && m1Last.close <= sma50;
  addVote("EMA_CONFLUENCE", "EMA 9/21 + SMA 50", emaBull ? 1 : emaBear ? -1 : 0, 1.4);

  // 15. RSI Momentum Alignment
  const rsiM1 = calcRsi(m1Closes, 14);
  const rsiBull = rsiM1 >= 52 && rsiM1 <= 72;
  const rsiBear = rsiM1 <= 48 && rsiM1 >= 28;
  addVote("RSI_MOMENTUM", "RSI Momentum", rsiBull ? 1 : rsiBear ? -1 : 0, 1.1);

  // 16. M1 Closed-Candle Momentum Trigger
  const m1TrigBull = m1Last.close > m1Last.open && m1Last.close > m1Prev.close && m5Last.close >= m5Last.open;
  const m1TrigBear = m1Last.close < m1Last.open && m1Last.close < m1Prev.close && m5Last.close <= m5Last.open;
  addVote("M1_TRIGGER", "M1 Trigger", m1TrigBull ? 1 : m1TrigBear ? -1 : 0, 1.2);

  // 17. Chart Pattern: Bull/Bear Flag & Falling/Rising Channel Breakout + Retest
  let patternVote: -1 | 0 | 1 = 0;
  if (m1Candles.length >= 16) {
    const ch = m1Candles.slice(-14, -2);
    const chFirstHalfHigh = Math.max(...ch.slice(0, 6).map((c) => c.high));
    const chSecondHalfHigh = Math.max(...ch.slice(6).map((c) => c.high));
    const chFirstHalfLow = Math.min(...ch.slice(0, 6).map((c) => c.low));
    const chSecondHalfLow = Math.min(...ch.slice(6).map((c) => c.low));
    // Bull Flag / Falling Channel breakout + retest: lower highs & lower lows channel broken decisively upside
    const fallingChannel = chSecondHalfHigh < chFirstHalfHigh && chSecondHalfLow < chFirstHalfLow;
    if (fallingChannel && m1Last.close > chSecondHalfHigh && m1Last.close > m1Last.open && m1Prev.low <= chSecondHalfHigh + m1Atr * 0.5) {
      patternVote = 1;
    }
    // Bear Flag / Rising Channel breakdown + retest: higher highs & higher lows channel broken decisively downside
    const risingChannel = chSecondHalfHigh > chFirstHalfHigh && chSecondHalfLow > chFirstHalfLow;
    if (risingChannel && m1Last.close < chSecondHalfLow && m1Last.close < m1Last.open && m1Prev.high >= chSecondHalfLow - m1Atr * 0.5) {
      patternVote = -1;
    }
  }
  addVote("CHART_PATTERN", "Chart Pattern Breakout", patternVote, 1.8);

  // 18. Sniper Pullback / Wick Entry Filter (rewards clean pullback/rejection at EMA9/zone, penalizes chasing)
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

  // 19. Pharoah Scalper EA (EMA 21/50 trend + ICT 2-bar liquidity grab / 60% body momentum + EMA 9 minimal-wick sniper)
  const m1Prev2 = m1Candles[m1Candles.length - 3];
  const ema50M1 = calcEma(m1Closes, Math.min(50, m1Closes.length));
  const ema21PrevM1 = calcEma(m1Closes.slice(0, -1), 21);
  const ema50PrevM1 = calcEma(m1Closes.slice(0, -1), Math.min(50, Math.max(2, m1Closes.length - 1)));
  const pharoahTrend =
    ema21 > ema50M1 && ema21PrevM1 > ema50PrevM1
      ? 1
      : ema21 < ema50M1 && ema21PrevM1 < ema50PrevM1
        ? -1
        : 0;
  const m1Range = Math.max(m1Last.high - m1Last.low, 1e-9);
  const pharoahBullLiq =
    m1Last.low < m1Prev.low &&
    m1Last.low < m1Prev2.low &&
    m1Last.close > m1Last.open &&
    m1Last.close > (m1Last.high + m1Last.low) / 2;
  const pharoahBearLiq =
    m1Last.high > m1Prev.high &&
    m1Last.high > m1Prev2.high &&
    m1Last.close < m1Last.open &&
    m1Last.close < (m1Last.high + m1Last.low) / 2;
  const pharoahBullMom =
    m1Last.close > m1Last.open &&
    m1Body > m1Range * 0.58 &&
    ((m1Last.high > m1Prev.high && m1Last.high > m1Prev2.high) ||
      (m1Last.close > m1Prev.close && m1Prev.close > m1Prev2.close));
  const pharoahBearMom =
    m1Last.close < m1Last.open &&
    m1Body > m1Range * 0.58 &&
    ((m1Last.low < m1Prev.low && m1Last.low < m1Prev2.low) ||
      (m1Last.close < m1Prev.close && m1Prev.close < m1Prev2.close));
  const pharoahSniperBuy =
    m1Last.close > ema9 &&
    (m1Last.high - m1Last.close) <= Math.max(m1Body * 0.38, m1Atr * 0.15) &&
    ((pharoahBullLiq && pharoahTrend >= 0) || (pharoahBullMom && pharoahTrend > 0));
  const pharoahSniperSell =
    m1Last.close < ema9 &&
    (m1Last.close - m1Last.low) <= Math.max(m1Body * 0.38, m1Atr * 0.15) &&
    ((pharoahBearLiq && pharoahTrend <= 0) || (pharoahBearMom && pharoahTrend < 0));
  addVote("PHAROAH_SCALPER", "Pharoah Scalper Sniper", pharoahSniperBuy ? 1 : pharoahSniperSell ? -1 : 0, 2.2);

  // 20. Alchemist MSNR (Malaysian Support & Resistance: fresh M5 A/V key level tap + flip/rejection)
  const m5Swings = findSwings(m5Candles);
  const recentMsnrSupport = m5Swings.lows.slice(-3);
  const recentMsnrResistance = m5Swings.highs.slice(-3);
  const msnrBull =
    m1Last.close > m1Last.open &&
    recentMsnrSupport.some(
      (lv) => m1Last.low <= lv.price + m1Atr * 0.45 && m1Last.close >= lv.price - m1Atr * 0.15,
    );
  const msnrBear =
    m1Last.close < m1Last.open &&
    recentMsnrResistance.some(
      (lv) => m1Last.high >= lv.price - m1Atr * 0.45 && m1Last.close <= lv.price + m1Atr * 0.15,
    );
  addVote("MSNR_KEY_LEVEL", "MSNR Key Level", msnrBull && !msnrBear ? 1 : msnrBear && !msnrBull ? -1 : 0, 1.8);

  // 21. PabiFX Institutional Sniper (Liquidity sweep + BOS/Zone reaction + decisive M1 momentum close)
  const pabiBuy =
    (sweptLowReclaim || pharoahBullLiq) &&
    (Boolean(nearDemand) || msnrBull || m1Last.close > ema9) &&
    m1Last.close > m1Last.open &&
    m1Last.close > m1Prev.open;
  const pabiSell =
    (sweptHighReclaim || pharoahBearLiq) &&
    (Boolean(nearSupply) || msnrBear || m1Last.close < ema9) &&
    m1Last.close < m1Last.open &&
    m1Last.close < m1Prev.open;
  addVote("PABIFX_SNIPER", "PabiFX Sniper", pabiBuy && !pabiSell ? 1 : pabiSell && !pabiBuy ? -1 : 0, 1.9);

  const buyList = votes.filter((v) => v.vote === 1);
  const sellList = votes.filter((v) => v.vote === -1);
  const buyWeight = buyList.reduce((acc, v) => acc + v.weight, 0);
  const sellWeight = sellList.reduce((acc, v) => acc + v.weight, 0);

  // Deduplicate correlated indicators into 5 independent confirmation families so weak setups cannot hit 98/100
  const FAMILY_MAP: Record<string, string> = {
    M15_HTF_BIAS: "STRUCTURE",
    M5_BOS: "STRUCTURE",
    M5_CHOCH: "STRUCTURE",
    SND_ZONE: "ZONE",
    ORDER_BLOCK: "ZONE",
    FVG_GAP: "ZONE",
    LSD_SWEEP: "ZONE",
    CRT_RAID: "ZONE",
    EAGLE_ZONE: "ZONE",
    MSNR_KEY_LEVEL: "ZONE",
    PULSE_RETURN: "ACTION",
    SR_RETEST: "ACTION",
    CANDLE_CONF: "ACTION",
    CHART_PATTERN: "ACTION",
    PABIFX_SNIPER: "ACTION",
    FIB_OTE: "MOMENTUM",
    EMA_CONFLUENCE: "MOMENTUM",
    RSI_MOMENTUM: "MOMENTUM",
    RSI_ALIGN: "MOMENTUM",
    M1_TRIGGER: "MOMENTUM",
    SNIPER_ENTRY: "SNIPER",
    PHAROAH_SCALPER: "SNIPER",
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

  // Active intraday trend filter: trade CONTINUATIONS with M15 structure by default;
  // only allow counter-trend reversals on clearly confirmed liquidity sweep + CHoCH + fresh zone
  const m5Ema21Now = calcEma(m5Closes.slice(-25), 21);
  const m5Ema21Prev = calcEma(m5Closes.slice(-28, -3), 21);
  const activeUptrend =
    htfBias === "BULLISH" || (m5Last.close > m5Ema21Now && m5Ema21Now > m5Ema21Prev);
  const activeDowntrend =
    htfBias === "BEARISH" || (m5Last.close < m5Ema21Now && m5Ema21Now < m5Ema21Prev);

  const buyIsCounterTrend = activeDowntrend && !activeUptrend;
  const sellIsCounterTrend = activeUptrend && !activeDowntrend;

  const isFastSniperMode = executionMode === "hft_tick";
  const minFamilies = isFastSniperMode ? 2 : 3;
  const buyMinFamilies = buyIsCounterTrend ? (isFastSniperMode ? 3 : 4) : minFamilies;
  const sellMinFamilies = sellIsCounterTrend ? (isFastSniperMode ? 3 : 4) : minFamilies;
  const buyReversalQualified = !buyIsCounterTrend || ((sweptLowReclaim || pharoahBullLiq || msnrBull) && (Boolean(nearDemand) || choch === "BULLISH_CHOCH" || pabiBuy));
  const sellReversalQualified = !sellIsCounterTrend || ((sweptHighReclaim || pharoahBearLiq || msnrBear) && (Boolean(nearSupply) || choch === "BEARISH_CHOCH" || pabiSell));
  const styleLabel = htfBias !== "RANGING" && (m5Last.close > m5RecentHigh || m5Last.close < m5RecentLow) ? "Day-Trade" : "Scalp";

  // Honest separated scoring: 55-72 moderate, 73-84 strong, 85-95 A+ (never fake 98/100 on correlated indicators)
  const computeHonestScore = (familiesCount: number, rawCount: number, hasSniper: boolean, isCounter: boolean): number => {
    const base = 42 + familiesCount * 9 + Math.min(8, Math.floor(rawCount * 0.7)) + (hasSniper ? 5 : 0) - (isCounter ? 4 : 0);
    return Math.max(50, Math.min(95, base));
  };

  const sniperBuyBoost = isFastSniperMode && (pharoahSniperBuy || pabiBuy);
  const sniperSellBoost = isFastSniperMode && (pharoahSniperSell || pabiSell);
  const minVotes = isFastSniperMode ? 2 : 3;
  const minLead = isFastSniperMode ? 1 : 2;
  const minWeightEdge = isFastSniperMode ? 1.0 : 1.5;

  if (
    !isOverextended &&
    buyReversalQualified &&
    (buyFamilies.size >= buyMinFamilies || sniperBuyBoost) &&
    buyList.length >= minVotes &&
    buyList.length - sellList.length >= minLead &&
    buyWeight > sellWeight + minWeightEdge
  ) {
    const score = computeHonestScore(buyFamilies.size, buyList.length, sniperBuy || pharoahSniperBuy || pabiBuy, buyIsCounterTrend);
    const invPrice = Math.min(
      nearDemand ? nearDemand.farLine : Math.min(...m5Candles.slice(-6).map((c) => c.low)),
      m1Last.low,
      m1Prev.low,
    );
    const setupType = sweptLowReclaim || pharoahBullLiq
      ? "LSD_SWEEP_ZONE"
      : nearDemand || msnrBull
        ? "SND_PULSE_RETURN"
        : eagleDemand
          ? "EAGLE_REACTION"
          : "COUNCIL_CONFLUENCE";
    const confluences = buyList.map((v) => v.name);
    const kind = buyIsCounterTrend ? "A+ Reversal" : `${styleLabel} Sniper`;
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
    (sellFamilies.size >= sellMinFamilies || sniperSellBoost) &&
    sellList.length >= minVotes &&
    sellList.length - buyList.length >= minLead &&
    sellWeight > buyWeight + minWeightEdge
  ) {
    const score = computeHonestScore(sellFamilies.size, sellList.length, sniperSell || pharoahSniperSell || pabiSell, sellIsCounterTrend);
    const invPrice = Math.max(
      nearSupply ? nearSupply.farLine : Math.max(...m5Candles.slice(-6).map((c) => c.high)),
      m1Last.high,
      m1Prev.high,
    );
    const setupType = sweptHighReclaim || pharoahBearLiq
      ? "LSD_SWEEP_ZONE"
      : nearSupply || msnrBear
        ? "SND_PULSE_RETURN"
        : eagleSupply
          ? "EAGLE_REACTION"
          : "COUNCIL_CONFLUENCE";
    const confluences = sellList.map((v) => v.name);
    const kind = sellIsCounterTrend ? "A+ Reversal" : `${styleLabel} Sniper`;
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
        reason: `${kind} SELL (${sellList.length}/${votes.length} strategies: ${confluences.slice(0, 5).join(" + ")}, score ${score}/100).`,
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
