import json
import unittest
import test_outbound_worker as fixtures
from test_outbound_worker import OutboundWorker, NOW, ID
from review_demo import validate, apply_review, Hold


class ReviewTests(unittest.TestCase):
    setUp=fixtures.OutboundTests.setUp
    tearDown=fixtures.OutboundTests.tearDown
    command=fixtures.OutboundTests.command

    def test_precheck_rejection_does_not_poison_journal(self):
        self.worker.allow=True
        self.terminal.check_ok=False
        r=self.worker.handle(self.command('DEMO_ENTRY'),stopped=False)
        self.assertEqual(r['status'],'BLOCKED')
        self.assertIn('Not submitted',r['planReason'])
        self.assertEqual(self.terminal.sent,[])
        self.assertEqual(self.worker.journal_state(),'clear')

    def seed(self):
        self.db=self.worker.db
        self.intents=self.worker.adapter.db
        for n in (1,2):
            self.intents.execute('INSERT INTO intents VALUES(?,?,?,?,?)',(f'123:ExactDemo:XAUUSD:{n}',NOW,'CLOSED',str(n),str(n)))
            self.db.execute('INSERT INTO reconciled VALUES(?,?)',(str(n),json.dumps(dict(status='RECONCILED',order=str(n),deal=str(n)))))
        for cid,status in [('prior','RECONCILED'),(ID,'UNKNOWN'),('retry','BLOCKED')]:
            result=json.dumps(dict(commandId=cid,status=status,reason='DUPLICATE_OR_UNCERTAIN' if cid=='retry' else 'UNCERTAIN',order='',deal=''))
            self.db.execute('INSERT INTO commands(id,status,result,acknowledged,kind) VALUES(?,?,?,1,?)',(cid,status,result,'DEMO_ENTRY'))
        self.db.commit();self.intents.commit()
        self.e=dict(id=ID,previous='prior',blocked=['retry'],status='REVIEWED_NO_ORDER',stopped=True,observed='true',session='stopped',state='finished',kind='DEMO_ENTRY',reason='UNCERTAIN',ticket='',deal='',delivered_at='2030-01-01T00:00:00+00:00',deals=[dict(entry=0,order=i,ticket=i) for i in (1,2)])

    def check(self):return validate(self.db,self.intents,self.config,self.e)

    def test_review_rollback_restart_and_replay(self):
        self.seed();self.assertEqual(self.worker.journal_state(),'locked')
        original=self.check()
        self.db.execute('BEGIN IMMEDIATE');apply_review(self.db,self.e,original);self.db.rollback()
        self.assertEqual(self.worker.journal_state(),'locked')
        self.db.execute('BEGIN IMMEDIATE');apply_review(self.db,self.e,self.check());self.db.commit()
        self.assertEqual(self.db.execute('SELECT original_result FROM command_reviews').fetchone()[0],original)
        with self.assertRaises(Hold):self.check()
        self.worker.close();self.worker=OutboundWorker(self.terminal,self.config,clock=lambda:NOW)
        self.assertEqual(self.worker.journal_state(),'reviewed:'+ID)
        self.assertIsNone(self.worker.handle(self.command('DEMO_ENTRY'),stopped=False))
        self.assertEqual(self.terminal.sent,[])

    def test_mismatch_and_unresolved_intents(self):
        self.seed()
        for status in ('UNKNOWN','PARTIAL','SUBMITTING','PENDING','ACKNOWLEDGED'):
            self.intents.execute('UPDATE intents SET status=?',(status,))
            with self.assertRaises(Hold):self.check()
            self.intents.rollback()
        self.db.execute("UPDATE commands SET status='REVIEWED_NO_ORDER' WHERE id=?",(ID,))
        with self.assertRaises(Hold):self.check()
        self.assertEqual(self.worker.journal_state(),'locked')
