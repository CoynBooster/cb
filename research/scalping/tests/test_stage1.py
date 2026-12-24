"""SYNTHETIC engineering fixtures only. Not historical strategy results."""
import csv
from dataclasses import replace
from datetime import datetime,timezone
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace as NS
import unittest
from research.scalping.data import Bar, ClosedBars, Tick, audit, dataset_ticks, digest, load_dataset, read_ticks, utc_ms
from research.scalping.engine import Contract, EquityTrace, Policy, Signal, metrics, simulate
from research.scalping.study import run_study, thresholds
from research.scalping.export_mt5 import export

C=Contract('XAUUSD','USD',1,.01,1,1,1,.01,1,0,'SYNTHETIC unit contract NOT broker settings')
P=Policy(10000,.005,1,0,0,100000,10000,.02,3,0)


def once(side='BUY',stop=2,target=2):
    used=False
    def decision(t,m1,m5):
        nonlocal used
        if not used:used=True;return Signal(side,stop,target,'SYNTHETIC_TEST_ONLY')
    return decision


def ticks(*prices):return [Tick(i*1000,float(v),float(v)+.2) for i,v in enumerate(prices)]


def save(root,rows,synthetic=True,symbol='XAUUSD'):
    f=root/'ticks.csv'
    with f.open('w',newline='') as s:
        w=csv.writer(s);w.writerow(['time_ms','bid','ask']);w.writerows(rows)
    m=dict(symbol=symbol,source='SYNTHETIC UNIT FIXTURE',source_url='test-fixture:not-market-data',
           retrieved_at='2026-12-21T00:00:00Z',license_note='Synthetic engineering test',synthetic=synthetic,
           coverage_reviewed=False,shards=[dict(path=f.name,sha256=digest(f))])
    path=root/'manifest.json';path.write_text(json.dumps(m));return path


class DataTests(unittest.TestCase):
    def test_strict_bad_quotes_dates_and_order(self):
        for rows in [[(0,1,0)],[(0,'nan',1)],[(2,1,2),(1,1,2)],[(1,1,2),(1,1,2)],[(0,0,1)]]:
            with self.subTest(rows=rows),TemporaryDirectory() as d:
                m=save(Path(d),rows);self.assertRaises(ValueError,lambda:list(read_ticks(Path(d)/'ticks.csv')))
        self.assertRaises(ValueError,utc_ms,'2024-01-01T00:00:00')
        self.assertRaises(ValueError,utc_ms,'2024-01-01T00:00:00+02:00')
    def test_equal_time_different_quotes_valid(self):
        with TemporaryDirectory() as d:
            save(Path(d),[(0,1,2),(0,1.1,2.1)])
            self.assertEqual(len(list(read_ticks(Path(d)/'ticks.csv'))),2)
    def test_hash_tampering_rejected(self):
        with TemporaryDirectory() as d:
            m=save(Path(d),[(0,1,2)]);(Path(d)/'ticks.csv').write_text('bad')
            self.assertRaises(ValueError,load_dataset,m)
    def test_nasdaq_canonical_fixture_and_contract_are_supported(self):
        with TemporaryDirectory() as d:
            m=save(Path(d),[(0,1,2)],symbol='NASDAQ')
            manifest,_,_=load_dataset(m)
            self.assertEqual(manifest['symbol'],'NASDAQ')
        Contract('NASDAQ','USD',1,.01,.01,10,.01,.01,100,0,
                 'SYNTHETIC unit contract NOT broker settings').validate()
    def test_cross_shard_duplicates_and_gaps_not_repaired(self):
        with TemporaryDirectory() as d:
            save(Path(d),[(0,1,2),(120000,1,2)]);p=Path(d)/'ticks.csv'
            self.assertEqual(audit([p])['largest_gap_ms'],120000)
            self.assertRaises(ValueError,lambda:list(dataset_ticks([p,p])))
    def test_closed_m1_m5_only_and_no_filled_gap(self):
        m1=ClosedBars(1);m5=ClosedBars(5)
        self.assertEqual(m1.update(Tick(0,100,101)),())
        m1.update(Tick(59999,110,111));bars=m1.update(Tick(60000,900,901))
        self.assertEqual(bars[-1].close,110);self.assertEqual(bars[-1].time_ms,0)
        m1.update(Tick(240000,200,201));self.assertFalse(m1.current.contiguous)
        self.assertEqual(len(m1.history),2)
        m5.update(Tick(0,1,2));self.assertEqual(m5.update(Tick(299999,2,3)),())
        self.assertEqual(len(m5.update(Tick(300000,3,4))),1)
    def test_bar_memory_bounded(self):
        b=ClosedBars(1)
        for i in range(1100):b.update(Tick(i*60000,1,2))
        self.assertEqual(len(b.history),1000)


class FillTests(unittest.TestCase):
    def run_case(self,ts,fn=None,c=C,p=P,swaps=None):return simulate(ts,fn or once(),c,p,swaps or {})
    def test_later_tick_bidask_fees_slippage(self):
        r=self.run_case(ticks(100,100,103),c=replace(C,commission_round_trip_per_lot=1),p=replace(P,slippage=.1))
        t=r['trades'][0];self.assertEqual(t['entry_ms'],1000)
        self.assertAlmostEqual(t['entry'],100.3);self.assertAlmostEqual(t['exit'],102.1)
        self.assertAlmostEqual(t['net_profit'],.8)
        self.assertAlmostEqual(r['ending_equity'],P.initial_equity+t['net_profit'])
        self.assertEqual(r['orders_submitted'],0)
    def test_stop_inside_spread_is_rejected_before_entry(self):
        r=self.run_case(ticks(100,100,100),once(stop=.1,target=2))
        self.assertEqual(r['metrics']['trades'],0)
        self.assertEqual(r['rejections']['invalid_stops_at_fill'],1)
    def test_gap_above_tp_does_not_invent_an_equity_peak(self):
        r=self.run_case(ticks(100,100,1000))
        self.assertLess(r['metrics']['max_drawdown_percent'],.01)
        self.assertAlmostEqual(r['trades'][0]['exit'],102.2)
    def test_delay_waits_next_eligible_quote(self):
        r=self.run_case(ticks(100,100,100,100,104),p=replace(P,delay_ms=2500))
        self.assertEqual(r['trades'][0]['entry_ms'],3000)
        self.assertEqual(r['trades'][0]['modeled_delay_ms'],3000)
    def test_stop_gaps_fill_worse_not_at_stop(self):
        r=self.run_case([Tick(0,100,100.2),Tick(1000,100,100.2),Tick(50000,90,90.2)])
        self.assertEqual(r['trades'][0]['reason'],'data_gap');self.assertEqual(r['trades'][0]['exit'],90)
    def test_stop_and_short_use_correct_quote(self):
        r=self.run_case(ticks(100,100,97));self.assertEqual(r['trades'][0]['reason'],'stop_loss')
        short=self.run_case(ticks(100,100,97),once('SELL'))
        self.assertEqual(short['trades'][0]['entry'],100)
        self.assertEqual(short['trades'][0]['exit'],98)
    def test_spread_rechecked_at_delayed_fill(self):
        r=self.run_case([Tick(0,100,100.2),Tick(1000,100,102)])
        self.assertEqual(r['metrics']['trades'],0);self.assertEqual(r['rejections']['spread_at_fill'],1)
    def test_gap_cancels_pending(self):
        r=self.run_case([Tick(0,100,100.2),Tick(50000,100,100.2)])
        self.assertEqual(r['metrics']['trades'],0);self.assertEqual(r['rejections']['gap_cancelled'],1)
    def test_min_lot_not_forced_or_margin_ignored(self):
        for c,p in [(C,replace(P,initial_equity=1)),(replace(C,margin_per_lot=20000),P)]:
            self.assertEqual(self.run_case(ticks(100,100,103),c=c,p=p)['metrics']['trades'],0)
    def test_risk_never_more_than_half_percent(self):
        self.assertRaises(ValueError,self.run_case,ticks(100),p=replace(P,risk_fraction=.01))
        self.assertRaises(ValueError,self.run_case,ticks(100),c=replace(C,currency='EUR'))
        self.assertRaises(ValueError,self.run_case,ticks(100),c=replace(C,commission_round_trip_per_lot=None))
    def test_costs_can_turn_gross_win_into_loss(self):
        r=self.run_case(ticks(100,100,103),c=replace(C,commission_round_trip_per_lot=7))
        self.assertGreater(r['trades'][0]['gross_profit'],0);self.assertLess(r['metrics']['net_profit'],0)
    def test_no_last_tick_phantom_fill(self):
        r=self.run_case(ticks(100));self.assertEqual(r['metrics']['trades'],0);self.assertTrue(r['unfilled_signal'])
    def test_time_exit_and_end_flatten(self):
        r=self.run_case(ticks(100,100,100),p=replace(P,max_hold_ms=1000))
        self.assertEqual(r['trades'][0]['reason'],'time_exit')
        r=self.run_case(ticks(100,100));self.assertEqual(r['trades'][0]['reason'],'end_of_data')
    def test_explicit_swap_no_implicit_zero(self):
        ts=[Tick(0,100,100.2),Tick(1000,100,100.2),Tick(86400001,100,100.2)]
        p=replace(P,max_gap_ms=100000000,max_hold_ms=100000000)
        self.assertRaises(ValueError,self.run_case,ts,p=p)
        r=self.run_case(ts,p=p,swaps={'1970-01-02':{'BUY':-3,'SELL':-4}})
        self.assertEqual(r['metrics']['total_swap'],-3)
        self.assertAlmostEqual(r['ending_equity']-P.initial_equity,r['metrics']['net_profit'])
    def test_daily_loss_and_streak_stop_new_entries(self):
        def always(*args):return Signal('BUY',1,2,'SYNTHETIC_TEST_ONLY')
        r=self.run_case(ticks(100,100,98,98,98,96,96,96),always,p=replace(P,max_loss_streak=1))
        self.assertEqual(r['metrics']['trades'],1)
        r=self.run_case(ticks(100,100,98,98,98,96,96),always,p=replace(P,daily_loss_fraction=.0001))
        self.assertEqual(r['metrics']['trades'],1)
    def test_callback_cannot_see_future_bar(self):
        def check(t,b1,b5):
            self.assertTrue(all(b.time_ms+60000<=t.time_ms for b in b1))
            self.assertTrue(all(b.time_ms+300000<=t.time_ms for b in b5))
        self.run_case([Tick(i*1000,100,100.2) for i in range(700)],check)
    def test_drawdown_and_profit_factor_not_win_rate_alone(self):
        e=EquityTrace(100);e.append(110);e.append(90)
        r=metrics([dict(net_profit=x,commission=0,swap=0,exit_ms=100,entry_ms=0) for x in [1]*9+[-20]],e,100)
        self.assertEqual(r['win_rate_percent'],90);self.assertLess(r['net_profit'],0)
        self.assertAlmostEqual(r['profit_factor'],.45);self.assertAlmostEqual(r['max_drawdown_percent'],100*20/110)


class StudyTests(unittest.TestCase):
    def test_final_locked_and_once_only_including_failure(self):
        with TemporaryDirectory() as d:
            p=Path(d);m=save(p,[(utc_ms('2024-01-01T00:00:00Z'),100,100.2),(utc_ms('2024-01-01T00:00:01Z'),100,100.2)])
            kw=dict(split='final',study_id='test',strategy_code_sha256='a'*64,ledger_dir=p/'ledger')
            self.assertRaises(ValueError,run_study,m,lambda:once(),C,P,{},**kw)
            r=run_study(m,lambda:once(),C,P,{},allow_final=True,**kw)
            self.assertEqual(r['verdict'],'INCOMPLETE_NOT_QUALIFIED')
            self.assertRaises(FileExistsError,run_study,m,lambda:once(),C,P,{},allow_final=True,**kw)
    def test_splits_and_double_slippage(self):
        with TemporaryDirectory() as d:
            p=Path(d);t=utc_ms('2022-01-01T00:00:00Z');m=save(p,[(t,100,100.2),(t+1000,100,100.2),(t+2000,103,103.2)])
            r=run_study(m,lambda:once(),C,replace(P,slippage=.1),{},split='validation',study_id='test',strategy_code_sha256='a'*64,ledger_dir=p/'ledger')
            self.assertGreater(r['results']['baseline']['metrics']['net_profit'],r['results']['double_slippage']['metrics']['net_profit'])
            self.assertEqual(r['verdict'],'INCOMPLETE_NOT_QUALIFIED')
    def test_thresholds_exact_boundaries(self):
        good=dict(profit_factor=1.2,max_drawdown_percent=14.99,trades=300,net_profit=1)
        self.assertTrue(all(thresholds({'metrics':good},{'metrics':good}).values()))
        bad={**good,'max_drawdown_percent':15,'trades':299,'profit_factor':None}
        self.assertFalse(all(thresholds({'metrics':bad},{'metrics':good}).values()))


class ExportTests(unittest.TestCase):
    def fake(self):
        return NS(ACCOUNT_TRADE_MODE_DEMO=0,COPY_TICKS_ALL=0,
          account_info=lambda:NS(login=1,server='TEST',trade_mode=0,currency='USD'),
          terminal_info=lambda:NS(connected=True),symbol_info=lambda s:NS(visible=True,point=.01,trade_tick_size=.01,trade_tick_value_loss=1,volume_min=.01,volume_max=1,volume_step=.01,trade_stops_level=0),
          copy_ticks_range=lambda *a:[{'time_msc':1000,'bid':100,'ask':100.2}])
    def test_export_readonly_provenance_no_credentials(self):
        with TemporaryDirectory() as d:
            out=Path(d)/'private'
            export(self.fake(),{'LOGIN':'1','SERVER':'TEST','APP_URL':'unused'},'XAUUSD','XAUUSD',datetime.fromtimestamp(0,timezone.utc),datetime.fromtimestamp(2,timezone.utc),out)
            m=(out/'manifest.json').read_text();self.assertNotIn('LOGIN',m);self.assertNotIn('APP_URL',m)
            loaded,paths,h=load_dataset(out/'manifest.json');self.assertFalse(loaded['coverage_reviewed'])
            self.assertEqual(audit(paths)['ticks'],1)
    def test_nasdaq_export_uses_exact_terminal_symbol_and_canonical_label(self):
        with TemporaryDirectory() as d:
            out=Path(d)/'private'
            export(self.fake(),{'LOGIN':'1','SERVER':'TEST'},'USTEC','NASDAQ',
                   datetime.fromtimestamp(0,timezone.utc),datetime.fromtimestamp(2,timezone.utc),out)
            manifest=json.loads((out/'manifest.json').read_text())
            self.assertEqual(manifest['symbol'],'NASDAQ')
            self.assertEqual(manifest['broker_symbol'],'USTEC')
    def test_export_wrong_account_and_empty_history_rejected(self):
        with TemporaryDirectory() as d:
            args=('XAUUSD','XAUUSD',datetime.fromtimestamp(0,timezone.utc),datetime.fromtimestamp(2,timezone.utc),Path(d)/'private')
            self.assertRaises(ValueError,export,self.fake(),{'LOGIN':'2','SERVER':'TEST'},*args)
            fake=self.fake();fake.copy_ticks_range=lambda *a:[]
            self.assertRaises(ValueError,export,fake,{'LOGIN':'1','SERVER':'TEST'},*args)
            self.assertFalse((Path(d)/'private'/'manifest.json').exists())

if __name__=='__main__':unittest.main()
