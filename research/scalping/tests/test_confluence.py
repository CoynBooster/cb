"""SYNTHETIC unit and streaming tests for the 6-family confluence research engine.

These tests verify deterministic rule behavior, majority voting, conflict blocking,
and streaming compatibility with research.scalping.engine.simulate. Synthetic tests
are engineering checks ONLY, never profitability or live-execution evidence.
"""
import unittest
from research.scalping.confluence import (
    ConfluenceConfig,
    MultiFamilyConfluenceStrategy,
    evaluate_confluence,
    vote_break_retest_crt,
    vote_failure_wave_momentum,
    vote_liquidity_sweep,
    vote_market_structure,
    vote_measured_move_ote,
    vote_order_block_sd,
)
from research.scalping.data import Bar, Tick
from research.scalping.engine import Contract, Policy, simulate


def _bar(idx: int, o: float, h: float, l: float, c: float, step_ms: int = 60000) -> Bar:
    return Bar(time_ms=1700000000000 + idx * step_ms, open=o, high=h, low=l, close=c, ticks=10, contiguous=True)


class TestConfluenceFamilies(unittest.TestCase):
    def _bullish_m5(self):
        # Clear M5 uptrend with HH/HL and active range 100.0 -> 112.0
        specs = [
            (100.0, 102.0, 99.5, 101.5),
            (101.5, 103.5, 101.0, 103.0),
            (103.0, 102.8, 100.5, 101.2),  # fractal low 100.5
            (101.2, 105.0, 101.0, 104.8),  # fractal high 105.0
            (104.8, 104.9, 102.0, 102.5),  # higher low 102.0
            (102.5, 108.0, 102.4, 107.8),  # higher high 108.0
            (107.8, 108.2, 104.0, 104.5),  # higher low 104.0
            (104.5, 112.0, 104.2, 111.5),  # higher high 112.0 (prev M5 low=104.2)
            (111.5, 112.2, 105.0, 109.0),
        ]
        return tuple(_bar(i, *s, step_ms=300000) for i, s in enumerate(specs))

    def test_market_structure_requires_body_close_bos(self):
        bars = [
            _bar(0, 100, 101, 99.5, 100.5),
            _bar(1, 100.5, 102.0, 100.0, 101.5),  # fractal high 102.0
            _bar(2, 101.5, 101.6, 100.2, 100.4),
            _bar(3, 100.4, 101.0, 99.8, 100.2),   # fractal low 99.8
            _bar(4, 100.2, 101.2, 100.0, 101.0),
            _bar(5, 101.0, 101.5, 100.5, 101.2),
            _bar(6, 101.2, 101.6, 100.8, 101.1),
            _bar(7, 101.1, 101.8, 100.9, 101.5),
            _bar(8, 101.5, 101.9, 101.0, 101.4),
            _bar(9, 101.4, 101.8, 101.1, 101.6),
            _bar(10, 101.6, 101.9, 101.2, 101.7),
            # Wick above 102.0, but body closes below 102.0 -> NOT a BOS
            _bar(11, 101.7, 102.4, 101.5, 101.8),
        ]
        self.assertEqual(vote_market_structure(bars, self._bullish_m5()).direction, "NEUTRAL")
        # Now body closes cleanly above 102.0 -> bullish BOS
        bars[-1] = _bar(11, 101.7, 102.8, 101.6, 102.5)
        self.assertEqual(vote_market_structure(bars, self._bullish_m5()).direction, "BUY")

    def test_liquidity_sweep_stop_hunt_reclaim(self):
        bars = [_bar(i, 101.0, 101.6, 100.8, 101.2) for i in range(10)]
        bars[3] = _bar(3, 101.0, 102.5, 100.9, 101.5)  # fractal high
        bars[6] = _bar(6, 101.0, 101.3, 100.0, 100.6)  # fractal low 100.0
        # Sweep below 100.0 then close back above 100.0 bullishly
        bars.append(_bar(10, 100.5, 100.7, 99.6, 100.2))
        bars.append(_bar(11, 100.2, 101.2, 99.9, 101.0))
        vote = vote_liquidity_sweep(bars)
        self.assertEqual(vote.direction, "BUY")
        self.assertEqual(vote.reason, "ssl_sweep_and_reclaim")

    def test_failure_wave_rejects_single_bar_pullback(self):
        # Single bearish pullback bar must NOT trigger (Rajan Dhall p.9)
        bars = [
            _bar(0, 100, 101, 99.8, 100.8),
            _bar(1, 100.8, 102, 100.7, 101.9),
            _bar(2, 101.9, 103, 101.8, 102.8),
            _bar(3, 102.8, 104, 102.7, 103.8),
            _bar(4, 103.8, 105, 103.7, 104.8),
            _bar(5, 104.8, 106, 104.7, 105.8),
            _bar(6, 105.8, 106.5, 105.5, 106.4),
            _bar(7, 106.4, 107.0, 106.2, 106.9),
            _bar(8, 106.9, 107.0, 106.1, 106.3),  # 1 pullback bar only
            _bar(9, 106.3, 107.5, 106.2, 107.3),
        ]
        self.assertEqual(vote_failure_wave_momentum(bars).direction, "NEUTRAL")
        # 2 bearish pullback bars followed by bullish break -> BUY
        bars[7] = _bar(7, 106.9, 107.0, 106.3, 106.5)
        bars[8] = _bar(8, 106.5, 106.6, 105.9, 106.1)
        bars[9] = _bar(9, 106.1, 107.2, 106.0, 107.1)
        self.assertEqual(vote_failure_wave_momentum(bars).direction, "BUY")

    def test_majority_confluence_fires_when_aligned(self):
        m5 = self._bullish_m5()
        # Construct M1 sequence in M5 discount (range 100.5..112.2 -> discount ~104..106)
        # that sweeps prior M5 low (104.2), taps bullish OB, completes 2-bar failure wave, and reclaims
        m1 = [
            _bar(0, 104.8, 105.2, 104.5, 104.9),
            _bar(1, 104.9, 105.5, 104.7, 105.3),
            _bar(2, 105.3, 106.0, 105.1, 105.8),
            _bar(3, 105.8, 106.2, 105.0, 105.2),
            _bar(4, 105.2, 105.4, 104.3, 104.6),  # fractal low 104.3
            _bar(5, 104.6, 105.6, 104.5, 105.5),
            _bar(6, 105.5, 106.1, 105.3, 105.9),
            _bar(7, 105.9, 106.0, 105.0, 105.2),
            _bar(8, 105.2, 105.5, 104.8, 104.9),  # bearish OB
            _bar(9, 104.9, 106.8, 104.8, 106.6),  # impulsive displacement up
            _bar(10, 106.6, 107.0, 105.8, 106.0), # pullback bar 1
            _bar(11, 106.0, 106.1, 104.0, 104.8), # pullback bar 2: sweeps 104.2 M5 low & 104.3 fractal low, taps OB
            _bar(12, 104.8, 106.5, 104.6, 106.3), # bullish reclaim & break of bar 11 high
        ]
        ev = evaluate_confluence(m1, m5, ConfluenceConfig(min_agreeing_families=3))
        self.assertEqual(ev.action, "BUY")
        self.assertGreaterEqual(ev.buy_votes, 3)
        self.assertEqual(ev.sell_votes, 0)
        self.assertIsNotNone(ev.stop_distance)
        self.assertIsNotNone(ev.target_distance)
        self.assertGreaterEqual(ev.target_distance, ev.stop_distance * 1.5 - 1e-9)

    def test_streaming_engine_compatibility_and_no_orders_submitted(self):
        # Verify MultiFamilyConfluenceStrategy plugs cleanly into engine.simulate
        start = 1700031600000  # 07:00 UTC+... inside 07-20 UTC window
        ticks = []
        price = 2000.0
        for i in range(600):
            # 1 tick every 10 seconds -> 100 minutes of synthetic ticks
            delta = 0.25 if (i // 15) % 2 == 0 else -0.18
            price += delta
            ticks.append(Tick(start + i * 10000, round(price, 2), round(price + 0.15, 2)))
        contract = Contract("XAUUSD", "USD", 100, 0.01, 0.01, 100, 0.01, 0.0, 1000, 7, "SYNTHETIC unit test")
        policy = Policy(1000, 0.005, 0.30, 0.05, 250, 300000, 60000, 0.02, 3, 60000)
        strat = MultiFamilyConfluenceStrategy(ConfluenceConfig(utc_hour_start=0, utc_hour_end=24))
        result = simulate(ticks, strat, contract, policy, {})
        self.assertEqual(result["orders_submitted"], 0)
        self.assertGreater(strat.evaluations, 50)


if __name__ == "__main__":
    unittest.main()
