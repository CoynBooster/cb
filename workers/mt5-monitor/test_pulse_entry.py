"""Source-logic tests with SYNTHETIC evidence, not market/backtest/trade results."""
from dataclasses import replace
import hashlib
import json
from pathlib import Path
import unittest
from pulse_entry import PulseEvidence, Alignment, validate_pulse

NOW=1800000000000

def sequence(direction='BUY'):
    return [PulseEvidence(f'e{i}',kind,'owner-a','XAUUSD','M1','zone-a',direction,NOW-4000+i*1000,'reviewed-feature-v1',f'fixture evidence {i}',True,relation)
            for i,(kind,relation) in enumerate(zip(['ZONE','PUSH','RETURN','CONFIRM'],['DEFINE','AWAY','INSIDE','INSIDE']))]

def support(side='BUY',family='structure',source='structure-first'):
    return Alignment(source,family,'owner-a','XAUUSD',side,NOW-1000,'SYNTHETIC source reference',True,True)

class PulseTests(unittest.TestCase):
    def evaluate(self,events=None,alignments=None,**kw):
        return validate_pulse(events if events is not None else sequence(),alignments if alignments is not None else [support()],
            owner='owner-a',symbol='XAUUSD',now_ms=NOW,max_age_ms=10000,rules_reviewed=True,**kw)
    def test_zone_push_return_and_confirm_have_distinct_wait_states(self):
        expected=['WAIT_FOR_PUSH','PUSH_WITHOUT_RETURN_NO_ENTRY','WAIT_FOR_IN_ZONE_CONFIRMATION']
        for n,reason in enumerate(expected,1):
            value=self.evaluate(sequence()[:n]);self.assertEqual(value['reason'],reason);self.assertFalse(value['orderAuthorized'])
    def test_complete_both_directions_are_context_only_never_orders(self):
        for side in ['BUY','SELL']:
            value=self.evaluate(sequence(side),[support(side)])
            self.assertEqual(value['action'],side);self.assertFalse(value['orderAuthorized']);self.assertFalse(value['riskValidated'])
    def test_missing_return_wrong_zone_or_outside_confirmation_never_enters(self):
        for change in [replace(sequence()[-1],zone_id='zone-b'),replace(sequence()[-1],zone_relation='AWAY'),replace(sequence()[-1],direction='SELL')]:
            events=sequence();events[-1]=change
            self.assertEqual(self.evaluate(events)['action'],'WAIT')
        self.assertEqual(self.evaluate([sequence()[0],sequence()[1],sequence()[3]])['action'],'WAIT')
    def test_pulse_cannot_vote_for_itself_or_use_observation_as_a_signal(self):
        for family in ['pulse','pulse_sequence','observation','context_only']:
            self.assertEqual(self.evaluate(alignments=[support(family=family)])['reason'],'PULSE_NEVER_STANDS_ALONE')
        self.assertEqual(self.evaluate(alignments=[])['action'],'WAIT')
    def test_similar_family_and_repeated_source_count_once_not_four_votes(self):
        a=support();b=replace(a,source_id='carlfx');c=replace(a,family='other-label')
        v=self.evaluate(alignments=[a,b,c,a]);self.assertEqual(v['supportingGroupCount'],1)
    def test_conflict_does_not_become_majority_or_fake_confidence(self):
        value=self.evaluate(alignments=[support(),support(),support(side='SELL',family='liquidity',source='crt')])
        self.assertEqual(value['reason'],'CONFLICTING_STRATEGY_EVIDENCE')
    def test_freshness_identity_closed_candles_and_quote_line_validation(self):
        variants=[replace(sequence()[0],owner='owner-b'),replace(sequence()[0],symbol='BTCUSD'),replace(sequence()[0],closed=False),
            replace(sequence()[0],observed_ms=NOW+1),replace(sequence()[0],observed_ms=NOW-10001),replace(sequence()[0],source='bid_line')]
        for change in variants:
            events=sequence();events[0]=change
            self.assertEqual(self.evaluate(events)['action'],'WAIT')
    def test_unreviewed_rules_invalid_input_or_expiry_never_activates(self):
        for review,ttl in [(False,10000),(True,0),(True,'10000')]:
            value=validate_pulse(sequence(),[support()],owner='owner-a',symbol='XAUUSD',now_ms=NOW,max_age_ms=ttl,rules_reviewed=review)
            self.assertEqual(value['action'],'WAIT')
        self.assertEqual(self.evaluate([None])['action'],'WAIT')
    def test_unapproved_crossed_or_stale_support_cannot_activate(self):
        for a in [replace(support(),owner='other'),replace(support(),approved=False),replace(support(),observed_ms=NOW+1),replace(support(),independent=False)]:
            self.assertEqual(self.evaluate(alignments=[a])['action'],'WAIT')
    def test_original_pdf_catalog_preserves_all16_plus_pulse_and_hashes(self):
        root=Path(__file__).resolve().parents[2]
        base=root/'docs/research/original-strategies'
        catalog=json.loads((base/'catalog.json').read_text())
        self.assertEqual(len(catalog['documents']),17)
        self.assertEqual([d['reference_page'] for d in catalog['documents']],list(range(3,20)))
        self.assertEqual(hashlib.sha256((base/catalog['reference_pdf']).read_bytes()).hexdigest(),catalog['sha256'])
        self.assertEqual(hashlib.sha256((root/catalog['pulse_archive_path']).read_bytes()).hexdigest(),catalog['pulse_archive_sha256'])
        self.assertTrue(all(d['executable'] is False and d['vote_eligible'] is False for d in catalog['documents']))
        self.assertIsNone(catalog['combined_voting_threshold'])
        self.assertEqual([d['id'] for d in catalog['documents'] if d['role']=='observation'],['njat-observation','price-delivery'])

if __name__=='__main__':unittest.main()
