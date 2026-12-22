import unittest
from types import SimpleNamespace as NS
import test_outbound_worker as fixture


class Protection(unittest.TestCase):
    def setUp(self):
        self.t=fixture.OutboundTests()
        self.t.setUp()
        self.addCleanup(self.t.tearDown)
        self.w=self.t.worker
        self.w.allow=True
        self.m=self.t.terminal

    def sell(self):
        m=self.m
        m.TRADE_ACTION_SLTP=6
        m.spec.trade_tick_size=m.spec.point=.001
        m.spec.trade_tick_value_profit=.1
        m.tick.ask,m.tick.bid=3591.130,3591.030
        p=NS(ticket=11,symbol='XAUUSD',magic=self.w.adapter.magic,type=1,volume=.01,swap=0,
             price_open=3592.990,sl=3594.761,tp=3590.333)
        m.positions=(p,)
        self.w.adapter.db.execute("INSERT INTO intents VALUES('tracked',1,'ACKNOWLEDGED','11','12')")
        def send(req):
            self.assertEqual(req['action'],6)
            self.assertEqual(req['tp'],3590.333)
            m.sent.append(req)
            p.sl=req['sl']
            return NS(retcode=10009)
        m.order_send=send
        return p

    def test_screenshot_sell_and_reversal(self):
        p=self.sell()
        self.assertEqual(self.w.protect(),'LOCKED')
        self.assertLess(p.sl,3592.920)
        self.assertGreater(p.sl,3591.130)
        first=p.sl
        self.m.tick.ask,self.m.tick.bid=3590.9,3590.8
        self.assertEqual(self.w.protect(),'LOCKED')
        self.assertLess(p.sl,first)
        self.m.tick.ask,self.m.tick.bid=3591.1,3591.0
        self.w.protect()
        self.assertEqual(len(self.m.sent),2)

    def test_rejection_false_success_and_permissions(self):
        p=self.sell()
        self.m.order_send=lambda req:NS(retcode=10016)
        self.assertEqual(self.w.protect(),'REJECTED')
        self.m.order_send=lambda req:NS(retcode=10009)
        self.assertEqual(self.w.protect(),'UNVERIFIED')
        self.m.tick.time_msc-=3000
        self.assertEqual(self.w.protect(),'STALE')
        self.m.account.trade_mode=2
        self.assertEqual(self.w.protect(),'DISARMED')
        self.m.account.trade_mode=0
        self.w.allow=False
        self.assertEqual(self.w.protect(),'DISARMED')
        self.assertEqual(p.sl,3594.761)

    def test_tick_burst_and_full_reconciliation(self):
        m=self.m
        self.w.basket_limit=2
        m.DEAL_ENTRY_IN=0
        m.ACCOUNT_MARGIN_MODE_RETAIL_HEDGING=m.account.margin_mode=2
        m.tick.bid+=.1;m.tick.ask+=.1
        original=m.order_send
        def send(req):
            old=m.positions
            result=original(req)
            result.order=11+len(old);result.deal=21+len(old)
            m.positions[0].ticket=result.order
            m.positions=old+m.positions
            return result
        m.order_send=send
        cmd=dict(self.t.command('DEMO_ENTRY'),burst=2,workerBootId=self.w.boot_id,requestedLots=.02)
        ack=self.w.handle(cmd,stopped=False)
        self.assertEqual(ack['status'],'ACKNOWLEDGED',ack)
        self.assertEqual(len(m.positions),2)
        self.assertEqual(sum(p.volume for p in m.positions),.02)
        self.assertIsNone(self.w.handle(cmd,stopped=False))
        self.assertEqual(len(m.sent),2)
        self.w.config['DEMO_REPEAT_ENABLED']=True
        target=dict(targetCommandId=cmd['id'])
        self.assertEqual(self.w._watch_reconcile(target)['status'],'WAIT')
        m.positions=()
        def history(ticket=None,position=None):
            n=ticket or position
            def deal(i):
                return NS(order=n+100*i,ticket=n+10+100*i,position_id=n,symbol='XAUUSD',magic=self.w.adapter.magic,
                          entry=i,type=i,volume=.01,time=fixture.NOW//1000,profit=i,swap=0,commission=0)
            return (deal(0),deal(1))
        m.history_deals_get=history
        receipt=self.w._watch_reconcile(target)
        self.assertEqual(receipt['status'],'RECONCILED',receipt)
        self.assertEqual(receipt['netProfit'],2)
        self.assertEqual(receipt['closedVolume'],.02)
        self.assertEqual(self.w._reconcile(target),receipt)
