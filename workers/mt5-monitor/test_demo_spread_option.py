"""Only demo maximum-spread ceiling is optional, never real costs or account gates."""
from dataclasses import replace
import tempfile
import unittest
from pathlib import Path
from demo_scalper import plan_demo_order
import test_demo_scalper as scalper
import test_demo_order_adapter as adapter
from outbound_worker import validate_config

class SpreadOptionTests(unittest.TestCase):
    def test_explicit_false_allows_large_spread_candidate_without_changing_costs(self):
        f=scalper.fixture();f['account']['equity']=10000;f['analysis']['atr']=3;f['tick']['ask']=2000.5
        self.assertIn('spread',plan_demo_order(**f)['reason'])
        f['policy']=replace(f['policy'],spread_filter_enabled=False)
        result=plan_demo_order(**f)
        self.assertTrue(result['accepted']);self.assertGreater(result['modeledRoundTripCost'],0)
        self.assertLessEqual(result['modeledLoss'],result['budget'])
    def test_false_does_not_ignore_cost_target_or_missing_fee(self):
        f=scalper.fixture();f['policy']=replace(f['policy'],spread_filter_enabled=False);f['account']['equity']=10000
        f['tick']['ask']=2020
        self.assertFalse(plan_demo_order(**f)['accepted'])
        del f['spec']['commissionRoundTurnPerLot']
        self.assertFalse(plan_demo_order(**f)['accepted'])
    def test_string_false_and_other_nonboolean_policies_rejected(self):
        for bad in ['false',0,None]:
            f=scalper.fixture();f['policy']=replace(f['policy'],spread_filter_enabled=bad)
            self.assertFalse(plan_demo_order(**f)['accepted'])
    def test_crossed_stale_or_real_still_rejected_when_filter_off(self):
        for change in ['crossed','stale','real']:
            f=scalper.fixture();f['policy']=replace(f['policy'],spread_filter_enabled=False)
            if change=='crossed':f['tick']['bid']=3000
            elif change=='stale':f['tick']['timeMs']-=3000
            else:f['account']['demo']=False
            self.assertFalse(plan_demo_order(**f)['accepted'])
    def test_adapter_default_on_explicit_false_dryrun_and_real_gate(self):
        with tempfile.TemporaryDirectory() as d:
            broker=adapter.FakeBroker();broker.tick.ask=2000.5
            a=adapter.DemoOrderAdapter(broker,str(Path(d)/'test.sqlite'),login='123',server='ExactDemo',symbol='XAUUSD',clock=lambda:adapter.NOW,commission_round_turn_per_lot=7)
            p=adapter.plan();p['entry']=2000.5
            try:
                with self.assertRaisesRegex(ValueError,'spread'):a.submit(p)
                self.assertEqual(a.submit(p,spread_filter_enabled=False)['status'],'DRY_RUN')
                self.assertEqual(broker.sent,[])
                broker.account.trade_mode=2
                with self.assertRaisesRegex(ValueError,'DEMO'):a.submit(p,spread_filter_enabled=False)
            finally:a.close()
    def test_worker_reports_and_passes_explicit_false_to_planner_and_adapter(self):
        import test_outbound_worker as fixtures
        from unittest.mock import patch
        original=fixtures.OutboundTests()
        fixtures.OutboundTests.setUp(original)
        try:
            original.worker.config['SPREAD_FILTER_ENABLED']=False
            report=original.worker.collect()
            self.assertIs(report['spreadFilterEnabled'],False)
            import outbound_worker
            actual=outbound_worker.plan_demo_order
            policies=[]
            def planner(**kwargs):
                policies.append(kwargs['policy'].spread_filter_enabled)
                return actual(**kwargs)
            submit=original.worker.adapter.submit
            flags=[]
            def adapter_call(*args,**kwargs):
                flags.append(kwargs['spread_filter_enabled'])
                return submit(*args,**kwargs)
            with patch.object(outbound_worker,'plan_demo_order',side_effect=planner),patch.object(original.worker.adapter,'submit',side_effect=adapter_call):
                result=original.worker._evaluate(fixtures.OutboundTests.command(original,'EVALUATE'),report)
            self.assertEqual(result['status'],'DRY_RUN');self.assertEqual(policies,[False]);self.assertEqual(flags,[False])
            self.assertEqual(original.terminal.sent,[])
        finally:fixtures.OutboundTests.tearDown(original)
    def test_saved_config_accepts_only_boolean_with_default_protection(self):
        c={'APP_URL':'https://app.invalid','LOGIN':'123','SERVER':'ExactDemo','SYMBOL':'XAUUSD','TERMINAL_PATH':'terminal.exe','STATE_DIRECTORY':'unused','COMMISSION_PER_LOT':7}
        self.assertEqual(validate_config(c).get('SPREAD_FILTER_ENABLED',True),True)
        self.assertFalse(validate_config({**c,'SPREAD_FILTER_ENABLED':False})['SPREAD_FILTER_ENABLED'])
        for bad in ['false',0,None]:
            with self.assertRaises(ValueError):validate_config({**c,'SPREAD_FILTER_ENABLED':bad})
