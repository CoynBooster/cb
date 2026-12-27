import unittest

from research.scalping.data import Bar, Tick
from research.scalping.ifvg_candidate import (
    IfvgConfig,
    IfvgTickCandidate,
    evaluate_ifvg_candidate,
    next_one_tick_trail_stop,
)


BASE_MS = 1_700_000_000_000
CONFIG = IfvgConfig(trigger_tick_size=0.01, minimum_stop_distance=0.02)


def bar(time_ms, open_, high, low, close, contiguous=True):
    return Bar(time_ms, open_, high, low, close, 5, contiguous)


def bullish_m5(count=48):
    latest_m1_start = BASE_MS + 44 * 60_000
    tick_time = latest_m1_start + 70_000
    latest_closed_m5 = tick_time // 300_000 * 300_000 - 300_000
    start = latest_closed_m5 - (count - 1) * 300_000
    result = []
    for index in range(count):
        open_ = 100 + index * 0.2
        result.append(bar(start + index * 300_000, open_, open_ + 0.3, open_ - 0.1, open_ + 0.2))
    return result


def ifvg_m1():
    result = []
    for index in range(45):
        result.append(bar(BASE_MS + index * 60_000, 100.0, 100.3, 99.8, 100.05))
    # Bearish three-candle imbalance: candle 3 high remains below candle 1 low.
    result[30] = bar(BASE_MS + 30 * 60_000, 100.2, 100.4, 100.0, 100.1)
    result[31] = bar(BASE_MS + 31 * 60_000, 99.9, 100.0, 99.7, 99.8)
    result[32] = bar(BASE_MS + 32 * 60_000, 99.85, 99.9, 99.6, 99.7)
    # Close above the gap to invert it, then current bar retests and rejects.
    result[34] = bar(BASE_MS + 34 * 60_000, 100.05, 100.35, 100.01, 100.2)
    result[43] = bar(BASE_MS + 43 * 60_000, 100.0, 100.3, 99.7, 100.05)
    result[44] = bar(BASE_MS + 44 * 60_000, 100.0, 100.3, 99.91, 100.1)
    return result


def tick_for(m1, spread=0.01, age_ms=70_000):
    last = m1[-1]
    bid = last.close + 0.01
    return Tick(last.time_ms + age_ms, bid, bid + spread)


class IfvgCandidateTests(unittest.TestCase):
    def test_completed_ifvg_liquidity_sweep_and_m5_trend_produce_research_signal(self):
        m1 = ifvg_m1()
        result = evaluate_ifvg_candidate(tick_for(m1), m1, bullish_m5(), CONFIG)
        self.assertIsNotNone(result)
        self.assertEqual(result.side, "BUY")
        self.assertIn("ifvg_retest_liquidity_sweep", result.reason)
        self.assertGreater(result.target_distance, result.stop_distance)

    def test_missing_stale_or_discontinuous_data_waits(self):
        m1 = ifvg_m1()
        self.assertIsNone(evaluate_ifvg_candidate(tick_for(m1), m1[:20], bullish_m5(), CONFIG))
        self.assertIsNone(evaluate_ifvg_candidate(tick_for(m1, age_ms=180_000), m1, bullish_m5(), CONFIG))
        broken = list(m1)
        broken[-3] = bar(broken[-3].time_ms, 100, 100.3, 99.8, 100.05, contiguous=False)
        self.assertIsNone(evaluate_ifvg_candidate(tick_for(broken), broken, bullish_m5(), CONFIG))
        gapped = list(m1)
        for index in (-2, -1):
            previous = gapped[index]
            gapped[index] = bar(
                previous.time_ms + 60_000,
                previous.open,
                previous.high,
                previous.low,
                previous.close,
            )
        self.assertIsNone(evaluate_ifvg_candidate(tick_for(gapped), gapped, bullish_m5(), CONFIG))

    def test_wrong_m5_direction_and_excessive_spread_wait(self):
        m1 = ifvg_m1()
        m5 = bullish_m5()
        falling = []
        for index, item in enumerate(m5):
            open_ = 110 - index * 0.2
            falling.append(bar(item.time_ms, open_, open_ + 0.1, open_ - 0.3, open_ - 0.2))
        self.assertIsNone(evaluate_ifvg_candidate(tick_for(m1), m1, falling, CONFIG))
        self.assertIsNone(evaluate_ifvg_candidate(tick_for(m1, spread=0.5), m1, m5, CONFIG))

    def test_callback_deduplicates_the_same_closed_m1_bar(self):
        m1 = ifvg_m1()
        strategy = IfvgTickCandidate(CONFIG)
        last = m1[-1]
        no_trigger = Tick(last.time_ms + 70_000, last.close, last.close + 0.01)
        self.assertIsNone(strategy(no_trigger, m1, bullish_m5()))
        tick = tick_for(m1)
        self.assertIsNotNone(strategy(tick, m1, bullish_m5()))
        self.assertIsNone(strategy(tick, m1, bullish_m5()))
        self.assertEqual(strategy.evaluations, 3)
        self.assertEqual(strategy.signals_emitted, 1)

        # A later retest of the same inverted gap is still the same candidate setup.
        m1.append(bar(BASE_MS + 45 * 60_000, 100.0, 100.3, 99.91, 100.1))
        self.assertIsNone(strategy(tick_for(m1), m1, bullish_m5()))
        self.assertEqual(strategy.signals_emitted, 1)

    def test_unknown_broker_tick_or_stop_distance_fails_closed(self):
        m1 = ifvg_m1()
        self.assertIsNone(
            evaluate_ifvg_candidate(
                tick_for(m1), m1, bullish_m5(), IfvgConfig(trigger_tick_size=0.01)
            )
        )

    def test_one_tick_trail_moves_only_after_costs_and_broker_distance(self):
        common = {
            "side": "BUY",
            "current_stop": 100.05,
            "entry_price": 100.05,
            "executable_bid": 100.20,
            "executable_ask": 100.21,
            "last_advanced_price": 100.10,
            "best_favorable_price": 100.11,
            "tick_size": 0.01,
            "minimum_stop_distance": 0.02,
            "net_profit": 2.0,
            "round_trip_cost": 0.5,
            "tick_value_per_lot": 1.0,
            "volume": 1.0,
        }
        self.assertEqual(next_one_tick_trail_stop(**common), (100.06, 100.11))
        self.assertIsNone(next_one_tick_trail_stop(**{**common, "net_profit": 1.0}))
        self.assertIsNone(next_one_tick_trail_stop(**{**common, "minimum_stop_distance": 0.2}))

    def test_one_tick_trail_is_monotonic_for_sell_positions(self):
        result = next_one_tick_trail_stop(
            side="SELL",
            current_stop=99.95,
            entry_price=100.0,
            executable_bid=99.79,
            executable_ask=99.80,
            last_advanced_price=99.90,
            best_favorable_price=99.89,
            tick_size=0.01,
            minimum_stop_distance=0.02,
            net_profit=2.0,
            round_trip_cost=0.5,
            tick_value_per_lot=1.0,
            volume=1.0,
        )
        self.assertEqual(result, (99.94, 99.89))


if __name__ == "__main__":
    unittest.main()
