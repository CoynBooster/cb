"""Source/provenance checks ONLY; not a MetaEditor compiler or MT5 execution test."""
import hashlib
import json
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[2]
RESEARCH = ROOT / "docs/research/hft"

class UploadedPdfResearchTests(unittest.TestCase):
    def test_five_original_pdf_hashes(self):
        manifest = json.loads((RESEARCH / "SOURCES.json").read_text())
        self.assertEqual(len(manifest), 5)
        for item in manifest:
            data = (RESEARCH / item["path"]).read_bytes()
            self.assertTrue(data.startswith(b"%PDF-"))
            self.assertEqual(len(data), item["bytes"])
            self.assertEqual(hashlib.sha256(data).hexdigest(), item["sha256"])
            self.assertGreater(item["pages"], 0)

    def test_rule_provenance_and_no_invented_profitability(self):
        doc = json.loads((RESEARCH / "STRATEGIES.json").read_text())
        self.assertFalse(doc["profitabilityVerified"])
        self.assertFalse(doc["brokerExecutionVerified"])
        self.assertFalse(doc["metaEditorCompilationVerified"])
        self.assertIsNone(doc["activeTradeModel"])
        pages = {v["id"]: v["pages"] for v in json.loads((RESEARCH / "SOURCES.json").read_text())}
        for strategy in doc["strategies"]:
            self.assertTrue(strategy["sourcePages"])
            self.assertTrue(all(1 <= page <= pages[strategy["sourceId"]] for page in strategy["sourcePages"]))
        original = next(s for s in doc["strategies"] if s["id"] == "pdf-ema-5-20-original")
        self.assertEqual(original["entry"]["barShift"], 0)
        variant = next(s for s in doc["strategies"] if s["id"].startswith("cb-pdf-ema"))
        self.assertEqual(variant["barShift"], 1)
        self.assertTrue((ROOT / variant["implementation"]).is_file())

    def test_tester_guards_and_no_website_or_ai_authority(self):
        source = (ROOT / "mt5/research/CB_PDF_EMA_Tester.mq5").read_text()
        self.assertIn("MQLInfoInteger(MQL_TESTER)", source)
        init = source.split("int OnInit()", 1)[1].split("void OnTick()", 1)[0]
        self.assertIn("if(!InTester())", init)
        self.assertIn("return INIT_FAILED;", init)
        self.assertEqual(source.count("OrderSend(request, result)"), 1)
        send = source.index("OrderSend(request, result)")
        self.assertIn("if(!InTester()) return;", source[send-220:send])
        self.assertNotIn("WebRequest(", source)
        self.assertNotIn("BridgeToken", source)
        self.assertIn("CopyBuffer(fastHandle, 0, 1, 1, fast) != 1", source)
        self.assertLess(source.index("lastEvaluatedBar = bar;"), send)
        for check in ("OrderCalcProfit(", "OrderCalcMargin(", "OrderCheck(", "CommissionConfirmed", "SYMBOL_VOLUME_STEP", "SYMBOL_TRADE_STOPS_LEVEL", "TRADE_RETCODE_DONE"):
            self.assertIn(check, source)

    def test_installed_monitor_source_stays_exact(self):
        data = (ROOT / "mt5/CB_MT5_Monitor.mq5").read_bytes()
        self.assertEqual(hashlib.sha256(data).hexdigest(), "abba82e1e4a3c927c78af786af575f9d3d6c92945da2b0ff689a6fe9102fabd1")
        self.assertNotIn(b"OrderSend", data)

if __name__ == "__main__":
    unittest.main()
