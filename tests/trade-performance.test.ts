import assert from "node:assert/strict";
import { test } from "node:test";
import {
  OTHER_STRATEGY,
  UNTAGGED_ROBOT_STRATEGY,
  buildPerformanceReport,
  closedTradesFromDeals,
  maxDrawdown,
  strategyComment,
  strategyFromComment,
} from "../artifacts/coyn-booster/src/lib/trade-performance";
import { buildMarketEntryOrder } from "../artifacts/coyn-booster/src/lib/tickwire-worker.server";

let seq = 0;
function trade(opts: { pos: string; symbol: string; tag?: string; comment?: string; profit: number; commission?: number; swap?: number; time: string }) {
  const comment = opts.comment ?? (opts.tag ? strategyComment(opts.tag) : "COYN BOOSTER 1.0");
  const half = (opts.commission ?? 0) / 2;
  return [
    { id: String(++seq), type: "DEAL_TYPE_BUY", entryType: "DEAL_ENTRY_IN", positionId: opts.pos, symbol: opts.symbol, profit: 0, commission: half, swap: 0, comment, time: opts.time },
    { id: String(++seq), type: "DEAL_TYPE_SELL", entryType: "DEAL_ENTRY_OUT", positionId: opts.pos, symbol: opts.symbol, profit: opts.profit, commission: half, swap: opts.swap ?? 0, comment: "[tp]", time: opts.time },
  ];
}

test("robot orders carry their strategy in the comment and it reads back", () => {
  const order = buildMarketEntryOrder("XAUUSD", "BUY", 0.01, 1, 2, "LSD_SWEEP_ZONE");
  assert.equal(order.comment, "CB1 LSD_SWEEP_ZONE");
  assert.ok(order.comment.length <= 31);
  assert.equal(strategyFromComment(order.comment), "Council: liquidity sweep");
  assert.equal(strategyFromComment("COYN BOOSTER 1.0"), UNTAGGED_ROBOT_STRATEGY);
  assert.equal(strategyFromComment("my manual trade"), OTHER_STRATEGY);
  assert.equal(strategyFromComment(undefined), OTHER_STRATEGY);
});

test("closed positions are rebuilt from deals; open positions and deposits never count", () => {
  const deals = [
    ...trade({ pos: "a", symbol: "XAUUSD", tag: "SR_RETEST", profit: 5, commission: -0.4, swap: -0.1, time: "2026-12-20T10:00:00Z" }),
    { id: "open-in", type: "DEAL_TYPE_BUY", entryType: "DEAL_ENTRY_IN", positionId: "open", symbol: "XAUUSD", profit: 0, commission: -0.2 },
    { id: "dep", type: "DEAL_TYPE_BALANCE", profit: 500 },
  ];
  const trades = closedTradesFromDeals(deals);
  assert.equal(trades.length, 1);
  assert.deepEqual(
    { symbol: trades[0].symbol, strategy: trades[0].strategy, gross: trades[0].grossProfit, commission: trades[0].commission, swap: trades[0].swap, net: trades[0].net },
    { symbol: "XAUUSD", strategy: "Support/resistance retest", gross: 5, commission: -0.4, swap: -0.1, net: 4.5 },
  );
});

test("max drawdown is the biggest fall from a running high", () => {
  assert.equal(maxDrawdown([]), 0);
  assert.equal(maxDrawdown([2, -1, -3, 4, -1]), 4);
  assert.equal(maxDrawdown([-2, -3]), 5);
  assert.equal(maxDrawdown([1, 2, 3]), 0);
});

test("report breaks results down by symbol, strategy and both, worst first", () => {
  const deals = [
    ...trade({ pos: "1", symbol: "XAUUSD", tag: "SR_RETEST", profit: 3, commission: -0.5, time: "2026-12-20T10:00:00Z" }),
    ...trade({ pos: "2", symbol: "XAUUSD", tag: "SR_RETEST", profit: -4, commission: -0.5, time: "2026-12-20T11:00:00Z" }),
    ...trade({ pos: "3", symbol: "XAUUSD", tag: "COMPLETED_REVERSAL", profit: 2, commission: -0.5, time: "2026-12-20T12:00:00Z" }),
    ...trade({ pos: "4", symbol: "BTCUSD", tag: "SR_RETEST", profit: 1, commission: -0.5, time: "2026-12-20T13:00:00Z" }),
    ...trade({ pos: "5", symbol: "BTCUSD", comment: "COYN BOOSTER 1.0", profit: -1, time: "2026-12-20T14:00:00Z" }),
  ];
  const r = buildPerformanceReport(deals, { from: "a", to: "b", currency: "USD" });
  assert.equal(r.totals.trades, 5);
  assert.equal(r.totals.wins, 3);
  assert.equal(r.totals.losses, 2);
  assert.equal(r.totals.fees, 2);
  assert.equal(r.totals.net, -1);
  assert.equal(r.totals.winRatePct, 60);

  const xau = r.bySymbol.find((row) => row.key === "XAUUSD")!;
  assert.equal(xau.trades, 3);
  assert.equal(xau.net, -0.5);
  assert.equal(xau.fees, 1.5);
  assert.equal(xau.maxDrawdown, 4.5);

  const sr = r.byStrategy.find((row) => row.strategy === "Support/resistance retest")!;
  assert.equal(sr.trades, 3);
  assert.equal(sr.net, -1.5);
  assert.equal(sr.avgWin, 1.5);
  assert.equal(sr.avgLoss, 4.5);
  assert.equal(sr.profitFactor, 0.67);

  // Worst first.
  for (const list of [r.bySymbol, r.byStrategy, r.bySymbolStrategy]) {
    for (let i = 1; i < list.length; i++) assert.ok(list[i - 1].net <= list[i].net);
  }
  assert.equal(r.bySymbolStrategy[0].key, "XAUUSD · Support/resistance retest");
  assert.ok(r.biggestDrags.every((row) => row.net < 0));
  assert.ok(r.biggestDrags[0].problems.some((p) => /Average loss/.test(p)));
  assert.ok(r.byStrategy.some((row) => row.strategy === UNTAGGED_ROBOT_STRATEGY));
});

test("flags fees that turn a trading profit into a loss", () => {
  const deals = [
    ...trade({ pos: "1", symbol: "EURUSD", tag: "MOMENTUM_CONTINUATION", profit: 0.3, commission: -0.7, time: "2026-12-20T10:00:00Z" }),
    ...trade({ pos: "2", symbol: "EURUSD", tag: "MOMENTUM_CONTINUATION", profit: 0.2, commission: -0.7, time: "2026-12-20T11:00:00Z" }),
  ];
  const r = buildPerformanceReport(deals, { from: "a", to: "b" });
  const drag = r.biggestDrags[0];
  assert.equal(drag.net, -0.9);
  assert.ok(drag.problems.some((p) => /Fees \(USD 1\.40\) turned a USD 0\.50 trading profit into a loss/.test(p)));
  assert.ok(drag.problems.some((p) => /may be chance/.test(p)));
});

test("no trades gives an empty, zeroed report", () => {
  const r = buildPerformanceReport([], { from: "a", to: "b" });
  assert.equal(r.totals.trades, 0);
  assert.equal(r.totals.profitFactor, null);
  assert.deepEqual(r.bySymbol, []);
  assert.deepEqual(r.biggestDrags, []);
});
