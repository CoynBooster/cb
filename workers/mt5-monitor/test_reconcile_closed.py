"""Fake broker records only: no actual MT5 order sent by these tests."""
import json
import unittest
from types import SimpleNamespace as NS
import test_outbound_worker as fixtures
NOW=fixtures.NOW;ID=fixtures.ID

class ReconcileClosedTests(unittest.TestCase):
    def setUp(self):
        fixtures.OutboundTests.setUp(self);self.worker.allow=True
        result=self.worker.handle(self.command('DEMO_ENTRY'),stopped=False)
        assert result['status']=='ACKNOWLEDGED'
        self.original=result
        self.worker.acknowledge(ID)
        self.terminal.positions=()
        self.terminal.DEAL_ENTRY_IN=0
        self.terminal.orders_get=lambda:()
        v=result['volume'];magic=self.worker.adapter.magic
        self.open=NS(ticket=12,order=11,position_id=99,symbol='XAUUSD',magic=magic,entry=0,type=0,volume=v,time=(NOW-3000)//1000,time_msc=NOW-3000,profit=0.,commission=-.035,swap=0.,fee=0.)
        self.exit=NS(ticket=13,order=14,position_id=99,symbol='XAUUSD',magic=0,entry=1,type=1,volume=v,time=(NOW-1000)//1000,time_msc=NOW-1000,profit=-.19,commission=-.035,swap=0.,fee=0.)
        self.terminal.history_deals_get=lambda *a,**kw:(self.open,) if 'ticket' in kw else (self.open,self.exit)
    def tearDown(self): fixtures.OutboundTests.tearDown(self)
    def command(self,*args,**kwargs): return fixtures.OutboundTests.command(self,*args,**kwargs)
    def request(self):
        return {**self.command('RECONCILE','22222222-2222-4222-8222-222222222222'),'targetCommandId':ID}
    def test_closed_history_releases_only_matched_local_ack_without_order(self):
        n=len(self.terminal.sent)
        result=self.worker.handle(self.request(),stopped=True)
        self.assertEqual(result['status'],'RECONCILED');self.assertAlmostEqual(result['netProfit'],-.26)
        self.assertEqual(result['targetCommandId'],ID);self.assertEqual(result['positionId'],'99')
        self.assertEqual(len(self.terminal.sent),n)
        self.assertEqual(self.worker.adapter.db.execute('SELECT status FROM intents').fetchone()[0],'CLOSED')
        self.assertEqual(self.worker.db.execute('SELECT status FROM commands WHERE id=?',(ID,)).fetchone()[0],'ACKNOWLEDGED')
        self.assertEqual(self.worker.pending_result()['status'],'RECONCILED')
    def test_reconciled_losing_streak_is_not_reset_by_another_evaluation(self):
        for i in range(3):
            self.worker.db.execute('INSERT INTO reconciled VALUES(?,?)',(str(i),json.dumps({'closedAtMs':NOW-i*1000,'netProfit':-1})))
        self.worker.db.commit()
        result=self.worker._evaluate(self.command('EVALUATE'),self.worker.collect())
        self.assertEqual(result['status'],'BLOCKED');self.assertIn('risk limit',result['planReason'])
    def test_history_ticket_parameter_uses_order_not_deal(self):
        def history(*args,**kwargs):
            if 'ticket' in kwargs:
                self.assertEqual(kwargs['ticket'],11)
                return (self.open,)
            self.assertEqual(kwargs['position'],99)
            return (self.open,self.exit)
        self.terminal.history_deals_get=history
        self.assertEqual(self.worker._reconcile(self.request())['status'],'RECONCILED')
    def test_cached_receipt_repeated_as_new_request_does_not_send_order(self):
        self.worker.handle(self.request(),stopped=True)
        self.worker.acknowledge(self.request()['id'])
        req={**self.request(),'id':'33333333-3333-4333-8333-333333333333'}
        result=self.worker.handle(req,stopped=True)
        self.assertEqual(result['status'],'RECONCILED');self.assertEqual(len(self.terminal.sent),1)
    def test_missing_history_and_open_exposure_never_clear_intent(self):
        self.terminal.history_deals_get=lambda *a,**kw:None
        result=self.worker.handle(self.request(),stopped=True)
        self.assertEqual(result['status'],'BLOCKED')
        self.assertEqual(self.worker.adapter.db.execute('SELECT status FROM intents').fetchone()[0],'ACKNOWLEDGED')
    def test_partial_close_volume_stays_locked(self):
        self.exit.volume=self.open.volume/2
        self.assertEqual(self.worker.handle(self.request(),stopped=True)['status'],'BLOCKED')
    def test_wrong_open_order_magic_or_position_and_reversal_are_rejected(self):
        for name,value in [('order',500),('magic',0),('position_id',0),('entry',2)]:
            before=getattr(self.open,name);setattr(self.open,name,value)
            self.assertEqual(self.worker._reconcile(self.request())['status'],'BLOCKED');setattr(self.open,name,before)
    def test_new_open_position_after_test_does_not_release_old_lock(self):
        self.terminal.positions=(NS(ticket=100),)
        self.assertEqual(self.worker._reconcile(self.request())['status'],'BLOCKED')
    def test_duplicate_or_future_history_remains_locked(self):
        self.terminal.history_deals_get=lambda *a,**kw:(self.open,) if 'ticket' in kw else (self.open,self.exit,self.exit)
        self.assertEqual(self.worker._reconcile(self.request())['status'],'BLOCKED')
        self.terminal.history_deals_get=lambda *a,**kw:(self.open,) if 'ticket' in kw else (self.open,self.exit)
        self.exit.time_msc=NOW+1
        self.assertEqual(self.worker._reconcile(self.request())['status'],'BLOCKED')
    def test_wrong_terminal_identity_rejected_before_query(self):
        self.terminal.account.login=999
        self.assertEqual(self.worker._reconcile(self.request())['status'],'BLOCKED')
    def test_unknown_command_is_never_reconciled_by_closed_screen(self):
        self.worker.db.execute("UPDATE commands SET status='UNKNOWN' WHERE id=?",(ID,));self.worker.db.commit()
        self.assertEqual(self.worker._reconcile(self.request())['status'],'BLOCKED')

    def test_restart_during_readonly_check_reports_blocked_and_keeps_original_ack(self):
        identity=self.request()['id']
        self.worker.db.execute("INSERT INTO commands(id,status,kind) VALUES(?,'PROCESSING','RECONCILE')",(identity,));self.worker.db.commit()
        self.worker.close()
        self.worker=fixtures.OutboundWorker(self.terminal,self.config,clock=lambda:NOW)
        recovered=self.worker.pending_result()
        self.assertEqual(recovered['commandId'],identity)
        self.assertEqual(recovered['status'],'BLOCKED')
        self.assertEqual(recovered['reason'],'RECONCILIATION_REQUIRED')
        self.assertEqual(self.worker.adapter.db.execute('SELECT status FROM intents').fetchone()[0],'ACKNOWLEDGED')
        self.assertEqual(self.worker.db.execute('SELECT status FROM commands WHERE id=?',(ID,)).fetchone()[0],'ACKNOWLEDGED')
        self.worker.acknowledge(identity)
        retry={**self.request(),'id':'33333333-3333-4333-8333-333333333333'}
        self.assertEqual(self.worker.handle(retry,stopped=True)['status'],'RECONCILED')
        self.assertEqual(len(self.terminal.sent),1)

    def test_restart_order_or_untyped_processing_remains_unknown(self):
        for kind in ['DEMO_ENTRY','DEMO_TEST_ORDER',None]:
            key='unknown-'+str(kind)
            self.worker.db.execute("INSERT INTO commands(id,status,kind) VALUES(?,'PROCESSING',?)",(key,kind))
        self.worker.db.commit();self.worker.close()
        self.worker=fixtures.OutboundWorker(self.terminal,self.config,clock=lambda:NOW)
        states=self.worker.db.execute("SELECT status FROM commands WHERE id LIKE 'unknown-%'").fetchall()
        self.assertEqual(states,[('UNKNOWN',)]*3)
        self.assertEqual(len(self.terminal.sent),1)

    def test_multiple_full_order_fills_select_exact_original_deal(self):
        from copy import copy
        first=copy(self.open);first.ticket=10;first.time_msc-=100;first.time-=1
        first.volume=self.open.volume/2;first.commission=-.0175
        self.open.volume/=2;self.open.commission=-.0175
        self.terminal.history_deals_get=lambda *a,**kw:(first,self.open) if 'ticket' in kw else (first,self.open,self.exit)
        value=self.worker._reconcile(self.request())
        self.assertEqual(value['status'],'RECONCILED')
        self.assertAlmostEqual(value['closedVolume'],self.original['volume'])
        self.assertAlmostEqual(value['netProfit'],-.26)
        self.assertEqual(len(self.terminal.sent),1)

    def test_missing_query_failure_and_duplicate_opening_report_different_reasons(self):
        reasons=[]
        for response in [None,(),(self.open,self.open)]:
            self.terminal.history_deals_get=lambda *a,**kw:response
            result=self.worker._reconcile(self.request())
            self.assertEqual(result['status'],'BLOCKED');reasons.append(result['analysisReason'])
            self.assertEqual(self.worker.adapter.db.execute('SELECT status FROM intents').fetchone()[0],'ACKNOWLEDGED')
        self.assertEqual(len(set(reasons)),3)

    def test_filtered_api_failure_uses_supported_utc_range_for_exact_open_and_close(self):
        calls=[]
        def history(*args,**kw):
            calls.append((args,kw))
            if kw:return None
            self.assertEqual(len(args),2)
            self.assertEqual(args[0].utcoffset().total_seconds(),0)
            self.assertEqual(args[1].utcoffset().total_seconds(),0)
            self.assertLessEqual(args[0].timestamp()*1000,self.open.time_msc)
            return (self.open,self.exit)
        self.terminal.history_deals_get=history
        self.terminal.last_error=lambda:(-2,'DO NOT ECHO this private provider text')
        value=self.worker._reconcile(self.request())
        self.assertEqual(value['status'],'RECONCILED');self.assertAlmostEqual(value['netProfit'],-.26)
        self.assertEqual(sum(bool(a) for a,k in calls),1)
        self.assertEqual(len(self.terminal.sent),1)
    def test_both_history_forms_fail_returns_only_known_numeric_code(self):
        self.terminal.history_deals_get=lambda *a,**kw:None
        self.terminal.last_error=lambda:(-2,'PRIVATE_TOKEN_PASSWORD_MUST_NOT_APPEAR')
        value=self.worker._reconcile(self.request())
        self.assertEqual(value['status'],'BLOCKED')
        self.assertIn('order code -2',value['analysisReason']);self.assertIn('UTC-range code -2',value['analysisReason'])
        self.assertNotIn('PRIVATE',json.dumps(value))
        self.assertEqual(self.worker.adapter.db.execute('SELECT status FROM intents').fetchone()[0],'ACKNOWLEDGED')
    def test_empty_range_or_other_order_never_proves_closure(self):
        from copy import copy
        other=copy(self.open);other.order=777;other.ticket=888
        for rows in [(),(other,self.exit)]:
            self.terminal.history_deals_get=lambda *a,**kw:None if kw else rows
            self.assertEqual(self.worker._reconcile(self.request())['status'],'BLOCKED')
        self.assertEqual(len(self.terminal.sent),1)
    def test_partial_history_from_range_remains_locked(self):
        self.exit.volume/=2
        self.terminal.history_deals_get=lambda *a,**kw:None if kw else (self.open,self.exit)
        self.assertEqual(self.worker._reconcile(self.request())['status'],'BLOCKED')
    def test_range_fallback_refuses_old_or_future_intent_timestamp(self):
        for at in [NOW+1,NOW-32*86400000]:
            self.worker.adapter.db.execute('UPDATE intents SET started_ms=?',(at,));self.worker.adapter.db.commit()
            def history(*args,**kw):
                self.assertEqual(args,())
                return None
            self.terminal.history_deals_get=history
            result=self.worker._reconcile(self.request())
            self.assertEqual(result['status'],'BLOCKED');self.assertIn('outside 31-day window',result['analysisReason'])
    def test_missing_close_in_range_does_not_assume_zero_exposure_means_closed(self):
        self.terminal.history_deals_get=lambda *a,**kw:None if kw else (self.open,)
        self.assertEqual(self.worker._reconcile(self.request())['status'],'BLOCKED')
    def test_filtered_call_exception_can_fall_back_without_echoing_exception(self):
        def history(*args,**kw):
            if kw:raise RuntimeError('PRIVATE_TEXT')
            return (self.open,self.exit)
        self.terminal.history_deals_get=history
        result=self.worker._reconcile(self.request())
        self.assertEqual(result['status'],'RECONCILED');self.assertNotIn('PRIVATE',json.dumps(result))

    def test_nonstandard_error_codes_are_not_echoed(self):
        self.terminal.history_deals_get=lambda *a,**kw:None
        for code in [123456789,'PRIVATE',None]:
            self.terminal.last_error=lambda:(code,'PRIVATE')
            value=self.worker._reconcile(self.request())
            self.assertEqual(value['status'],'BLOCKED')
            self.assertNotIn('PRIVATE',value['analysisReason'])
            self.assertNotIn('123456789',value['analysisReason'])
            self.assertIn('unavailable',value['analysisReason'])
