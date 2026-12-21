import json
from pathlib import Path
import tempfile
import unittest
from paper_runtime import PaperRuntime, closed_m5
from run_paper_workflow import demonstrate, fixture


class PaperWorkflowTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.now,self.bars,self.tick=fixture(1800000000000)
        self.runtime=PaperRuntime(self.temp.name,"owner","account-a",clock=lambda:self.now)

    def tearDown(self):self.runtime.close();self.temp.cleanup()

    def evaluate(self):return self.runtime.evaluate(self.bars,self.tick,session_allowed=True,news_safe=True)

    def test_start_risk_fill_protection_close_stop_are_connected(self):
        self.assertFalse(self.evaluate()["plan"]["accepted"])
        self.runtime.start()
        result=self.evaluate()
        self.assertTrue(result["plan"]["accepted"])
        self.assertEqual(result["paperExecution"]["status"],"ACKNOWLEDGED")
        self.assertEqual(len(self.runtime.terminal.sent),1)
        request=self.runtime.terminal.sent[0]
        self.assertLess(request["sl"],request["price"])
        self.assertGreater(request["tp"],request["price"])
        self.assertFalse(self.evaluate()["plan"]["accepted"])
        self.now+=1000
        self.runtime.mark(result["plan"]["tp"]+.01,result["plan"]["tp"]+.11)
        self.runtime.stop()
        report=self.runtime.report()
        self.assertEqual(report["realOrdersSubmitted"],0)
        self.assertEqual(report["positions"][0]["status"],"CLOSED")
        self.assertEqual(report["positions"][0]["reason"],"TP")
        self.assertEqual(report["account"][0]["armed"],0)

    def test_sell_pnl_and_stop_gap_are_not_forced_positive(self):
        self.now,self.bars,self.tick=fixture(self.now,side=-1)
        self.runtime.start();result=self.evaluate()
        self.assertEqual(result["analysis"]["signal"],"SELL")
        self.assertEqual(result["paperExecution"]["status"],"ACKNOWLEDGED")
        self.now+=1000
        sl=result["plan"]["sl"]
        self.runtime.mark(sl+.90,sl+1)
        position=self.runtime.report()["positions"][0]
        self.assertEqual(position["reason"],"SL")
        self.assertLess(position["pnl"],0)
        self.assertGreater(abs(position["pnl"]),result["plan"]["modeledLoss"])

    def test_unknown_order_remains_stopped_and_blocks_restart(self):
        self.runtime.start();self.runtime.terminal.unknown=True
        result=self.evaluate()
        self.assertEqual(result["paperExecution"]["status"],"UNKNOWN")
        self.assertEqual(self.runtime.report()["account"][0]["armed"],0)
        with self.assertRaisesRegex(ValueError,"Unresolved"):self.runtime.start()

    def test_restart_requires_activation_and_keeps_positions(self):
        self.runtime.start();self.evaluate();self.runtime.close()
        self.runtime=PaperRuntime(self.temp.name,"owner","account-a",clock=lambda:self.now)
        report=self.runtime.report()
        self.assertEqual(report["account"][0]["armed"],0)
        self.assertEqual(len(report["positions"]),1)
        self.assertFalse(self.evaluate()["plan"]["accepted"])

    def test_cross_ledger_crash_does_not_lose_exposure_silently(self):
        self.runtime.start();self.evaluate()
        self.runtime.db.execute("DELETE FROM positions");self.runtime.db.commit()
        with self.assertRaisesRegex(ValueError,"ledger mismatch"):self.runtime.start()
        with self.assertRaisesRegex(ValueError,"ledger mismatch"):self.evaluate()

    def test_profile_owner_isolation_and_path_traversal(self):
        with self.assertRaises(ValueError):PaperRuntime(self.temp.name,"other","account-a",clock=lambda:self.now)
        with self.assertRaises(ValueError):PaperRuntime(self.temp.name,"owner","../unsafe")
        second=PaperRuntime(self.temp.name,"other","account-b",clock=lambda:self.now)
        try:self.assertEqual(second.report()["positions"],[])
        finally:second.close()

    def test_session_news_and_stale_data_fail_closed(self):
        self.runtime.start()
        for session,news in [(False,True),(True,False),(True,None)]:
            result=self.runtime.evaluate(self.bars,self.tick,session_allowed=session,news_safe=news)
            self.assertFalse(result["plan"]["accepted"])
        with self.assertRaises(ValueError):self.runtime.evaluate(self.bars,{**self.tick,"timeMs":self.now-10000})
        self.assertEqual(self.runtime.terminal.sent,[])

    def test_m5_groups_only_complete_aligned_past_data(self):
        full=closed_m5(self.bars,self.now)
        self.assertEqual(len(full),36)
        truncated=closed_m5(self.bars[:-1],self.now)
        self.assertEqual(len(truncated),35)
        with self.assertRaises(ValueError):closed_m5(self.bars+[{**self.bars[-1],"time":self.now//1000}],self.now)

    def test_executable_demonstration_labels_all_synthetic_results(self):
        with tempfile.TemporaryDirectory() as directory:report=demonstrate(directory)
        self.assertEqual(report["mode"],"paper-only")
        self.assertEqual(report["realOrdersSubmitted"],0)
        event=report["demonstration"]["activatedSignal"]
        self.assertIsNone(event["aiModel"])
        self.assertIsNone(event["brokerExecutionLatencyMs"])
        self.assertIn("NOT a real trade",report["demonstration"]["generatedExit"])
        json.dumps(report,allow_nan=False)


if __name__=="__main__":unittest.main()
