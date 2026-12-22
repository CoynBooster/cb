"""Complete mock-broker cycles, not real MT5 fills or profitability evidence."""
from dataclasses import replace
from types import SimpleNamespace as NS
from unittest.mock import patch
import unittest
import test_reconcile_closed as closure
import test_outbound_worker as fixtures
import test_demo_scalper as planner
from demo_scalper import plan_demo_order
from outbound_worker import demo_policy,validate_config

class DemoPolicyTests(unittest.TestCase):
    def test_explicit_local_policy_defaults_and_higher_demo_risk_consent(self):
        self.assertEqual(demo_policy({}).risk_percent,.25)
        self.assertEqual(demo_policy({'DEMO_RISK_PERCENT':.5}).risk_percent,.5)
        with self.assertRaises(ValueError):demo_policy({'DEMO_RISK_PERCENT':1})
        self.assertEqual(demo_policy({'DEMO_RISK_PERCENT':1,'DEMO_HIGH_RISK_ACCEPTED':True}).risk_percent,1)
        for risk in [0,3,'1',float('nan')]:
            with self.assertRaises(ValueError):demo_policy({'DEMO_RISK_PERCENT':risk,'DEMO_HIGH_RISK_ACCEPTED':True})
    def test_fixed_lot_does_not_shrink_silently_or_bypass_budget(self):
        f=planner.fixture();f['policy']=replace(f['policy'],fixed_lots=.01)
        result=plan_demo_order(**f);self.assertTrue(result['accepted']);self.assertEqual(result['volume'],.01)
        self.assertEqual(result['sizingMode'],'fixed')
        f['policy']=replace(f['policy'],fixed_lots=1)
        result=plan_demo_order(**f);self.assertFalse(result['accepted']);self.assertGreater(result['requestedLotRisk'],result['riskBudget'])
    def test_minimum_lot_rejection_contains_actual_numbers(self):
        f=planner.fixture();f['account']['equity']=10
        result=plan_demo_order(**f);self.assertFalse(result['accepted'])
        self.assertEqual(result['riskBudget'],.025);self.assertGreater(result['minimumLotRisk'],.025)
    def test_higher_explicit_budget_permits_otherwise_unaffordable_fixed_demo_size(self):
        f=planner.fixture();f['policy']=replace(f['policy'],fixed_lots=.05)
        self.assertFalse(plan_demo_order(**f)['accepted'])
        f['policy']=replace(f['policy'],risk_percent=1)
        value=plan_demo_order(**f);self.assertTrue(value['accepted']);self.assertEqual(value['volume'],.05)
        self.assertLessEqual(value['modeledLoss'],value['budget'])

class RepeatCycleTests(unittest.TestCase):
    def setUp(self):
        closure.ReconcileClosedTests.setUp(self)
        self.worker.config['DEMO_REPEAT_ENABLED']=True
    def command(self,*a,**kw):return fixtures.OutboundTests.command(self,*a,**kw)
    def request(self):return closure.ReconcileClosedTests.request(self)
    def tearDown(self):closure.ReconcileClosedTests.tearDown(self)
    def watch(self):return {**self.request(),'watchOpen':True}
    def test_full_cycle_does_not_send_second_order_until_verified_close_and_new_signal(self):
        self.terminal.positions=(NS(ticket=11,symbol='XAUUSD',magic=self.worker.adapter.magic,sl=self.original['sl'],tp=self.original['tp'],type=0,volume=self.original['volume'],price_open=2000.1,price_current=2000.1,profit=0,swap=0,time=fixtures.NOW//1000),)
        value=self.worker.handle(self.watch(),stopped=False)
        self.assertEqual(value['status'],'WAIT');self.assertEqual(value['reason'],'POSITION_OPEN');self.assertEqual(len(self.terminal.sent),1)
        self.worker.acknowledge(value['commandId'])
        self.terminal.positions=()
        req={**self.watch(),'id':'33333333-3333-4333-8333-333333333333'}
        result=self.worker.handle(req,stopped=False)
        self.assertEqual(result['status'],'RECONCILED');self.assertAlmostEqual(result['netProfit'],-.26)
        self.assertEqual(len(self.terminal.sent),1)
        self.worker.acknowledge(req['id'])
        now=fixtures.NOW+61000
        self.worker.clock=lambda:now;self.worker.adapter.clock=lambda:now
        self.terminal.tick.time_msc=now
        self.terminal.bars=[{**b,'time':b['time']+60} for b in self.terminal.bars]
        # Fake broker second order has its own identity, like real separate fill.
        self.terminal.response.order=21;self.terminal.response.deal=22
        next_cmd={**self.command('DEMO_ENTRY','44444444-4444-4444-8444-444444444444'),'expiresAtMs':now+30000}
        entry=self.worker.handle(next_cmd,stopped=False)
        self.assertEqual(entry['status'],'ACKNOWLEDGED');self.assertEqual(entry['order'],'21');self.assertEqual(len(self.terminal.sent),2)
        self.assertIsNone(self.worker.handle(next_cmd,stopped=False));self.assertEqual(len(self.terminal.sent),2)
    def test_repeat_watch_disabled_or_unmatched_exposure_does_not_release(self):
        self.worker.config['DEMO_REPEAT_ENABLED']=False
        self.assertEqual(self.worker._watch_reconcile(self.watch())['reason'],'LOCAL_DISARMED')
        self.worker.config['DEMO_REPEAT_ENABLED']=True
        self.terminal.positions=(NS(ticket=999,symbol='XAUUSD',magic=self.worker.adapter.magic,sl=1,tp=2),)
        self.assertEqual(self.worker._watch_reconcile(self.watch())['status'],'BLOCKED')
        self.assertEqual(len(self.terminal.sent),1)
    def test_risk_config_applies_at_broker_adapter_not_only_planner(self):
        self.worker.config.update(DEMO_RISK_PERCENT=1,DEMO_HIGH_RISK_ACCEPTED=True,DEMO_FIXED_LOTS=.01)
        now=fixtures.NOW+61000
        self.worker.clock=lambda:now;self.worker.adapter.clock=lambda:now;self.terminal.tick.time_msc=now
        self.terminal.bars=[{**b,'time':b['time']+60} for b in self.terminal.bars]
        actual=self.worker.adapter.submit;values=[]
        def submit(*a,**kw):values.append(kw['max_risk_percent']);return actual(*a,**kw)
        with patch.object(self.worker.adapter,'submit',side_effect=submit):
            value=self.worker._evaluate({**self.command('EVALUATE'),'expiresAtMs':now+30000},self.worker.collect())
        self.assertEqual(value['status'],'DRY_RUN');self.assertEqual(values,[1])
        self.assertEqual(value['riskPercent'],1);self.assertEqual(value['sizingMode'],'fixed')
