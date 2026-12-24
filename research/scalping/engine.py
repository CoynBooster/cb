"""Offline single-symbol USD-CFD test engine. No broker, terminal or AI imports.

Historical contract specs are explicit scenarios, not inferred from current leverage.
Only a strategy callback is supported; Stage 1 ships no strategy optimizer/library.
"""
from dataclasses import asdict, dataclass
from datetime import datetime, timezone
import math
from .data import ClosedBars, number


@dataclass(frozen=True)
class Contract:
    symbol: str
    currency: str
    usd_per_price_per_lot: float
    price_tick_size: float
    volume_min: float
    volume_max: float
    volume_step: float
    minimum_stop_distance: float
    margin_per_lot: float
    commission_round_trip_per_lot: float
    source_note: str

    def validate(self):
        if self.symbol not in ('XAUUSD', 'NASDAQ', 'BTCUSD') or self.currency != 'USD' or not self.source_note:
            raise ValueError('Explicit USD CFD symbol/cost provenance required')
        for name in ('usd_per_price_per_lot', 'price_tick_size', 'volume_min', 'volume_max', 'volume_step', 'margin_per_lot'):
            if number(getattr(self, name), name, minimum=0) <= 0: raise ValueError(f'{name} must be positive')
        for name in ('minimum_stop_distance', 'commission_round_trip_per_lot'):
            number(getattr(self, name), name, minimum=0)
        if self.volume_min > self.volume_max: raise ValueError('Volume bounds crossed')


@dataclass(frozen=True)
class Policy:
    initial_equity: float
    risk_fraction: float
    max_spread: float  # absolute price units, not ambiguous points
    slippage: float  # adverse absolute price change, EACH side
    delay_ms: int
    max_hold_ms: int
    max_gap_ms: int
    daily_loss_fraction: float
    max_loss_streak: int
    cooldown_ms: int

    def validate(self):
        for name, v in asdict(self).items(): number(v, name, minimum=0)
        if not 0 < self.risk_fraction <= .005: raise ValueError('Risk must be >0 and <=0.5%')
        if not 0 < self.daily_loss_fraction < 1 or min(self.initial_equity, self.max_spread, self.max_hold_ms, self.max_gap_ms, self.max_loss_streak) <= 0:
            raise ValueError('Positive account/limits required')
        for name in ('delay_ms', 'max_hold_ms', 'max_gap_ms', 'max_loss_streak', 'cooldown_ms'):
            if type(getattr(self, name)) is not int: raise ValueError('Integer timing/streak values required')


@dataclass(frozen=True)
class Signal:
    side: str
    stop_distance: float
    target_distance: float
    strategy_id: str

    def validate(self):
        if self.side not in ('BUY', 'SELL') or not self.strategy_id: raise ValueError('Invalid strategy signal')
        for v in (self.stop_distance, self.target_distance):
            if number(v, 'protective distance', minimum=0) <= 0: raise ValueError('SL/TP required')


class EquityTrace:
    def __init__(self, initial): self.peak=initial; self.drawdown=0.
    def append(self, equity):
        self.peak=max(self.peak,equity)
        self.drawdown=max(self.drawdown,(self.peak-equity)/self.peak*100 if self.peak>0 else 100)


def metrics(trades, equity_path, initial):
    profits = [t['net_profit'] for t in trades]
    gains = sum(max(p, 0) for p in profits); losses = -sum(min(p, 0) for p in profits)
    dd = equity_path.drawdown; streak = worst = 0
    for p in profits:
        streak = streak+1 if p < 0 else 0; worst = max(worst, streak)
    wins = [p for p in profits if p > 0]; lost = [p for p in profits if p < 0]
    return dict(trades=len(trades), win_rate_percent=len(wins)/len(profits)*100 if profits else None,
                net_profit=sum(profits), profit_factor=gains/losses if losses else None,
                profit_factor_note='no losing trades; undefined, not automatic pass' if not losses else None,
                max_drawdown_percent=dd, longest_losing_streak=worst,
                average_win=sum(wins)/len(wins) if wins else None,
                average_loss=sum(lost)/len(lost) if lost else None,
                total_commission=sum(t['commission'] for t in trades),
                total_swap=sum(t['swap'] for t in trades),
                median_hold_ms=sorted(t['exit_ms']-t['entry_ms'] for t in trades)[len(trades)//2] if trades else None)


def simulate(ticks, decide, contract, policy, swap_by_utc_date, *, start_ms=0, end_ms=2**63-1):
    """decide(tick, CLOSED M1 tuple, CLOSED M5 tuple) -> Signal|None.

    Signals may be attempted only on a later tick after configured latency. One
    pending/position max, adverse slippage both sides, bid/ask valuation. No fill
    at an unobserved intratick price. Gaps cancel pending/close open at next quote.
    Daily loss/streak gate new entries only; broker stops continue. Swap requires
    explicit signed USD/lot values for EVERY UTC rollover crossed while open.
    """
    contract.validate(); policy.validate()
    cash = policy.initial_equity; pos = pending = None; trades=[]; path=EquityTrace(cash); rejected={}
    m1=ClosedBars(1); m5=ClosedBars(5); last=None; day=None; day_start=cash; loss_streak=0; last_exit=-10**30
    def reject(reason): rejected[reason] = rejected.get(reason, 0)+1
    def close(t, price, why):
        nonlocal cash,pos,loss_streak,last_exit
        sign = 1 if pos['side']=='BUY' else -1
        rounding=math.floor if sign==1 else math.ceil
        fill = rounding((price-sign*policy.slippage)/contract.price_tick_size)*contract.price_tick_size
        if fill <= 0: raise ValueError('Slippage produces nonpositive price')
        gross=(fill-pos['entry'])*sign*pos['volume']*contract.usd_per_price_per_lot
        fee=pos['volume']*contract.commission_round_trip_per_lot
        cash+=gross-fee/2
        net=gross-fee+pos['swap']
        trades.append(dict(**pos,exit_ms=t.time_ms,exit=fill,reason=why,gross_profit=gross,commission=fee,net_profit=net))
        loss_streak=loss_streak+1 if net < 0 else 0; last_exit=t.time_ms; pos=None
    for t in ticks:
        if last and t.time_ms < last.time_ms: raise ValueError('Unsorted ticks')
        if t.time_ms >= end_ms: break
        b1=m1.update(t); b5=m5.update(t)
        if t.time_ms < start_ms: last=t; continue
        gap=last is not None and t.time_ms-last.time_ms > policy.max_gap_ms
        current_day=datetime.fromtimestamp(t.time_ms/1000,timezone.utc).date().isoformat()
        if day != current_day:
            # Anchor BEFORE this tick's realized exits; retain overnight equity.
            day=current_day; day_start=cash; loss_streak=0
            if pos:
                q=t.bid if pos['side']=='BUY' else t.ask
                day_start+=(q-pos['entry'])*(1 if pos['side']=='BUY' else -1)*pos['volume']*contract.usd_per_price_per_lot
        if pos:
            # UTC rollover is explicit test convention; broker schedules must be
            # converted by the importer incl DST/triple days, not guessed here.
            old=pos['swap_day']
            from datetime import date,timedelta
            while old < current_day:
                old=(date.fromisoformat(old)+timedelta(days=1)).isoformat()
                rates=swap_by_utc_date.get(old)
                if not isinstance(rates,dict) or pos['side'] not in rates: raise ValueError('Missing dated rollover swap cost')
                amount=number(rates[pos['side']], 'swap')*pos['volume']; cash+=amount;pos['swap']+=amount
            pos['swap_day']=current_day
        if gap and pending: reject('gap_cancelled');pending=None
        if pos:
            sign=1 if pos['side']=='BUY' else -1; q=t.bid if sign==1 else t.ask
            unrealized=(q-pos['entry'])*sign*pos['volume']*contract.usd_per_price_per_lot
            # TP fills are conservatively capped. Never create an unrealizable
            # equity high above that cap before booking the same tick's exit.
            mark=q
            if not gap and (q-pos['tp'])*sign>=0: mark=pos['tp']
            mark_pnl=(mark-pos['entry'])*sign*pos['volume']*contract.usd_per_price_per_lot
            path.append(cash+mark_pnl-pos['volume']*contract.commission_round_trip_per_lot/2)
            if gap: close(t,q,'data_gap')
            elif (q-pos['sl'])*sign<=0: close(t,q,'stop_loss')
            elif (q-pos['tp'])*sign>=0: close(t,pos['tp'],'take_profit')
            elif t.time_ms-pos['entry_ms']>=policy.max_hold_ms: close(t,q,'time_exit')
        liquid=cash
        if pos:
            q=t.bid if pos['side']=='BUY' else t.ask
            liquid+=(q-pos['entry'])*(1 if pos['side']=='BUY' else -1)*pos['volume']*contract.usd_per_price_per_lot-pos['volume']*contract.commission_round_trip_per_lot/2
        blocked=liquid<=0 or liquid<=day_start*(1-policy.daily_loss_fraction) or loss_streak>=policy.max_loss_streak
        if blocked and pending: reject('account_limit');pending=None
        if pending and t.time_ms>=pending['due']:
            sig=pending['signal']; sign=1 if sig.side=='BUY' else -1
            if t.ask-t.bid > policy.max_spread: reject('spread_at_fill')
            else:
                reference=t.ask if sign==1 else t.bid
                grid=contract.price_tick_size
                entry=(math.ceil if sign==1 else math.floor)((reference+sign*policy.slippage)/grid)*grid
                sl=(math.floor if sign==1 else math.ceil)((reference-sign*sig.stop_distance)/grid)*grid
                tp=(math.ceil if sign==1 else math.floor)((reference+sign*sig.target_distance)/grid)*grid
                # Include adverse stop execution slippage plus up to one exit-grid tick.
                loss_per_lot=(abs(entry-sl)+policy.slippage+grid)*contract.usd_per_price_per_lot+contract.commission_round_trip_per_lot
                budget=max(0,cash)*policy.risk_fraction
                raw=min(contract.volume_max,budget/loss_per_lot,max(0,cash)/contract.margin_per_lot)
                volume=math.floor(raw/contract.volume_step)*contract.volume_step
                # Broker protection is measured from executable liquidation
                # quote, not entry-side ask/bid. An SL inside spread is invalid.
                quote=t.bid if sign==1 else t.ask
                if ((quote-sl)*sign < contract.minimum_stop_distance or (tp-quote)*sign < contract.minimum_stop_distance
                    or (quote-sl)*sign <= 0 or (tp-quote)*sign <= 0): reject('invalid_stops_at_fill')
                elif volume<contract.volume_min or volume*loss_per_lot>budget+1e-8: reject('risk_or_margin')
                elif min(sl,tp,entry)<=0: reject('protective_price')
                else:
                    fee=volume*contract.commission_round_trip_per_lot
                    pos=dict(side=sig.side,entry_ms=t.time_ms,entry=entry,sl=sl,tp=tp,volume=volume,strategy_id=sig.strategy_id,
                             swap=0.,swap_day=current_day,decision_ms=pending['decision_ms'],modeled_delay_ms=t.time_ms-pending['decision_ms'])
                    cash-=fee/2
            pending=None
        # The callback gets no future ticks or unfinished candles. Tests/strategies
        # are trusted reviewed Python, not untrusted browser expressions.
        if not pos and not pending and not blocked and not gap and t.time_ms-last_exit>=policy.cooldown_ms:
            sig=decide(t,b1,b5)
            if sig:
                sig.validate()
                if min(sig.stop_distance,sig.target_distance)<contract.minimum_stop_distance: reject('broker_stop_distance')
                elif t.ask-t.bid>policy.max_spread: reject('spread_at_signal')
                else: pending=dict(signal=sig,due=t.time_ms+policy.delay_ms,decision_ms=t.time_ms)
        path.append(liquid if pos is None else cash+(t.bid-pos['entry'] if pos['side']=='BUY' else pos['entry']-t.ask)*pos['volume']*contract.usd_per_price_per_lot-pos['volume']*contract.commission_round_trip_per_lot/2)
        last=t
    if pos:
        q=last.bid if pos['side']=='BUY' else last.ask
        close(last,q,'end_of_data');path.append(cash)
    return dict(metrics=metrics(trades,path,policy.initial_equity),trades=trades,rejections=rejected,
                ending_equity=cash,unfilled_signal=bool(pending),orders_submitted=0,
                mode='offline-cost-scenario',limitations=['USD linear CFD, constant contract/margin scenario; not historical broker reconstruction',
                'No queue/market impact/partial fills; adverse fixed slippage and entry delay are scenarios, not measured execution',
                'Historical spread from supplied bid/ask; no fabricated ticks',
                'Position management variants, news/session feed and strategy library deferred to later stages'])
