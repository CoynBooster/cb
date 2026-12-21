import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";

export const monitorBindingSchema = z.object({ accountNumber: z.string().trim().regex(/^[0-9]{1,20}$/), server: z.string().trim().min(2).max(128), symbol: z.string().trim().regex(/^[A-Za-z0-9][A-Za-z0-9._#!+\-]{0,31}$/) }).strict();
const position = z.object({ ticket: z.union([z.string(), z.number().int().safe()]).transform(String), symbol: z.string().min(1).max(32), type: z.enum(["BUY", "SELL"]), volume: z.number().finite().positive(), openPrice: z.number().finite().positive(), currentPrice: z.number().finite().positive(), sl: z.number().finite().nullable(), tp: z.number().finite().nullable(), profit: z.number().finite(), openTime: z.string().min(1).max(64) });
const history = z.object({ ticket: z.union([z.string(), z.number().int().safe()]).transform(String), symbol: z.string().min(1).max(32), type: z.enum(["BUY", "SELL"]), volume: z.number().finite().positive(), profit: z.number().finite(), closeTime: z.string().min(1).max(64) });
export const monitorHeartbeatSchema = z.object({
  accountNumber: z.string().regex(/^[0-9]{1,20}$/), server: z.string().min(2).max(128), isDemo: z.literal(true), currency: z.string().min(1).max(16),
  balance: z.number().finite(), equity: z.number().finite(), freeMargin: z.number().finite(), usedMargin: z.number().finite().nonnegative(), floatingProfit: z.number().finite(),
  leverage: z.number().int().positive().optional(), positions: z.array(position).max(200), history: z.array(history).max(200),
  wins: z.number().int().nonnegative(), losses: z.number().int().nonnegative(), netClosedProfit: z.number().finite(),
});
export const hashMonitorToken = (token: string) => createHash("sha256").update(token).digest("hex");
export function newMonitorToken() { const token = `cbmon_${randomBytes(32).toString("hex")}`; return { token, hash: hashMonitorToken(token) }; }
export function matchesMonitorBinding(binding: { account_number: string; server: string }, payload: z.infer<typeof monitorHeartbeatSchema>) {
  return payload.isDemo === true && binding.account_number === payload.accountNumber && binding.server === payload.server;
}
export function freshMonitor(receivedAt: string | Date | null, now = Date.now()) {
  if (!receivedAt) return false;
  const age = now - new Date(receivedAt).getTime();
  return Number.isFinite(age) && age >= 0 && age < 60000;
}
