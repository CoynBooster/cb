"""Recorded-price feasibility test, not strategy selection or a full holdout run.

Reads first FOUR chronological 2023 source weeks (no best-week selection), existing
unchanged EMA9/21 RSI14 ten-bar breakout ATR1.5 RR1.5 candidate. UTC 07-20
entry window/max5min hold is an explicit experiment, not a news safety assertion.
Raw tick rows are retained, no synthetic/interpolated prices, four frozen scenarios.
"""
import argparse
from collections import Counter
from dataclasses import asdict, replace
from datetime import datetime, timezone
import csv
import gzip
import hashlib
import json
from pathlib import Path
import sys
import time
from .data import Tick, digest, number
from .engine import Contract, Policy, Signal, simulate

ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/'workers/mt5-monitor'))
from demo_scalper import analyze_m1

SOURCE_COMMIT='cb5bc39ec690ea3eea6f78fc89fb345245b0a2e5'
EXPECTED=[
'401c5162571a9edd9c2e824b23caba9d186cac75a19063a0832b804818290aef',
'c7fcbfeacc7611fd20f51dbb769961acd3057a7ceb90676d89a8087b76282731',
'74fb89d08ac0876d8fbc3716ea41b0f62aafa0469b6e83d0fe75380864d89b5f',
'99e2bb5718a2ea905f6e2bb637b1ec1a58c2db420acfd3e5716f16c8c0f6cb8c']


def recorded_ticks(paths, audit):
    last=None;previous_row=None
    for path in paths:
        with gzip.open(path,'rt',newline='',encoding='utf-8') as f:
            r=csv.DictReader(f)
            if r.fieldnames!=['timestamp','ask','bid','ask_volume','bid_volume']:raise ValueError('Unexpected recorded source schema')
            for row in r:
                dt=datetime.fromisoformat(row['timestamp']).replace(tzinfo=timezone.utc)
                tick=Tick(int(dt.timestamp()*1000),float(row['bid']),float(row['ask']))
                number(tick.bid,'bid',minimum=0);number(tick.ask,'ask',minimum=0)
                if tick.bid<=0 or tick.ask<tick.bid or last and tick.time_ms<last.time_ms:raise ValueError('Invalid source quote/order')
                for k in ('ask_volume','bid_volume'):number(float(row[k]),k,minimum=0)
                if last:
                    audit['max_gap_ms']=max(audit['max_gap_ms'],tick.time_ms-last.time_ms)
                    audit['same_ms_updates']+=tick.time_ms==last.time_ms
                    audit['consecutive_same_quote_time']+=tick==last
                    audit['exact_repeated_source_rows']+=row==previous_row
                audit['ticks']+=1;audit['last_utc']=dt.isoformat();audit.setdefault('first_utc',dt.isoformat())
                yield tick
                last=tick;previous_row=row


class ExistingCandidate:
    def __init__(self):self.last_bar=None;self.counts=Counter()
    def __call__(self,t,m1,m5):
        if not m1 or m1[-1].time_ms==self.last_bar:return None
        self.last_bar=m1[-1].time_ms
        # Explicit intraday experiment avoids falsely assuming free overnight swaps.
        hour=(t.time_ms//3600000)%24
        if not 7<=hour<20:self.counts['outside_utc_entry_window']+=1;return None
        bars=[dict(time=b.time_ms//1000,open=b.open,high=b.high,low=b.low,close=b.close) for b in m1[-120:]]
        a=analyze_m1(bars,t.time_ms)
        if a['signal']=='WAIT':self.counts['WAIT']+=1;return None
        distance=1.5*a['atr'];target=1.5*distance
        # Same spread+commission-to-target ceiling as existing live candidate.
        if ((t.ask-t.bid)*100+7)>target*100*.2:
            self.counts['cost_target_rejected']+=1;return None
        self.counts[a['signal']]+=1
        return Signal(a['signal'],distance,target,'existing-m1-ema9-21-rsi14-breakout-atr-v1')


def run(data_dir,out):
    paths=[Path(data_dir)/f'XAUUSD_2023_w{i:02d}.csv.gz' for i in range(1,5)]
    for p,h in zip(paths,EXPECTED):
        if digest(p)!=h:raise ValueError('Recorded dataset hash differs; review before rerun')
    # Explicit scenario, NOT verified historical Exness specifications.
    c=Contract('XAUUSD','USD',100,.01,.01,100,.01,0,1000,7,
               'Scenario: 100oz/lot, .01 min/step, .01 grid; owner-reported current $7 round-trip/lot; $1000 margin/lot assumed, NOT historical broker reconstruction')
    p=Policy(10,.005,.30,.05,250,300000,60000,.02,3,60000)
    report=dict(source='Public third-party compilation claiming Dukascopy recorded XAUUSD ticks',
        source_url='https://github.com/Touhid-HZ/xauusd-tick-data-2023',source_commit=SOURCE_COMMIT,
        files=[dict(name=f.name,sha256=h) for f,h in zip(paths,EXPECTED)],
        runner_sha256=digest(__file__),strategy_sha256=digest(ROOT/'workers/mt5-monitor/demo_scalper.py'),
        artificial_market_prices=False,broker_orders_submitted=0,
        study='First four chronological 2023 files; feasibility sample, NOT optimized strategy selection or 2020-present result',
        contract=asdict(c),base_policy=asdict(p),runs={},
        untouched_holdout='2024 dataset downloaded but no strategy evaluation run on it. 2024-2026 final not consumed.',
        limitations=['Third-party prices not independently attested against original archives; bid/ask validated and hashes pinned',
          'Different broker/feed, not Exness history; contracts/slippage/delay/margin are explicit scenarios',
          'M1 original candidate only; M5 bars available but M5 confirmation not added',
          'No historic news calendar; intraday UTC window not proof of news safety',
          'No BE/trailing/partial-close, optimization, Bitcoin or full-year results',
          'Tick duplicates retained/audited; no reconstructed candle-only market paths',
          'Baseline and double-slippage four scenarios fixed before observing results; no parameter tuning'])
    for balance in (10,500):
        for mult in (1,2):
            policy=replace(p,initial_equity=balance,slippage=p.slippage*mult)
            audit=dict(ticks=0,max_gap_ms=0,same_ms_updates=0,consecutive_same_quote_time=0,exact_repeated_source_rows=0)
            fn=ExistingCandidate();start=time.perf_counter()
            result=simulate(recorded_ticks(paths,audit),fn,c,policy,{})
            key=f'USD{balance}_slippage_x{mult}'
            report['runs'][key]=dict(starting_deposit=balance,**result,audit=audit,signal_counts=dict(fn.counts),runtime_seconds=round(time.perf_counter()-start,3))
            Path(out).parent.mkdir(parents=True,exist_ok=True)
            Path(out).write_text(json.dumps(report,indent=2,allow_nan=False),encoding='utf-8')
            print(key,json.dumps(result['metrics']),flush=True)
    return report

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('data_dir');p.add_argument('--out',required=True)
    a=p.parse_args();run(a.data_dir,a.out)
