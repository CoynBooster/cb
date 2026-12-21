from pathlib import Path
import tempfile
import unittest
from strategy_registry import StrategyRegistry, validate_strategy


def rules():
    return {"name":"Synthetic reviewed trend","timeframe":"M1","side":"BUY","sourcePages":[1],
            "rules":[{"field":"ema9","op":"gt","value":"ema21","evidence":"Synthetic fixture page one: fast EMA above slow."},
                     {"field":"rsi14","op":"lt","value":80,"evidence":"Synthetic fixture exhaustion filter, not extracted profitable rule."}]}

class StrategyRegistryTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory();self.registry=StrategyRegistry(str(Path(self.temp.name)/"strategies.sqlite"))
        self.doc=self.registry.add_text_pages("owner","fixture.pdf",["Synthetic rule text."],"fixture-content-hash")
    def tearDown(self):self.registry.close();self.temp.cleanup()

    def evaluate(self,identity,**kwargs):return self.registry.evaluate("owner",identity,{"ema9":2,"ema21":1,"rsi14":60},timeframe="M1",observed_ms=1000,now_ms=1100,**kwargs)

    def test_index_draft_approve_evaluate_and_version_changes_require_new_review(self):
        identity=self.registry.draft("owner",self.doc,rules())
        self.assertEqual(self.evaluate(identity)["action"],"WAIT")
        with self.assertRaises(ValueError):self.registry.approve("owner",identity)
        self.registry.approve("owner",identity,reviewed=True)
        result=self.evaluate(identity)
        self.assertEqual(result["action"],"BUY");self.assertFalse(result["orderAuthorized"])
        changed=rules();changed["rules"][0]["op"]="lt"
        second=self.registry.draft("owner",self.doc,changed)
        self.assertEqual(self.evaluate(second)["action"],"WAIT")
        self.assertEqual(result["version"],1)

    def test_arbitrary_code_unknown_fields_and_uncited_rules_rejected(self):
        for mutate in [lambda x:x.update(sourcePages=[2]),lambda x:x["rules"][0].update(op="eval"),lambda x:x["rules"][0].update(value="__import__('os')"),lambda x:x["rules"][0].update(value=float("nan"))]:
            value=rules();mutate(value)
            with self.assertRaises(ValueError):validate_strategy(value,1)

    def test_owner_isolation_and_stale_or_missing_features_fail_closed(self):
        identity=self.registry.draft("owner",self.doc,rules())
        with self.assertRaises(ValueError):self.registry.approve("other",identity,reviewed=True)
        with self.assertRaises(ValueError):self.registry.draft("other",self.doc,rules())
        self.registry.approve("owner",identity,reviewed=True)
        for fields,stamp,frame in [({},1000,"M1"),({"ema9":2,"ema21":1,"rsi14":60},1000,"M5"),({"ema9":2,"ema21":1,"rsi14":60},-5000,"M1")]:
            result=self.registry.evaluate("owner",identity,fields,timeframe=frame,observed_ms=stamp,now_ms=1100)
            self.assertEqual(result["action"],"WAIT")

    def test_silent_rule_mutation_invalidates_approval_hash(self):
        identity=self.registry.draft("owner",self.doc,rules());self.registry.approve("owner",identity,reviewed=True)
        self.registry.db.execute("UPDATE drafts SET rules=? WHERE id=?",('{}',identity));self.registry.db.commit()
        self.assertEqual(self.evaluate(identity)["action"],"WAIT")

    def test_real_uploaded_pdf_extraction_if_optional_dependency_available(self):
        try:import pypdf
        except ImportError:self.skipTest("optional pypdf dependency not installed in default test environment")
        pdf=Path(__file__).resolve().parents[2]/"docs/research/hft/pdfs/884798568-High-Freq-Trader.pdf"
        identity=self.registry.add_pdf("owner",pdf)
        row=self.registry.db.execute("SELECT pages FROM documents WHERE id=? AND owner=?",(identity,"owner")).fetchone()
        self.assertIn("EMA_Short",row[0])

if __name__=="__main__":unittest.main()
