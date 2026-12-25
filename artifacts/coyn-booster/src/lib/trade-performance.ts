/**
 * Performance breakdown built only from the broker's closed-trade history (deals).
 * Groups closed positions by symbol, by strategy, and by symbol + strategy, so the
 * owner can see which part of the robot is losing money and why.
 *
 * Pure: no network, no database. Open positions never count.
 */

/** Prefix stamped on every robot order comment, followed by the strategy tag. */
export const STRATEGY_COMMENT_PREFIX = "CB1 ";

export const STRATEGY_LABELS: Record<string, string> = {
  SR_RETEST: "Support/resistance retest",
  COMPLETED_REVERSAL: "Completed reversal",
  FAST_MICRO_BREAKOUT: "Fast micro-breakout",
  MOMENTUM_CONTINUATION: "Momentum continuation",
  LSD_SWEEP_ZONE: "Council: liquidity sweep",
  SND_PULSE_RETURN: "Council: supply/demand return",
  EAGLE_REACTION: "Council: eagle reaction",
  BOS_CHOCH_CONTINUATION: "Council: structure break",
  COUNCIL_CONFLUENCE: "Council: confluence",
};
export const UNTAGGED_ROBOT_STRATEGY = "Robot (before strategy tagging)";
export const OTHER_STRATEGY = "Manual / other";

/** Order comment for a robot entry. Brokers keep at most 31 characters. */
export function strategyComment(tag: string): string {
  return `${STRATEGY_COMMENT_PREFIX}${tag}`.slice(0, 31);
}

/** Reads the strategy back from an entry deal's comment. */
export function strategyFromComment(comment: unknown): string {
  const text = typeof comment === "string" ? comment.trim() : "";
  if (text.startsWith(STRATEGY_COMMENT_PREFIX)) {
    const tag = text.slice(STRATEGY_COMMENT_PREFIX.length).trim().split(/\s/)[0] ?? "";
    return STRATEGY_LABELS[tag] ?? (tag ? tag : UNTAGGED_ROBOT_STRATEGY);
  }
  if (/^COYN BOOSTER/i.test(text)) return UNTAGGED_ROBOT_STRATEGY;
  return OTHER_STRATEGY;
}

export type ClosedTrade = {
  positionId: string;
  symbol: string;
  strategy: string;
  closedAt: string;
  /** Price profit before costs. */
  grossProfit: number;
  /** Commission, normally negative. */
  commission: number;
  /** Overnight swap, either sign. */
  swap: number;
  /** grossProfit + commission + swap. */
  net: number;
};

export type PerformanceRow = {
  key: string;
  symbol?: string;
  strategy?: string;
  trades: number;
  wins: number;
  losses: number;
  winRatePct: number;
  /** Sum of net results of winning trades. */
  grossWins: number;
  /** Sum of net results of losing trades, as a positive number. */
  grossLosses: number;
  /** Commission + swap paid, as a positive cost (negative when swap credits exceed commission). */
  fees: number;
  net: number;
  avgWin: number;
  avgLoss: number;
  /** grossWins / grossLosses; null when there are no losses. */
  profitFactor: number | null;
  /** Largest peak-to-trough fall of this group's cumulative closed P&L. */
  maxDrawdown: number;
  /** Plain reasons this group is hurting results. Empty when it is not. */
  problems: string[];
};

export type PerformanceReport = {
  from: string;
  to: string;
  currency: string;
  totals: PerformanceRow;
  bySymbol: PerformanceRow[];
  byStrategy: PerformanceRow[];
  bySymbolStrategy: PerformanceRow[];
  /** Losing groups (symbol + strategy), worst first. */
  biggestDrags: PerformanceRow[];
};

const num = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : 0);
const round2 = (value: number) => Math.round(value * 100) / 100;

/** Rebuilds closed positions from raw deals. Balance, credit and other non-trade deals are ignored. */
export function closedTradesFromDeals(deals: unknown[]): ClosedTrade[] {
  type Acc = { symbol: string; strategy: string | null; closedAt: string; gross: number; commission: number; swap: number; closed: boolean };
  const map = new Map<string, Acc>();
  for (const raw of deals) {
    if (!raw || typeof raw !== "object") continue;
    const deal = raw as Record<string, unknown>;
    if (deal.type !== "DEAL_TYPE_BUY" && deal.type !== "DEAL_TYPE_SELL") continue;
    const key = typeof deal.positionId === "string" && deal.positionId ? deal.positionId : String(deal.id);
    const acc = map.get(key) ?? { symbol: "", strategy: null, closedAt: "", gross: 0, commission: 0, swap: 0, closed: false };
    if (!acc.symbol && typeof deal.symbol === "string") acc.symbol = deal.symbol;
    const entry = String(deal.entryType ?? "");
    if (entry === "DEAL_ENTRY_IN" && acc.strategy === null) acc.strategy = strategyFromComment(deal.comment);
    if (entry.startsWith("DEAL_ENTRY_OUT") || entry === "DEAL_ENTRY_INOUT") {
      acc.closed = true;
      const time = typeof deal.time === "string" ? deal.time : "";
      if (time > acc.closedAt) acc.closedAt = time;
    }
    acc.gross += num(deal.profit);
    acc.commission += num(deal.commission);
    acc.swap += num(deal.swap);
    map.set(key, acc);
  }
  const trades: ClosedTrade[] = [];
  for (const [positionId, acc] of map) {
    if (!acc.closed) continue;
    trades.push({
      positionId,
      symbol: acc.symbol || "UNKNOWN",
      // An entry outside the history window has no comment to read.
      strategy: acc.strategy ?? UNTAGGED_ROBOT_STRATEGY,
      closedAt: acc.closedAt,
      grossProfit: round2(acc.gross),
      commission: round2(acc.commission),
      swap: round2(acc.swap),
      net: round2(acc.gross + acc.commission + acc.swap),
    });
  }
  return trades.sort((a, b) => (a.closedAt < b.closedAt ? -1 : a.closedAt > b.closedAt ? 1 : 0));
}

/** Largest peak-to-trough fall of cumulative P&L, in time order, starting from 0. */
export function maxDrawdown(nets: number[]): number {
  let equity = 0;
  let peak = 0;
  let worst = 0;
  for (const net of nets) {
    equity += net;
    if (equity > peak) peak = equity;
    if (peak - equity > worst) worst = peak - equity;
  }
  return round2(worst);
}

function problemsFor(row: Omit<PerformanceRow, "problems">, currency: string): string[] {
  if (row.trades === 0 || row.net >= 0) return [];
  const problems: string[] = [];
  const money = (v: number) => `${currency} ${v.toFixed(2)}`;
  const grossBeforeFees = row.net + row.fees;
  if (row.fees > 0 && grossBeforeFees >= 0) {
    problems.push(`Fees (${money(row.fees)}) turned a ${money(grossBeforeFees)} trading profit into a loss.`);
  } else if (row.fees > 0 && row.fees >= Math.abs(row.net) * 0.25) {
    problems.push(`Fees cost ${money(row.fees)}, ${Math.round((row.fees / Math.abs(row.net)) * 100)}% of the loss.`);
  }
  if (row.wins > 0 && row.losses > 0 && row.avgLoss > row.avgWin) {
    problems.push(`Average loss (${money(row.avgLoss)}) is bigger than average win (${money(row.avgWin)}).`);
  }
  if (row.trades >= 5 && row.winRatePct < 40) {
    problems.push(`Only ${row.winRatePct}% of trades win.`);
  }
  if (row.maxDrawdown > 0 && row.maxDrawdown >= Math.abs(row.net) * 1.5) {
    problems.push(`Fell ${money(row.maxDrawdown)} from its best point before recovering part of it.`);
  }
  if (problems.length === 0) problems.push(`Lost ${money(Math.abs(row.net))} over ${row.trades} trade${row.trades === 1 ? "" : "s"}.`);
  if (row.trades < 10) problems.push(`Only ${row.trades} closed trade${row.trades === 1 ? "" : "s"}, so this may be chance.`);
  return problems;
}

export function summarizeTrades(key: string, trades: ClosedTrade[], currency: string, labels: { symbol?: string; strategy?: string } = {}): PerformanceRow {
  const winners = trades.filter((t) => t.net > 0);
  const losers = trades.filter((t) => t.net < 0);
  const grossWins = round2(winners.reduce((s, t) => s + t.net, 0));
  const grossLosses = round2(Math.abs(losers.reduce((s, t) => s + t.net, 0)));
  const fees = round2(-trades.reduce((s, t) => s + t.commission + t.swap, 0));
  const settled = winners.length + losers.length;
  const base = {
    key,
    ...labels,
    trades: trades.length,
    wins: winners.length,
    losses: losers.length,
    winRatePct: settled > 0 ? Math.round((winners.length / settled) * 100) : 0,
    grossWins,
    grossLosses,
    fees,
    net: round2(trades.reduce((s, t) => s + t.net, 0)),
    avgWin: winners.length ? round2(grossWins / winners.length) : 0,
    avgLoss: losers.length ? round2(grossLosses / losers.length) : 0,
    profitFactor: grossLosses > 0 ? round2(grossWins / grossLosses) : null,
    maxDrawdown: maxDrawdown(trades.map((t) => t.net)),
  };
  return { ...base, problems: problemsFor(base, currency) };
}

function groupBy(trades: ClosedTrade[], keyOf: (t: ClosedTrade) => string) {
  const groups = new Map<string, ClosedTrade[]>();
  for (const t of trades) {
    const k = keyOf(t);
    groups.set(k, [...(groups.get(k) ?? []), t]);
  }
  return groups;
}

/** Worst first: lowest net result at the top. */
const byNet = (a: PerformanceRow, b: PerformanceRow) => a.net - b.net || b.trades - a.trades;

export function buildPerformanceReport(deals: unknown[], options: { from: string; to: string; currency?: string }): PerformanceReport {
  const currency = options.currency || "USD";
  const trades = closedTradesFromDeals(deals);
  const bySymbol = [...groupBy(trades, (t) => t.symbol)]
    .map(([symbol, group]) => summarizeTrades(symbol, group, currency, { symbol }))
    .sort(byNet);
  const byStrategy = [...groupBy(trades, (t) => t.strategy)]
    .map(([strategy, group]) => summarizeTrades(strategy, group, currency, { strategy }))
    .sort(byNet);
  const bySymbolStrategy = [...groupBy(trades, (t) => `${t.symbol}\u0000${t.strategy}`)]
    .map(([key, group]) => {
      const [symbol, strategy] = key.split("\u0000");
      return summarizeTrades(`${symbol} · ${strategy}`, group, currency, { symbol, strategy });
    })
    .sort(byNet);
  return {
    from: options.from,
    to: options.to,
    currency,
    totals: summarizeTrades("All trades", trades, currency),
    bySymbol,
    byStrategy,
    bySymbolStrategy,
    biggestDrags: bySymbolStrategy.filter((row) => row.net < 0).slice(0, 5),
  };
}
