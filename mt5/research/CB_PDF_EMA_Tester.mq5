// Coyn Booster: original Strategy Tester adaptation of user-supplied EMA PDF.
// See docs/research/hft/README.md and STRATEGIES.json for provenance/deviations.
// NO real-terminal execution, website command transport, AI, or HFT claim.
#property strict
#property version "0.10"
#property description "RESEARCH ONLY: EMA M1/M5 in Strategy Tester. Refuses real terminals."

input ENUM_TIMEFRAMES SignalTimeframe = PERIOD_M1;
input int FastEMA = 5;
input int SlowEMA = 20;
input double RequestedLots = 0.01;
input int StopLossPoints = 30;
input int TakeProfitPoints = 50;
input int MaxSpreadPoints = 20;
input int MaxDeviationPoints = 3;
input double RiskPercent = 0.25;
input double MaxDrawdownPercent = 2.0;
// Account-currency round-turn commission PER LOT, not USD unless account is USD.
input double CommissionPerLot = -1.0;
input bool CommissionConfirmed = false;
input long ResearchMagic = 26062105;

int fastHandle = INVALID_HANDLE;
int slowHandle = INVALID_HANDLE;
datetime lastEvaluatedBar = 0;
double peakEquity = 0.0;
bool halted = false;

bool InTester()
{
   return (bool)MQLInfoInteger(MQL_TESTER);
}

bool FinitePositive(double value)
{
   return MathIsValidNumber(value) && value > 0.0;
}

bool RoundVolumeDown(double requested, double &volume)
{
   double step = SymbolInfoDouble(_Symbol, SYMBOL_VOLUME_STEP);
   double minimum = SymbolInfoDouble(_Symbol, SYMBOL_VOLUME_MIN);
   double maximum = SymbolInfoDouble(_Symbol, SYMBOL_VOLUME_MAX);
   if(!FinitePositive(step) || !FinitePositive(minimum) || !FinitePositive(maximum)) return false;
   volume = NormalizeDouble(MathFloor(MathMin(requested, maximum) / step + 1e-9) * step, 8);
   return volume >= minimum && volume <= maximum && volume <= requested + 1e-9;
}

double AlignPrice(double price, double tickSize, bool up)
{
   double units = price / tickSize;
   return NormalizeDouble((up ? MathCeil(units - 1e-9) : MathFloor(units + 1e-9)) * tickSize, _Digits);
}

int OnInit()
{
   // Hard gate: neither demo nor real connected terminals may run this candidate.
   if(!InTester())
   {
      Print("CB research: Strategy Tester only; installed monitoring EA is unchanged.");
      return INIT_FAILED;
   }
   if((SignalTimeframe != PERIOD_M1 && SignalTimeframe != PERIOD_M5) ||
      FastEMA < 1 || SlowEMA <= FastEMA || !FinitePositive(RequestedLots) ||
      StopLossPoints < 1 || TakeProfitPoints < 1 || MaxSpreadPoints < 1 ||
      MaxDeviationPoints < 0 || !FinitePositive(RiskPercent) || RiskPercent > 0.5 ||
      !FinitePositive(MaxDrawdownPercent) || MaxDrawdownPercent > 5.0 ||
      !CommissionConfirmed || !MathIsValidNumber(CommissionPerLot) || CommissionPerLot < 0.0 ||
      ResearchMagic <= 0)
   {
      Print("CB research: invalid inputs; confirm actual commission, M1/M5 and risk limits first.");
      return INIT_PARAMETERS_INCORRECT;
   }
   peakEquity = AccountInfoDouble(ACCOUNT_EQUITY);
   if(!FinitePositive(peakEquity)) return INIT_FAILED;
   fastHandle = iMA(_Symbol, SignalTimeframe, FastEMA, 0, MODE_EMA, PRICE_CLOSE);
   slowHandle = iMA(_Symbol, SignalTimeframe, SlowEMA, 0, MODE_EMA, PRICE_CLOSE);
   if(fastHandle == INVALID_HANDLE || slowHandle == INVALID_HANDLE)
      return INIT_FAILED;
   // Observe a full bar after initialization; do not trade on an arbitrary attach tick.
   lastEvaluatedBar = iTime(_Symbol, SignalTimeframe, 0);
   Print("CB research initialized: tester-only EMA alignment; no profitability/HFT proof.");
   return INIT_SUCCEEDED;
}

void OnTick()
{
   if(!InTester() || halted) return;
   double equity = AccountInfoDouble(ACCOUNT_EQUITY);
   if(!FinitePositive(equity)) { halted = true; return; }
   peakEquity = MathMax(peakEquity, equity);
   if(100.0 * (peakEquity - equity) / peakEquity >= MaxDrawdownPercent)
   {
      halted = true;
      Print("CB research HALTED: equity drawdown entry limit. Existing simulated SL/TP remains.");
      return;
   }
   datetime bar = iTime(_Symbol, SignalTimeframe, 0);
   if(bar <= 0 || bar == lastEvaluatedBar) return;
   // Claim this bar BEFORE any send; no same-bar retries after failures/unknown fills.
   lastEvaluatedBar = bar;
   if(BarsCalculated(fastHandle) < SlowEMA + 5 || BarsCalculated(slowHandle) < SlowEMA + 5) return;
   // Intentionally stricter than the PDF: one account position/pending order, no stacking.
   if(PositionsTotal() != 0 || OrdersTotal() != 0) return;
   if(!TerminalInfoInteger(TERMINAL_TRADE_ALLOWED) || !MQLInfoInteger(MQL_TRADE_ALLOWED) ||
      !AccountInfoInteger(ACCOUNT_TRADE_ALLOWED) || !AccountInfoInteger(ACCOUNT_TRADE_EXPERT)) return;
   if(SymbolInfoInteger(_Symbol, SYMBOL_TRADE_MODE) != SYMBOL_TRADE_MODE_FULL) return;

   MqlTick tick;
   if(!SymbolInfoTick(_Symbol, tick) || !FinitePositive(tick.ask) ||
      !FinitePositive(tick.bid) || tick.ask < tick.bid || !FinitePositive(_Point)) return;
   long quoteAge = (long)TimeCurrent() - (long)tick.time;
   if(quoteAge < 0 || quoteAge > 5) return;
   double spreadPoints = (tick.ask - tick.bid) / _Point;
   if(spreadPoints > MaxSpreadPoints) return;

   // Deliberate source deviation: closed-bar shift=1, not unstable forming-bar shift=0.
   // This is EMA ALIGNMENT, not a newly invented crossover trigger.
   double fast[1], slow[1];
   if(CopyBuffer(fastHandle, 0, 1, 1, fast) != 1 || CopyBuffer(slowHandle, 0, 1, 1, slow) != 1) return;
   if(!FinitePositive(fast[0]) || !FinitePositive(slow[0]) || fast[0] == slow[0]) return;
   bool buy = fast[0] > slow[0];
   double entry = buy ? tick.ask : tick.bid;
   double size = SymbolInfoDouble(_Symbol, SYMBOL_TRADE_TICK_SIZE);
   if(!FinitePositive(size)) return;
   // PDF uses bid-based BUY stops and ask-based SELL stops; retain that convention.
   double sl = AlignPrice(buy ? tick.bid - StopLossPoints * _Point : tick.ask + StopLossPoints * _Point, size, !buy);
   double tp = AlignPrice(buy ? tick.bid + TakeProfitPoints * _Point : tick.ask - TakeProfitPoints * _Point, size, buy);
   double minimumDistance = (double)SymbolInfoInteger(_Symbol, SYMBOL_TRADE_STOPS_LEVEL) * _Point;
   if((buy && (sl >= tick.bid || tp <= tick.ask || tick.bid-sl < minimumDistance || tp-tick.bid < minimumDistance)) ||
      (!buy && (sl <= tick.ask || tp >= tick.bid || sl-tick.ask < minimumDistance || tick.ask-tp < minimumDistance))) return;

   double trialVolume = 0.0;
   if(!RoundVolumeDown(RequestedLots, trialVolume)) return;
   ENUM_ORDER_TYPE side = buy ? ORDER_TYPE_BUY : ORDER_TYPE_SELL;
   double trialLoss = 0.0;
   if(!OrderCalcProfit(side, _Symbol, trialVolume, entry, sl, trialLoss) || !MathIsValidNumber(trialLoss) || trialLoss >= 0.0) return;
   double costPerLot = MathAbs(trialLoss) / trialVolume + CommissionPerLot;
   if(!FinitePositive(costPerLot)) return;
   double budget = equity * RiskPercent / 100.0;
   double lots = 0.0;
   if(!RoundVolumeDown(MathMin(RequestedLots, budget / costPerLot), lots)) return;
   double projectedLoss = 0.0;
   if(!OrderCalcProfit(side, _Symbol, lots, entry, sl, projectedLoss) || projectedLoss >= 0.0 ||
      !MathIsValidNumber(projectedLoss) || MathAbs(projectedLoss) + lots * CommissionPerLot > budget + 1e-8) return;
   double margin = 0.0;
   if(!OrderCalcMargin(side, _Symbol, lots, entry, margin) || !MathIsValidNumber(margin) || margin < 0.0 ||
      margin + MathAbs(projectedLoss) + lots * CommissionPerLot > AccountInfoDouble(ACCOUNT_MARGIN_FREE)) return;

   MqlTradeRequest request = {};
   MqlTradeCheckResult check = {};
   MqlTradeResult result = {};
   request.action = TRADE_ACTION_DEAL;
   request.magic = (ulong)ResearchMagic;
   request.symbol = _Symbol;
   request.volume = lots;
   request.type = side;
   request.price = entry;
   request.sl = sl;
   request.tp = tp;
   request.deviation = (ulong)MaxDeviationPoints;
   request.type_time = ORDER_TIME_GTC;
   long modes = SymbolInfoInteger(_Symbol, SYMBOL_FILLING_MODE);
   if((modes & SYMBOL_FILLING_FOK) == SYMBOL_FILLING_FOK) request.type_filling = ORDER_FILLING_FOK;
   else if((modes & SYMBOL_FILLING_IOC) == SYMBOL_FILLING_IOC) request.type_filling = ORDER_FILLING_IOC;
   else return; // Unsupported broker filling policy: don't guess.
   request.comment = "CB PDF TESTER ONLY";
   if(!OrderCheck(request, check) || check.retcode != TRADE_RETCODE_DONE)
   {
      Print("CB research: precheck rejected, retcode=", check.retcode);
      return;
   }
   // Independent final hard gate immediately before the only order call.
   if(!InTester()) return;
   bool sent = OrderSend(request, result);
   Print("CB research tester send=", sent, " retcode=", result.retcode,
         " order=", result.order, " deal=", result.deal, " bar=", (long)bar);
   // Partial, placed, timeout or ambiguous state must never auto-resubmit.
   if(!sent || result.retcode != TRADE_RETCODE_DONE)
   {
      halted = true;
      Print("CB research HALTED: rejected/partial/unknown submission; inspect tester journal.");
      return;
   }
   if(!PositionSelect(_Symbol) || PositionGetInteger(POSITION_MAGIC) != ResearchMagic ||
      PositionGetDouble(POSITION_SL) <= 0.0 || PositionGetDouble(POSITION_TP) <= 0.0)
   {
      halted = true;
      Print("CB research HALTED: simulated position/protection not confirmed. Inspect tester; no automatic retry.");
   }
}

void OnDeinit(const int reason)
{
   if(fastHandle != INVALID_HANDLE) IndicatorRelease(fastHandle);
   if(slowHandle != INVALID_HANDLE) IndicatorRelease(slowHandle);
}
