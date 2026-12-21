"""Synthetic unit tests for recorded-file adapter; never performance evidence."""
import csv
import gzip
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from research.scalping.run_recorded_sample import recorded_ticks, ExistingCandidate
from research.scalping.data import Tick


class RecordedSampleTests(unittest.TestCase):
    def reader(self, rows):
        with TemporaryDirectory() as d:
            p=Path(d)/'sample.gz'
            with gzip.open(p,'wt',newline='') as f:
                w=csv.writer(f);w.writerow(['timestamp','ask','bid','ask_volume','bid_volume']);w.writerows(rows)
            a=dict(ticks=0,max_gap_ms=0,same_ms_updates=0,consecutive_same_quote_time=0,exact_repeated_source_rows=0)
            result=list(recorded_ticks([p],a));return result,a
    def test_original_bidask_and_utc_milliseconds_preserved(self):
        ticks,a=self.reader([['2023-01-02 23:00:04.270',1828.763,1826.837,.00044,.00044]])
        self.assertEqual(ticks[0].time_ms,1672700404270)
        self.assertEqual(ticks[0].bid,1826.837);self.assertEqual(ticks[0].ask,1828.763)
    def test_exact_repeat_retained_and_reported_not_hidden(self):
        row=['2023-01-02 23:00:04.270',100.2,100,.001,.001]
        ts,a=self.reader([row,row]);self.assertEqual(len(ts),2)
        self.assertEqual(a['exact_repeated_source_rows'],1);self.assertEqual(a['same_ms_updates'],1)
    def test_crossed_or_backward_ticks_fail(self):
        self.assertRaises(ValueError,self.reader,[['2023-01-02 23:00:04.270',99,100,0,0]])
        self.assertRaises(ValueError,self.reader,[['2023-01-02 23:00:05.270',101,100,0,0],['2023-01-02 23:00:04.270',101,100,0,0]])
    def test_new_callback_does_not_invent_signal_without_closed_data(self):
        self.assertIsNone(ExistingCandidate()(Tick(1,100,100.2),(),()))

if __name__=='__main__':unittest.main()
