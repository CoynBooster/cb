export type MarketRegime =
  | "BREAKOUT_MOMENTUM"
  | "MEAN_REVERSION_RANGE"
  | "PAUSED_SPREAD_OR_SPIKE"
  | "PAUSED_SESSION";

export type SessionWindow =
  | "ASIAN"
  | "LONDON"
  | "LONDON_NEW_YORK_OVERLAP"
  | "NEW_YORK"
  | "OFF_HOURS";

/** Standard BabyPips.com 4 global Forex market sessions (UTC & SAST = UTC+2). */
export type BabyPipsSessionId = "SYDNEY" | "TOKYO" | "LONDON" | "NEW_YORK";

export interface BabyPipsSessionDef {
  id: BabyPipsSessionId;
  label: string;
  utcOpen: number;
  utcClose: number;
  sastLabel: string;
}

export const BABYPIPS_SESSIONS: BabyPipsSessionDef[] = [
  { id: "SYDNEY", label: "Sydney", utcOpen: 22, utcClose: 7, sastLabel: "00:00–09:00 SAST" },
  { id: "TOKYO", label: "Tokyo (Asia)", utcOpen: 0, utcClose: 9, sastLabel: "02:00–11:00 SAST" },
  { id: "LONDON", label: "London", utcOpen: 8, utcClose: 17, sastLabel: "10:00–19:00 SAST" },
  { id: "NEW_YORK", label: "New York", utcOpen: 13, utcClose: 22, sastLabel: "15:00–00:00 SAST" },
];

export const ALL_BABYPIPS_SESSION_IDS: BabyPipsSessionId[] = ["SYDNEY", "TOKYO", "LONDON", "NEW_YORK"];

export function getActiveBabyPipsSessions(timestampUtcMs: number): BabyPipsSessionId[] {
  const utcHour = new Date(timestampUtcMs).getUTCHours();
  return BABYPIPS_SESSIONS.filter((s) =>
    s.utcOpen < s.utcClose
      ? utcHour >= s.utcOpen && utcHour < s.utcClose
      : utcHour >= s.utcOpen || utcHour < s.utcClose,
  ).map((s) => s.id);
}

export interface RegimeInput {
  spreadPoints: number;
  maxSpreadPoints: number;
  atr: number;
  baselineAtr: number;
  adx: number;
  timestampUtcMs: number;
  enforceSessionWindow?: boolean;
  allowedSessions?: SessionWindow[];
  /** When true, trades 24 hours with no session window pause (still enforces spread & spike caps). */
  trade24Hours?: boolean;
  /** BabyPips.com sessions explicitly turned ON by the user when trade24Hours is false. */
  enabledBabyPipsSessions?: BabyPipsSessionId[];
  adxBreakoutThreshold?: number;
  maxVolatilitySpikeRatio?: number;
}

export interface RegimeDecision {
  regime: MarketRegime;
  allowNewEntries: boolean;
  recommendedStrategy: "MOMENTUM_CONTINUATION" | "MEAN_REVERSION_SWEEP" | "NONE";
  session: SessionWindow;
  utcHour: number;
  sastHour: number;
  volatilitySpikeRatio: number;
  reason: string;
}

export const DEFAULT_ALLOWED_SESSIONS: SessionWindow[] = [
  "LONDON",
  "LONDON_NEW_YORK_OVERLAP",
  "NEW_YORK",
];

/**
 * Maps UTC hour to trading session window (also computes SAST = UTC+2 for operator display).
 * - 00:00-06:59 UTC (02:00-08:59 SAST): ASIAN
 * - 07:00-11:59 UTC (09:00-13:59 SAST): LONDON
 * - 12:00-16:59 UTC (14:00-18:59 SAST): LONDON_NEW_YORK_OVERLAP
 * - 17:00-20:59 UTC (19:00-22:59 SAST): NEW_YORK
 * - 21:00-23:59 UTC (23:00-01:59 SAST): OFF_HOURS
 */
export function resolveSessionWindow(timestampUtcMs: number): {
  session: SessionWindow;
  utcHour: number;
  sastHour: number;
} {
  const date = new Date(timestampUtcMs);
  const utcHour = date.getUTCHours();
  const sastHour = (utcHour + 2) % 24;

  let session: SessionWindow = "OFF_HOURS";
  if (utcHour >= 0 && utcHour < 7) session = "ASIAN";
  else if (utcHour >= 7 && utcHour < 12) session = "LONDON";
  else if (utcHour >= 12 && utcHour < 17) session = "LONDON_NEW_YORK_OVERLAP";
  else if (utcHour >= 17 && utcHour < 21) session = "NEW_YORK";

  return { session, utcHour, sastHour };
}

/**
 * Fast deterministic Regime Gatekeeper (zero AI/LLM calls).
 * Blocks new entries on invalid metrics, wide spreads, volatility spikes, or blocked sessions.
 */
export function evaluateMarketRegime(input: RegimeInput): RegimeDecision {
  const { session, utcHour, sastHour } = resolveSessionWindow(input.timestampUtcMs);
  const adxThreshold = input.adxBreakoutThreshold ?? 25;
  const maxSpike = input.maxVolatilitySpikeRatio ?? 2.5;

  const validNumbers =
    Number.isFinite(input.spreadPoints) &&
    Number.isFinite(input.maxSpreadPoints) &&
    Number.isFinite(input.atr) &&
    Number.isFinite(input.baselineAtr) &&
    Number.isFinite(input.adx) &&
    input.spreadPoints >= 0 &&
    input.maxSpreadPoints > 0 &&
    input.atr > 0 &&
    input.baselineAtr > 0 &&
    input.adx >= 0;

  if (!validNumbers) {
    return {
      regime: "PAUSED_SPREAD_OR_SPIKE",
      allowNewEntries: false,
      recommendedStrategy: "NONE",
      session,
      utcHour,
      sastHour,
      volatilitySpikeRatio: 0,
      reason: "Invalid or missing spread, ATR, or ADX telemetry (fail-closed).",
    };
  }

  const volatilitySpikeRatio = Math.round((input.atr / input.baselineAtr) * 100) / 100;

  if (input.spreadPoints > input.maxSpreadPoints) {
    return {
      regime: "PAUSED_SPREAD_OR_SPIKE",
      allowNewEntries: false,
      recommendedStrategy: "NONE",
      session,
      utcHour,
      sastHour,
      volatilitySpikeRatio,
      reason: `Spread ${input.spreadPoints} pts exceeds cap ${input.maxSpreadPoints} pts.`,
    };
  }

  if (volatilitySpikeRatio > maxSpike) {
    return {
      regime: "PAUSED_SPREAD_OR_SPIKE",
      allowNewEntries: false,
      recommendedStrategy: "NONE",
      session,
      utcHour,
      sastHour,
      volatilitySpikeRatio,
      reason: `Volatility spike ${volatilitySpikeRatio}x exceeds ${maxSpike}x cap.`,
    };
  }

  if (input.enforceSessionWindow && !input.trade24Hours) {
    if (Array.isArray(input.enabledBabyPipsSessions)) {
      const openNow = getActiveBabyPipsSessions(input.timestampUtcMs);
      const anyAllowed = openNow.some((s) => input.enabledBabyPipsSessions!.includes(s));
      if (!anyAllowed) {
        const openText = openNow.length > 0 ? openNow.join(" / ") : "None";
        const selectedText =
          input.enabledBabyPipsSessions.length > 0
            ? input.enabledBabyPipsSessions.join(", ")
            : "None selected";
        return {
          regime: "PAUSED_SESSION",
          allowNewEntries: false,
          recommendedStrategy: "NONE",
          session,
          utcHour,
          sastHour,
          volatilitySpikeRatio,
          reason: `Open now (${String(sastHour).padStart(2, "0")}:00 SAST): ${openText}. Enabled sessions: ${selectedText}.`,
        };
      }
    } else {
      const allowed = input.allowedSessions ?? DEFAULT_ALLOWED_SESSIONS;
      if (!allowed.includes(session)) {
        return {
          regime: "PAUSED_SESSION",
          allowNewEntries: false,
          recommendedStrategy: "NONE",
          session,
          utcHour,
          sastHour,
          volatilitySpikeRatio,
          reason: `Session ${session} (${String(sastHour).padStart(2, "0")}:00 SAST) is outside allowed windows.`,
        };
      }
    }
  }

  if (input.adx >= adxThreshold) {
    return {
      regime: "BREAKOUT_MOMENTUM",
      allowNewEntries: true,
      recommendedStrategy: "MOMENTUM_CONTINUATION",
      session,
      utcHour,
      sastHour,
      volatilitySpikeRatio,
      reason: `Strong trend/breakout (ADX ${input.adx.toFixed(1)} >= ${adxThreshold}) — routing to Momentum Continuation.`,
    };
  }

  return {
    regime: "MEAN_REVERSION_RANGE",
    allowNewEntries: true,
    recommendedStrategy: "MEAN_REVERSION_SWEEP",
    session,
    utcHour,
    sastHour,
    volatilitySpikeRatio,
    reason: `Range regime (ADX ${input.adx.toFixed(1)} < ${adxThreshold}) — routing to Mean-Reversion / Liquidity Sweep.`,
  };
}
