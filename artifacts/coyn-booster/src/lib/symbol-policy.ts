import { z } from "zod";

/**
 * Weltrade FX Vol / FlipX demo symbol policy.
 *
 * Enforces owner instructions:
 * - Intended test families: FX Vol (e.g., FX Vol 20) and FlipX (e.g., FlipX 1, FlipX 2).
 * - Rejected families: SFX Vol, PainX, GainX, SwitchX, Crash, Boom, Spike.
 * - Never treat a stop-loss as a guaranteed maximum loss due to slippage risk.
 */

const REJECTED_PATTERNS: ReadonlyArray<{ pattern: RegExp; reason: string }> = [
  { pattern: /\bsfx\s*vol\b/i, reason: "Weltrade SFX Vol instruments are excluded by owner policy." },
  { pattern: /\bpain\s*x\b/i, reason: "PainX spike-style instruments are excluded by owner policy." },
  { pattern: /\bgain\s*x\b/i, reason: "GainX spike-style instruments are excluded by owner policy." },
  { pattern: /\bswitch\s*x\b/i, reason: "SwitchX spike-style instruments are excluded by owner policy." },
  { pattern: /\bcrash\b/i, reason: "Crash spike-style instruments are excluded by owner policy." },
  { pattern: /\bboom\b/i, reason: "Boom spike-style instruments are excluded by owner policy." },
  { pattern: /\bspike\b/i, reason: "Spike-style instruments are excluded by owner policy." },
];

const PREFERRED_TEST_FAMILIES: ReadonlyArray<{ family: "FX Vol" | "FlipX"; pattern: RegExp }> = [
  { family: "FX Vol", pattern: /^fx\s*vol\s*\d+(?:[._#-][a-z0-9]+)?$/i },
  { family: "FlipX", pattern: /^flip\s*x\s*\d+(?:[._#-][a-z0-9]+)?$/i },
];

export const SLIPPAGE_WARNING =
  "Stop-loss execution can slip worse than the requested price, especially on fast synthetic instruments. Never treat a stop-loss as a guaranteed maximum loss.";

export type SymbolPolicyResult = {
  symbol: string;
  allowedForAiTest: boolean;
  family: "FX Vol" | "FlipX" | "REJECTED" | "OTHER";
  reason: string;
  slippageWarning: string;
};

/** Evaluates a broker symbol name against the owner's FX Vol / FlipX test policy. */
export function evaluateSymbolPolicy(rawSymbol: string): SymbolPolicyResult {
  const symbol = rawSymbol.trim();
  if (!symbol || symbol.length > 48) {
    return {
      symbol,
      allowedForAiTest: false,
      family: "REJECTED",
      reason: "Symbol name is empty or exceeds maximum length.",
      slippageWarning: SLIPPAGE_WARNING,
    };
  }
  for (const rule of REJECTED_PATTERNS) {
    if (rule.pattern.test(symbol)) {
      return {
        symbol,
        allowedForAiTest: false,
        family: "REJECTED",
        reason: rule.reason,
        slippageWarning: SLIPPAGE_WARNING,
      };
    }
  }
  for (const candidate of PREFERRED_TEST_FAMILIES) {
    if (candidate.pattern.test(symbol)) {
      return {
        symbol,
        allowedForAiTest: true,
        family: candidate.family,
        reason: `Matches approved ${candidate.family} test family (must still be verified against connected broker symbol list and specs).`,
        slippageWarning: SLIPPAGE_WARNING,
      };
    }
  }
  return {
    symbol,
    allowedForAiTest: false,
    family: "OTHER",
    reason: "Not in the initial FX Vol / FlipX demo test set. Add only after explicit owner approval and broker verification.",
    slippageWarning: SLIPPAGE_WARNING,
  };
}

export const brokerDemoValidationSchema = z.object({
  requestedSymbol: z.string().min(1).max(48),
  brokerSymbols: z.array(z.string().min(1).max(48)).min(1),
  tradeable: z.boolean(),
  demoMode: z.boolean(),
  expectedServer: z.string().min(1).max(120),
  connectedServer: z.string().min(1).max(120),
  quoteTimeMs: z.number().finite().positive(),
  nowMs: z.number().finite().positive(),
  maxQuoteAgeMs: z.number().finite().positive().max(60_000).default(10_000),
  spreadPoints: z.number().finite().nonnegative(),
  maxSpreadPoints: z.number().finite().positive(),
  volume: z.number().finite().positive(),
  volumeMin: z.number().finite().positive(),
  volumeMax: z.number().finite().positive(),
  volumeStep: z.number().finite().positive(),
  freeMargin: z.number().finite().nonnegative(),
  requiredMargin: z.number().finite().nonnegative(),
}).strict();

export type BrokerDemoValidationResult = {
  ok: boolean;
  exactBrokerSymbol: string | null;
  blockers: string[];
  slippageWarning: string;
};

/**
 * Deterministic pre-order broker validation.
 * Separates AI decision-making from execution correctness.
 */
export function validateBrokerSymbolForAiDemo(raw: unknown): BrokerDemoValidationResult {
  const parsed = brokerDemoValidationSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      exactBrokerSymbol: null,
      blockers: ["Broker validation payload is incomplete or invalid."],
      slippageWarning: SLIPPAGE_WARNING,
    };
  }
  const input = parsed.data;
  const blockers: string[] = [];
  const policy = evaluateSymbolPolicy(input.requestedSymbol);
  if (!policy.allowedForAiTest) blockers.push(policy.reason);

  const exactBrokerSymbol =
    input.brokerSymbols.find((s) => s === input.requestedSymbol) ?? null;
  if (!exactBrokerSymbol) {
    blockers.push(`Exact broker symbol "${input.requestedSymbol}" was not found on the connected MT5 account.`);
  }
  if (!input.demoMode) blockers.push("Real-money trading is disabled; demo account verification is required.");
  if (input.connectedServer !== input.expectedServer) {
    blockers.push("Connected broker server does not match the selected configuration.");
  }
  if (!input.tradeable) blockers.push("Broker reports this symbol is not currently tradeable.");
  if (input.quoteTimeMs > input.nowMs + 1_000 || input.nowMs - input.quoteTimeMs > input.maxQuoteAgeMs) {
    blockers.push("Market quote is stale or future-dated.");
  }
  if (input.spreadPoints > input.maxSpreadPoints) {
    blockers.push(`Spread (${input.spreadPoints} pts) exceeds approved limit (${input.maxSpreadPoints} pts).`);
  }
  if (input.volume < input.volumeMin || input.volume > input.volumeMax) {
    blockers.push(`Volume (${input.volume}) is outside broker limits [${input.volumeMin}, ${input.volumeMax}].`);
  } else {
    const steps = (input.volume - input.volumeMin) / input.volumeStep;
    if (Math.abs(steps - Math.round(steps)) > 1e-6) {
      blockers.push(`Volume (${input.volume}) does not align with broker step (${input.volumeStep}).`);
    }
  }
  if (input.freeMargin < input.requiredMargin) {
    blockers.push("Insufficient free margin for the proposed volume.");
  }

  return {
    ok: blockers.length === 0,
    exactBrokerSymbol,
    blockers,
    slippageWarning: SLIPPAGE_WARNING,
  };
}

/**
 * Deterministic profit-target check:
 * A reached target pauses NEW entries only. It never forces riskier trades or reckless closes.
 */
export function isProfitTargetReached(input: {
  targetBalance: number | null | undefined;
  targetProfitUsd: number | null | undefined;
  startingBalance: number;
  currentEquity: number;
}): { reached: boolean; reason: string | null } {
  if (typeof input.targetBalance === "number" && Number.isFinite(input.targetBalance) && input.targetBalance > 0) {
    if (input.currentEquity >= input.targetBalance) {
      return { reached: true, reason: `Target balance (${input.targetBalance.toFixed(2)}) reached; new entries paused.` };
    }
  }
  if (typeof input.targetProfitUsd === "number" && Number.isFinite(input.targetProfitUsd) && input.targetProfitUsd > 0) {
    const net = input.currentEquity - input.startingBalance;
    if (net >= input.targetProfitUsd) {
      return { reached: true, reason: `Profit target (+${input.targetProfitUsd.toFixed(2)}) reached; new entries paused.` };
    }
  }
  return { reached: false, reason: null };
}
