import { z } from "zod";

/**
 * Admin on/off controls for the Tickwire DEMO engine. The worker reads them on every cycle.
 * Not switchable (always enforced): demo-only account binding, a stop loss on every order,
 * broker volume/margin rules, the duplicate-order ledger and the single-executor lease.
 */
export const BOT_TOGGLES = [
  ["newEntries", "Open new trades", "OFF keeps managing open trades but opens nothing new.", true],
  ["sessionFilter", "Trading session filter", "OFF trades 24 hours.", true],
  ["sessionSydney", "Sydney session", "Used when the session filter is ON.", false],
  ["sessionTokyo", "Tokyo session", "Used when the session filter is ON.", false],
  ["sessionLondon", "London session", "Used when the session filter is ON.", true],
  ["sessionNewYork", "New York session", "Used when the session filter is ON.", true],
  ["volatilityFilter", "Volatility spike filter", "Pauses entries during sudden large candles.", true],
  ["strategyCouncil", "Multi-strategy confluence", "Entries from the combined strategy vote.", true],
  ["strategySrRetest", "Support/resistance retest", "Backup setup when the vote has no signal.", true],
  ["strategyReversal", "Reversal at support/resistance", "Backup setup when the vote has no signal.", true],
  ["strategyMomentum", "Momentum continuation", "Backup EMA momentum setup.", true],
  ["oneDirection", "One direction per pair", "OFF allows buys and sells open on the same pair.", true],
  ["trailing", "Trailing stop", "Moves the stop to lock in profit.", true],
  ["autoProtectManual", "Protect manual trades", "Adds a stop and target to trades that have none.", true],
  ["closeOnEquityTarget", "Count open profit toward target", "OFF uses closed profit only. ON also closes all when open plus closed profit reaches the target.", false],
  ["cooldown", "Cooldown after loss cap", "Waits before trading again after the basket loss cap.", true],
  ["marginGuard", "Margin guard", "Closes the worst losing trade when free margin gets low.", true],
  ["profitLock", "Profit lock floor", "Stops the bot if too much of the peak profit is given back.", true],
  ["dailyDrawdownStop", "Daily drawdown stop", "Stops the bot for the day after a large drawdown.", true],
  ["dailyLossLock", "Daily loss pause", "Once today's loss reaches the daily loss limit, closes the robot's trades and opens nothing new until 00:00 UTC. The robot stays switched on and resumes by itself the next day. Turn OFF to resume today.", true],
  ["spreadPointsCeiling", "Also use a fixed spread ceiling in points", "OFF judges spread only against the stop-loss distance, which works for any symbol and price format. ON also enforces the points boxes.", false],
  ["volatilitySizing", "Reduce size in wide spread", "May lower your chosen lot. OFF uses your lot exactly.", false],
  ["allowAnyBrokerSymbol", "Allow any broker symbol", "OFF limits pairs to the server's symbol list.", false],
  ["lotSizeLimit", "Lot size & safety restrictions", "OFF removes local lot-size, stop-risk, and 6-order caps for demo testing (mandatory Stop Loss and broker margin/volume rules still apply). Turn ON to enforce local safety caps.", false],
] as const;

export type BotToggle = (typeof BOT_TOGGLES)[number][0];
export type BotSwitches = Record<BotToggle, boolean> & {
  /** Orders opened per signal. 0 = fill up to the order limit (1 when the limit is OFF). */
  ordersPerSignal: number;
  /** Daily loss pause limit as a percent of the day's opening balance (0.5 - 20). */
  dailyLossLimitPercent: number;
  /** Per-symbol dollar loss limit: close one symbol's trades when their combined open loss reaches it. 0 = off. */
  symbolBasketLossUsd: number;
  /** Spread filter: largest spread allowed, as a percent of the planned stop-loss distance (5 - 20). */
  spreadMaxStopPercent: number;
};

export const DEFAULT_BOT_SWITCHES = {
  ...Object.fromEntries(BOT_TOGGLES.map(([key, , , value]) => [key, value])),
  ordersPerSignal: 0,
  dailyLossLimitPercent: 3,
  symbolBasketLossUsd: 0,
  spreadMaxStopPercent: 12,
} as BotSwitches;

export const botSwitchesSchema = z
  .object({
    ...(Object.fromEntries(BOT_TOGGLES.map(([key]) => [key, z.boolean().optional()])) as Record<BotToggle, z.ZodOptional<z.ZodBoolean>>),
    ordersPerSignal: z.number().int().min(0).max(100).optional(),
    dailyLossLimitPercent: z.number().min(0.5).max(20).optional(),
    symbolBasketLossUsd: z.number().min(0).max(10_000_000).optional(),
    spreadMaxStopPercent: z.number().min(5).max(20).optional(),
  })
  .strict();

export function normalizeBotSwitches(raw: unknown): BotSwitches {
  const result = { ...DEFAULT_BOT_SWITCHES };
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return result;
  const source = raw as Record<string, unknown>;
  for (const [key] of BOT_TOGGLES) if (typeof source[key] === "boolean") result[key] = source[key] as boolean;
  for (const key of ["ordersPerSignal"] as const) {
    const value = Number(source[key]);
    if (Number.isFinite(value) && value >= 0) result[key] = value;
  }
  const dailyPct = Number(source.dailyLossLimitPercent);
  if (Number.isFinite(dailyPct) && dailyPct > 0) result.dailyLossLimitPercent = Math.min(20, Math.max(0.5, dailyPct));
  const symbolLoss = Number(source.symbolBasketLossUsd);
  if (Number.isFinite(symbolLoss) && symbolLoss >= 0) result.symbolBasketLossUsd = Math.round(symbolLoss * 100) / 100;
  const spreadPct = Number(source.spreadMaxStopPercent);
  if (Number.isFinite(spreadPct) && spreadPct > 0) result.spreadMaxStopPercent = Math.min(20, Math.max(5, spreadPct));
  return result;
}
