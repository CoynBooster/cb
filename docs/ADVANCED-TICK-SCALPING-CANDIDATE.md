# Advanced tick-scalping candidate — research only

**Status: not approved for demo orders and not active in the worker.** This is a testable candidate specification, not a claim that it is profitable or true HFT. The current worker scans completed candles on a polling cycle; the new tick-level path must not be enabled until the feed, order latency, broker acceptance, costs, and out-of-sample results are measured.

The offline prototype lives in `research/scalping/ifvg_candidate.py`. Its unit fixtures are synthetic engineering tests; no historical replay or broker test has been completed for this candidate.

## Entry candidate

Evaluate one symbol at a time and use only confirmed data:

1. **M5 direction:** Use completed M5 candles only. Long direction requires the latest close above EMA21 and EMA21 rising versus its value three completed M5 bars earlier. Short direction is the exact inverse. Otherwise wait. The prototype requires 43 completed M5 bars to seed and compare EMA21.
2. **Liquidity sweep:** On a completed M1 candle, a long setup must trade below the lowest low of the preceding ten completed M1 candles and close back above that level. A short setup must trade above the preceding ten-bar high and close back below it. Do not infer exchange-wide liquidity from broker candles.
3. **M1 IFVG:** Identify a three-candle fair-value gap from completed M1 candles. Prototype seed filters require the gap to be 0.02–0.50 of M1 ATR14 and the inversion to be no older than 12 bars. A bearish gap is inverted for a long only after a later completed M1 candle closes above the gap's upper boundary; a bullish gap is inverted for a short only after a later completed M1 candle closes below its lower boundary. Wait for a later retest into the inverted zone within 0.05 ATR of its far boundary and a completed rejection candle in the M5 direction; invalidate if a later close returns through that far boundary.
4. **Tick trigger:** After steps 1–3, require the first fresh tick to arrive after the retest bar closes and move at least one verified broker price tick in the intended direction from that bar's close. Submit exactly one market order using the executable ask for a buy or bid for a sell. If the broker's exact price tick size is unknown, do not signal. Deduplicate by symbol, direction, IFVG zone, and source candle timestamps. Any sequence gap, stale quote, reconnect, incomplete bar, or risk/control conflict invalidates the candidate.
5. **Initial stop:** Place the stop beyond the M1 sweep extreme by one verified broker price tick plus 0.10 ATR, and enforce at least the broker's verified stop/freeze distance. The prototype also waits when exact broker tick size or minimum stop distance is unknown. If the broker rejects the stop or the account risk/margin checks fail, do not submit the order.

## Position management candidate

- Keep the already-selected fixed take-profit behavior; this candidate does not remove TP.
- Ratchet the stop only after open net profit is greater than the modeled round-trip costs plus one broker tick of value.
- On each fresh favorable tick, calculate a stop one price tick tighter than the previous stop, then clamp it behind the executable quote by at least the verified broker stop/freeze distance and snap to the broker price grid.
- Never loosen a stop. If the modification is rejected, retain the last broker-confirmed stop and record the rejection. If the connection is uncertain, reconcile before retrying.
- “One tick” means one minimum price increment in the trailing step. It does not mean a guaranteed one-tick profit, an immediate fill, or a maximum loss. Spread, commissions, broker distance rules, gaps, and slippage can exceed it.

## Validation gates

1. Add no-lookahead tests for M1 candle completion, IFVG inversion/retest, sweep confirmation, sequence gaps, and duplicate candidates.
2. Replay chronologically on actual bid/ask tick data with symbol-specific spread, commission, slippage, margin, stop/freeze, and price-grid assumptions. Keep all losses and compare with the existing baseline; do not tune on the final holdout.
3. Report coverage, candidate count, orders, net expectancy, drawdown, stop/TP/timeout outcomes, cost sensitivity, and signal-to-broker latency percentiles. A signal replay is not a broker fill.
4. Only after the owner reviews acceptable out-of-sample evidence, add a bounded, manually activated demo test with actual broker acknowledgements, confirmed SL/TP, restart reconciliation, and stop/timeout/unknown-fill tests.

The current recorded-gold sample for the existing baseline was negative under its stated costs and assumptions. The candidate above has no measured results. Do not replace or conceal the baseline report, describe this as proven, or enable it for real-money or member accounts.

The prototype's other seed constraints are a 12% maximum spread-to-planned-stop ratio and a 1.5R fixed target. These values are explicit test hypotheses, not universal defaults or optimized settings; freeze and evaluate per verified symbol/contract before any holdout run.
