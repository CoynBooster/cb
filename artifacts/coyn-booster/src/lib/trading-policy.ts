import { z } from "zod";

export const riskPolicySchema = z.object({
  lotSize: z.number().finite().min(0.01).max(1),
  riskPercent: z.number().finite().min(0.1).max(2),
  maxPositions: z.number().int().min(1).max(5),
  dailyLossPercent: z.number().finite().min(0.1).max(5),
  weeklyLossPercent: z.number().finite().min(0.1).max(10),
  maxDrawdownPercent: z.number().finite().min(0.1).max(15),
  maxConsecutiveLosses: z.number().int().min(1).max(10),
  maxSpreadPoints: z.number().finite().positive().max(1000),
  maxSlippagePoints: z.number().finite().nonnegative().max(100),
  cooldownSeconds: z.number().int().min(5).max(86400),
  agreementPercent: z.number().finite().min(60).max(100),
  minVotes: z.number().int().min(1).max(5),
});
export type RiskPolicy = z.infer<typeof riskPolicySchema>;
export const defaultRiskPolicy: RiskPolicy = {
  lotSize: 0.01, riskPercent: 0.5, maxPositions: 1, dailyLossPercent: 2,
  weeklyLossPercent: 5, maxDrawdownPercent: 8, maxConsecutiveLosses: 3,
  maxSpreadPoints: 30, maxSlippagePoints: 10, cooldownSeconds: 60,
  agreementPercent: 75, minVotes: 2,
};
const voteSchema = z.object({
  provider: z.string().trim().min(1).max(80),
  signal: z.enum(["BUY", "SELL", "WAIT"]),
  symbol: z.string().min(1).max(32),
  observedAt: z.number().finite(),
  confidence: z.number().finite().min(0).max(1),
  reason: z.string().trim().min(1).max(1000),
}).strict();

// Pure, simulation-only preflight. This function does not authenticate accounts,
// call AI providers or place orders. A production executor must enforce these
// checks against its own fresh, broker-verified data, not browser-supplied state.
export function evaluateTradingPreflight(input: {
  policy: RiskPolicy; votes: unknown[]; symbol: string; now: number;
  connected: boolean; demo: boolean; explicitlyActivated: boolean; emergencyStop: boolean;
  tickAt: number; spreadPoints: number; slippagePoints: number;
  dailyLossPercent: number; weeklyLossPercent: number; drawdownPercent: number;
  consecutiveLosses: number; openPositions: number; lastOrderAt: number | null;
  sessionAllowed: boolean; newsSafe: boolean | null;
}) {
  const reasons: string[] = [];
  const policy = riskPolicySchema.safeParse(input.policy);
  if (!policy.success) return { accepted: false, signal: "WAIT" as const, reasons: ["Risk policy is invalid."], agreement: 0 };
  const p = policy.data;
  const numbers = [input.now, input.tickAt, input.spreadPoints, input.slippagePoints, input.dailyLossPercent, input.weeklyLossPercent, input.drawdownPercent, input.consecutiveLosses, input.openPositions];
  if (!numbers.every(Number.isFinite) || numbers.some((n) => n < 0)) reasons.push("Market or risk data is invalid.");
  if (!input.connected) reasons.push("A verified account connection is required.");
  if (!input.demo) reasons.push("Real-money automation is disabled.");
  if (!input.explicitlyActivated) reasons.push("Explicit demo activation is required.");
  if (input.emergencyStop) reasons.push("Emergency stop is active.");
  if (input.tickAt > input.now || input.now - input.tickAt > 5000) reasons.push("Market tick is stale or future-dated.");
  if (input.spreadPoints > p.maxSpreadPoints) reasons.push("Spread limit exceeded.");
  if (input.slippagePoints > p.maxSlippagePoints) reasons.push("Slippage limit exceeded.");
  if (input.dailyLossPercent >= p.dailyLossPercent) reasons.push("Daily loss limit reached.");
  if (input.weeklyLossPercent >= p.weeklyLossPercent) reasons.push("Weekly loss limit reached.");
  if (input.drawdownPercent >= p.maxDrawdownPercent) reasons.push("Drawdown limit reached.");
  if (input.consecutiveLosses >= p.maxConsecutiveLosses) reasons.push("Consecutive-loss limit reached.");
  if (!Number.isInteger(input.openPositions) || input.openPositions >= p.maxPositions) reasons.push("Position limit reached or invalid.");
  if (input.lastOrderAt !== null && (!Number.isFinite(input.lastOrderAt) || input.lastOrderAt > input.now || input.now - input.lastOrderAt < p.cooldownSeconds * 1000)) reasons.push("Trade cooldown is active or invalid.");
  if (!input.sessionAllowed) reasons.push("Outside the permitted trading session.");
  if (input.newsSafe !== true) reasons.push("News protection has not confirmed a safe window.");
  const votes = input.votes.map((vote) => voteSchema.safeParse(vote));
  if (!votes.length || votes.some((vote) => !vote.success)) reasons.push("AI votes are missing or malformed.");
  const valid = votes.flatMap((vote) => vote.success ? [vote.data] : []);
  if (new Set(valid.map((vote) => vote.provider.toLowerCase())).size !== valid.length) reasons.push("Duplicate provider votes are not permitted.");
  if (valid.some((vote) => vote.symbol !== input.symbol || vote.observedAt > input.now || input.now - vote.observedAt > 30000)) reasons.push("AI votes are stale or do not match the symbol.");
  if (valid.length < p.minVotes) reasons.push("Not enough independent AI provider votes.");
  const buy = valid.filter((v) => v.signal === "BUY" && v.confidence >= 0.7).length;
  const sell = valid.filter((v) => v.signal === "SELL" && v.confidence >= 0.7).length;
  const agreement = valid.length ? Math.max(buy, sell) / valid.length * 100 : 0;
  const signal = buy > sell ? "BUY" : sell > buy ? "SELL" : "WAIT";
  if (signal === "WAIT" || agreement < p.agreementPercent) reasons.push("AI agreement threshold was not met.");
  return { accepted: reasons.length === 0, signal: reasons.length ? "WAIT" as const : signal, reasons, agreement };
}

export function riskSizedVolume(input: { equity: number; riskPercent: number; stopDistance: number; tickSize: number; tickValue: number; volumeMin: number; volumeMax: number; volumeStep: number }): number | null {
  if (!Object.values(input).every((n) => Number.isFinite(n) && n > 0) || input.riskPercent > 2 || input.volumeMin > input.volumeMax) return null;
  const moneyAtRisk = input.equity * input.riskPercent / 100;
  const lossPerLot = input.stopDistance / input.tickSize * input.tickValue;
  const raw = Math.min(input.volumeMax, moneyAtRisk / lossPerLot);
  const volume = Math.floor((raw + Number.EPSILON) / input.volumeStep) * input.volumeStep;
  if (volume < input.volumeMin || volume <= 0 || volume * lossPerLot > moneyAtRisk + 0.000001) return null;
  return Number(volume.toFixed(8));
}
