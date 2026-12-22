import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace as NS
from outbound_worker import OutboundWorker, command_valid, validate_config
from test_demo_order_adapter import FakeBroker
from run_paper_workflow import fixture

ID='11111111-1111-4111-8111-111111111111'
NOW=1800000000000
class Terminal(FakeBroker):
    ACCOUNT_TRADE_MODE_REAL=2
    DEAL_ENTRY_OUT=1; DEAL_ENTRY_OUT_BY=3; DEAL_ENTRY_INOUT=2; DEAL_TYPE_BUY=0; DEAL_TYPE_SELL=1; POSITION_TYPE_BUY=0; TIMEFRAME_M1=1
    def __init__(self):
        super().__init__()
        self.account.balance=1000;self.account.currency='USD';self.account.margin_free=999;self.account.margin=0;self.account.profit=0;self.account.leverage=200;self.account.company='Exness test fixture'
        self.spec.trade_tick_value_loss=1
        self.now,self.bars,t=fixture(NOW)
        self.tick=NS(bid=t['bid'],ask=t['ask'],time_msc=NOW)
    def copy_rates_from_pos(self,*_):return self.bars[-120:]
    def history_deals_get(self,*_):return ()
    def positions_get(self,**_):return self.positions
    def order_calc_margin(self,*_):return 10
    def order_send(self,request):
        result=super().order_send(request)
        if result and result.retcode==self.TRADE_RETCODE_DONE:
            self.positions=(NS(ticket=11,symbol='XAUUSD',type=0,volume=request['volume'],price_open=request['price'],price_current=request['price'],sl=request['sl'],tp=request['tp'],profit=0,swap=0,time=NOW//1000,magic=request['magic']),)
        return result

class OutboundTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory();self.terminal=Terminal()
        self.config={'APP_URL':'https://app.invalid','LOGIN':'123','SERVER':'ExactDemo','SYMBOL':'XAUUSD','TERMINAL_PATH':'terminal.exe','STATE_DIRECTORY':self.temp.name,'COMMISSION_PER_LOT':7}
        self.worker=OutboundWorker(self.terminal,self.config,clock=lambda:NOW)
    def tearDown(self):self.worker.close();self.temp.cleanup()
    def command(self,kind='PROBE',identity=ID):return {'id':identity,'kind':kind,'expiresAtMs':NOW+30000,'accountNumber':'123','server':'ExactDemo','symbol':'XAUUSD','sessionAndNewsReviewed':True}
    def test_probe_real_data_shape_but_no_order_and_repeated_delivery_not_executed(self):
        report=self.worker.collect();self.assertTrue(report['mt5Connected']);self.assertEqual(report['snapshot']['balance'],1000);self.assertEqual(len(report['market']['m1']),120)
        result=self.worker.handle(self.command(),stopped=False)
        self.assertEqual(result['status'],'PROBE_OK');self.assertEqual(self.terminal.sent,[])
        self.assertIsNone(self.worker.handle(self.command(),stopped=False))
        self.assertEqual(self.worker.pending_result()['commandId'],ID)
        self.worker.acknowledge(ID);self.assertIsNone(self.worker.pending_result())
    def test_real_wrong_identity_and_other_broker_never_report_account_data(self):
        for field,value in [('trade_mode',2),('server','Other'),('company','Other Broker')]:
            old=getattr(self.terminal.account,field);setattr(self.terminal.account,field,value)
            report=self.worker.collect();self.assertFalse(report['mt5Connected']);self.assertIsNone(report['snapshot']);self.assertIsNone(report['market'])
            setattr(self.terminal.account,field,old)
    def test_demo_entry_requires_local_opt_in_but_dry_run_performs_precheck(self):
        result=self.worker.handle(self.command('DEMO_ENTRY'),stopped=False);self.assertEqual(result['reason'],'LOCAL_DISARMED');self.assertEqual(self.terminal.sent,[])
        result=self.worker.handle(self.command('EVALUATE','22222222-2222-4222-8222-222222222222'),stopped=False)
        self.assertEqual(result['status'],'DRY_RUN');self.assertEqual(self.terminal.sent,[])
    def test_explicit_demo_submission_and_missing_protection_locks_unknown(self):
        self.worker.allow=True
        self.terminal.order_send=lambda request:(self.terminal.sent.append(request) or NS(retcode=10009,order=11,deal=12))
        result=self.worker.handle(self.command('DEMO_ENTRY'),stopped=False)
        self.assertEqual(result['status'],'UNKNOWN');self.assertEqual(len(self.terminal.sent),1)
        self.worker.close();self.worker=OutboundWorker(self.terminal,self.config,allow_demo_orders=True,clock=lambda:NOW)
        second=self.worker.handle(self.command('DEMO_ENTRY','22222222-2222-4222-8222-222222222222'),stopped=False)
        self.assertEqual(second['reason'],'DUPLICATE_OR_UNCERTAIN');self.assertEqual(len(self.terminal.sent),1)
    def test_confirmed_demo_ack_has_protection_and_not_resubmitted(self):
        self.worker.allow=True;result=self.worker.handle(self.command('DEMO_ENTRY'),stopped=False)
        self.assertEqual(result['status'],'ACKNOWLEDGED');self.assertEqual(result['order'],'11');self.assertGreater(result['sl'],0);self.assertGreater(result['tp'],0)
        self.worker.handle(self.command('DEMO_ENTRY'),stopped=False);self.assertEqual(len(self.terminal.sent),1)
    def test_unknown_crash_state_does_not_retry(self):
        self.worker.db.execute("INSERT INTO commands(id,status) VALUES(?,'PROCESSING')",(ID,));self.worker.db.commit()
        self.worker.close();self.worker=OutboundWorker(self.terminal,self.config,clock=lambda:NOW)
        self.assertEqual(self.worker.pending_result()['status'],'UNKNOWN')
        self.assertIsNone(self.worker.handle(self.command(),stopped=False));self.assertEqual(self.terminal.sent,[])
    def test_stop_expiry_wrong_binding_and_unknown_commission(self):
        self.assertEqual(self.worker.handle(self.command('DEMO_ENTRY'),stopped=True)['reason'],'STOPPED')
        c=self.command();c['expiresAtMs']=NOW;self.assertFalse(command_valid(c,self.config,NOW))
        c=self.command();c['server']='Other';self.assertIsNone(self.worker.handle(c,stopped=False))
        self.worker.config['COMMISSION_PER_LOT']=None
        result=self.worker.handle(self.command('EVALUATE','22222222-2222-4222-8222-222222222222'),stopped=False)
        self.assertEqual(result['reason'],'RISK_REJECTED');self.assertEqual(self.terminal.sent,[])
    def test_identity_state_directory_cannot_be_reused_for_other_account(self):
        with self.assertRaises(ValueError):OutboundWorker(self.terminal,{**self.config,'LOGIN':'999'},clock=lambda:NOW)
    def test_bounded_session_command_requires_current_worker_boot_and_volume_ceiling(self):
        command={**self.command('EVALUATE'),'workerBootId':self.worker.boot_id,'requestedLots':.01}
        self.assertTrue(command_valid(command,self.config,NOW,self.worker.boot_id))
        result=self.worker.handle(command,stopped=False)
        self.assertEqual(result['status'],'DRY_RUN');self.assertLessEqual(result['volume'],.01)
        self.assertFalse(command_valid(command,self.config,NOW,'another-worker-start'))
        command['requestedLots']=100
        self.assertFalse(command_valid(command,self.config,NOW,self.worker.boot_id))

    def test_wait_reason_is_explicit_without_loosening_entry_rules(self):
        self.terminal.bars=[{**b,'open':2000,'close':2000,'high':2001,'low':1999} for b in self.terminal.bars]
        result=self.worker.handle(self.command('EVALUATE'),stopped=False)
        self.assertEqual(result['status'],'WAIT');self.assertEqual(result['detail'],'NO_BREAKOUT');self.assertEqual(self.terminal.sent,[])

    def test_demo_connectivity_test_order_requires_local_arm_and_blocks_duplicates(self):
        disarmed=self.worker.handle(self.command('DEMO_TEST_ORDER'),stopped=False)
        self.assertEqual(disarmed['reason'],'LOCAL_DISARMED');self.assertEqual(self.terminal.sent,[])
        self.worker.allow=True
        acked=self.worker.handle(self.command('DEMO_TEST_ORDER','33333333-3333-4333-8333-333333333333'),stopped=False)
        self.assertEqual(acked['status'],'ACKNOWLEDGED');self.assertEqual(acked['detail'],'CONNECTIVITY_TEST');self.assertEqual(acked['volume'],0.01)
        self.assertGreater(acked['sl'],0);self.assertGreater(acked['tp'],acked['sl']);self.assertEqual(len(self.terminal.sent),1)
        dup=self.worker.handle(self.command('DEMO_TEST_ORDER','44444444-4444-4444-8444-444444444444'),stopped=False)
        self.assertEqual(dup['reason'],'DUPLICATE_OR_UNCERTAIN');self.assertEqual(len(self.terminal.sent),1)

    def test_bad_transport_config_rejected(self):
        for url in ['http://app.invalid','https://x:y@app.invalid','https://app.invalid/path','https://app.invalid/?x=y']:
            with self.assertRaises(ValueError):validate_config({**self.config,'APP_URL':url})

if __name__=='__main__':unittest.main()
