import { z } from "zod";

export const positionSchema = z.object({
  ticket: z.union([z.string(), z.number()]).transform(String),
  symbol: z.string().min(1).max(32),
  type: z.enum(["BUY", "SELL"]),
  volume: z.number().finite(),
  openPrice: z.number().finite(),
  currentPrice: z.number().finite(),
  sl: z.number().finite().nullable().optional().default(null),
  tp: z.number().finite().nullable().optional().default(null),
  profit: z.number().finite(),
  openTime: z.string().max(64),
});

export const historySchema = z.object({
  ticket: z.union([z.string(), z.number()]).transform(String),
  symbol: z.string().min(1).max(32),
  type: z.enum(["BUY", "SELL"]),
  volume: z.number().finite(),
  profit: z.number().finite(),
  closeTime: z.string().max(64),
});

export const heartbeatSchema = z.object({
  accountNumber: z.union([z.string(), z.number()]).transform(String).optional(),
  server: z.string().max(128).optional(),
  isDemo: z.boolean().nullable().optional(),
  currency: z.string().max(16).nullable().optional(),
  balance: z.number().finite().nullable().optional(),
  equity: z.number().finite().nullable().optional(),
  leverage: z.number().int().positive().nullable().optional(),
  freeMargin: z.number().finite().nullable().optional(),
  usedMargin: z.number().finite().nullable().optional(),
  floatingProfit: z.number().finite().nullable().optional(),
  positions: z.array(positionSchema).max(200).optional(),
  history: z.array(historySchema).max(200).optional(),
  wins: z.number().int().min(0).optional(),
  losses: z.number().int().min(0).optional(),
  netClosedProfit: z.number().finite().optional(),
  commandAck: z.string().max(64).optional(),
  commandResult: z.string().max(240).optional(),
});
