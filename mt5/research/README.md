# Uploaded-PDF EMA research bot — Strategy Tester ONLY

Source: `CB_PDF_EMA_Tester.mq5`, original adaptation of the user's two-page `884798568-High-Freq-Trader.pdf`. It implements EMA5/EMA20 **alignment**, not crossover, using M1 or M5. Full source/page review and deliberate deviations are in `../../docs/research/hft/README.md` and STRATEGIES.json. The other papers do not supply a plug-in profitable Exness EA.

**Do not replace CB_MT5_Monitor or your currently reporting chart EA.** This separate candidate refuses connected demo AND real-terminal charts. It can submit simulated orders only inside MT5 Strategy Tester. No website/API/AI connection or provider key is required, and none is implemented here. It does not trade your existing demo account or finish website Start/Stop.

## Compile and test on Windows

1. Copy this mq5 to a separate research subfolder under MT5 File → Open Data Folder → MQL5 → Experts. Open in MetaEditor and Compile (F7). Record compiler version/errors/warnings. Compilation has **not** been performed in the coding sandbox; don't interpret source checks as compiler acceptance.
2. Open View → Strategy Tester (Ctrl+R). Select this research EA, the broker's exact gold symbol (XAUUSD in earlier screenshots), M1 or M5, an explicit historical range and **Every tick based on real ticks** when available. Choose realistic starting deposit/leverage and verify broker contract specifications. Missing data is a blocker, not permission to fabricate fills.
3. Inputs default to FastEMA=5, SlowEMA=20, RequestedLots=.01 ceiling, StopLossPoints=30, TakeProfitPoints=50, MaxSpreadPoints=20, MaxDeviationPoints=3, RiskPercent=.25, MaxDrawdownPercent=2. These point distances are source examples, not calibrated gold recommendations. Smaller-than-broker/too-costly stops or unaffordable minimum lots correctly produce no order.
4. Read your account's actual commission schedule. Set **CommissionPerLot** to the round-turn commission per lot in the simulated account's currency and **CommissionConfirmed=true** only after checking it. Default -1/false deliberately refuses initialization. A 'zero spread' label does not establish free commission. Also configure/verify tester cost/spread/swap/commission handling; the input only budgets estimated risk, it does not force the tester to debit fees. Do not report net profitability unless actual charged/simulated costs are accounted for.
5. Start Tester. Inspect Journal, orders/deals and equity, not just the green chart. WAIT, spread/stop/margin rejection, drawdown halt and no trades are possible and must not be hidden. One attempt per new bar, one account position/pending order; no martingale or retry after ambiguity. Entry drawdown halt does NOT flatten an existing simulated position; broker-simulated SL/TP remain.
6. Export results privately with exact source SHA, input settings, broker/symbol/contract, tick dataset and dates, modeling quality, costs, trades, losers, slippage assumptions, open floating losses, max drawdown and holding times. Use separate chronological calibration/held-out ranges; never claim an optimized in-sample result guarantees profit. Do not export personal credentials/tokens.

## Intentional changes versus source PDF

Closed-bar shift1 rather than forming-bar shift0; exact buffer counts; one attempt per bar claimed before sending; no terminal execution; commission/risk/margin/stop/volume/filling checks; stops future entries on uncertainty; no account stacking; lot defaults smaller. **Results apply to this variant, not the original PDF.** Retains source quote-side stop/target anchors; therefore spread changes distance from entry. No inventing a crossover condition, microprice formula, news-safe flag or profitable historical result.

## What it lacks

No complete news/session calendar, volatility regime filter, AI/model/PDF runtime, break-even/trailing, website activation, durable live reconciliation, partial-fill management or MT5 account password entry. Don't remove InTester guards to 'make it work' on a live/demo chart; that requires the independent execution architecture and acceptance in root NEXT-STEPS.md. Real trading has not been authorized.

Run source/provenance checks without Windows:

```sh
python3 -m unittest discover -s mt5/research -p 'test_*.py' -v
```

These inspect documents and explicit source guards; they do NOT compile or execute MQL5, validate strategy edge or prove broker fills. Existing monitoring MQ5 remains byte-for-byte preserved.
