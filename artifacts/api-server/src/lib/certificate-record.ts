import type { CbBotSessionRecord } from "@workspace/db";

export function verifiedCertificate(session: CbBotSessionRecord, currency: string | null) {
  const trades = session.tradeHistory;
  if (session.status !== "completed" || !session.endedAt || !currency || !session.currency || currency !== session.currency || !trades?.length ||
      trades.some((trade) => trade.sessionId !== session.sessionId || !Number.isFinite(trade.profit) ||
        !Number.isFinite(trade.stake) || !Number.isFinite(trade.payout) || trade.stake <= 0 ||
        Math.abs(trade.payout - trade.stake - trade.profit) > 0.011 ||
        Date.parse(trade.closeTime) < Date.parse(session.startedAt) ||
        Date.parse(trade.closeTime) > Date.parse(session.endedAt!) || !Number.isFinite(Date.parse(trade.closeTime))) ||
      new Set(trades.map((trade) => trade.contractId)).size !== trades.length ||
      !Number.isFinite(Date.parse(session.startedAt)) || !Number.isFinite(Date.parse(session.endedAt)) ||
      !Number.isFinite(session.startBalance) || !Number.isFinite(session.endBalance)) {
    throw new Error("A completed session with a valid settled-trade ledger and currency is required.");
  }
  return {
    sessionId: session.sessionId, botName: "Coyn Booster", status: "completed" as const,
    accountId: session.accountId, accountMode: session.accountMode, symbol: session.symbol,
    strategyLabel: session.strategyLabel, startedAt: session.startedAt, endedAt: session.endedAt,
    startBalance: session.startBalance, endBalance: session.endBalance,
    trades: trades.length, wins: trades.filter((trade) => trade.profit > 0).length,
    losses: trades.filter((trade) => trade.profit < 0).length,
    netPnl: Number(trades.reduce((sum, trade) => sum + trade.profit, 0).toFixed(2)), currency,
  };
}
