import unittest
from types import SimpleNamespace as NS

from demo_scalper import (
    ScalpingPolicy,
    analyze_m1,
    compute_trailing_stop,
    plan_demo_order,
    plan_hft_pending_orders,
)
from run_paper_workflow import fixture
import test_outbound_worker as fixtures


class AllBundleUpgradeTests(unittest.TestCase):
    def test_all_bundle_strategy_metadata_and_confluence(self):
        now, bars, _ = fixture(fixtures.NOW)
        res = analyze_m1(bars, now)
        self.assertEqual(res["strategyBundle"], "ALL_BUNDLE_STRATEGY")
        self.assertIn(res["signal"], ("BUY", "SELL", "WAIT"))
        if res["signal"] in ("BUY", "SELL"):
            self.assertIn("All-Bundle Strategy", res["reason"])
            self.assertTrue(len(res["matchedStrategies"]) >= 1)

    def test_compute_trailing_stop_locks_break_even_and_never_widens(self):
        # Not enough profit yet (< 0.75R)
        self.assertIsNone(
            compute_trailing_stop(
                side="BUY", entry=3500.0, current_sl=3498.0, current_price=3501.0, atr=1.0, tick_size=0.01
            )
        )
        # Reached 1.5R profit -> should move SL above entry (break-even / trailing)
        new_sl = compute_trailing_stop(
            side="BUY", entry=3500.0, current_sl=3498.0, current_price=3503.0, atr=1.0, tick_size=0.01
        )
        self.assertIsNotNone(new_sl)
        self.assertGreater(new_sl, 3500.0)
        self.assertLess(new_sl, 3503.0)

        # SELL side profit trail
        sell_sl = compute_trailing_stop(
            side="SELL", entry=3500.0, current_sl=3502.0, current_price=3497.0, atr=1.0, tick_size=0.01
        )
        self.assertIsNotNone(sell_sl)
        self.assertLess(sell_sl, 3500.0)
        self.assertGreater(sell_sl, 3497.0)

    def test_hft_pending_orders_plan_buy_stop_and_sell_stop(self):
        _, bars, tick = fixture(fixtures.NOW)
        spec = {"point": 0.01, "tickSize": 0.01, "stopsLevelPoints": 10}
        orders = plan_hft_pending_orders(candles=bars, tick=tick, spec=spec, atr=1.5)
        self.assertEqual(len(orders), 2)
        self.assertEqual(orders[0]["orderType"], "BUY_STOP")
        self.assertGreater(orders[0]["tp"], orders[0]["entry"])
        self.assertLess(orders[0]["sl"], orders[0]["entry"])
        self.assertEqual(orders[1]["orderType"], "SELL_STOP")
        self.assertLess(orders[1]["tp"], orders[1]["entry"])
        self.assertGreater(orders[1]["sl"], orders[1]["entry"])

    def test_multi_order_basket_up_to_six_positions(self):
        now, bars, tick = fixture(fixtures.NOW)
        analysis = analyze_m1(bars, now)
        spec = {
            "point": 0.01,
            "tickSize": 0.01,
            "tickValueLoss": 1.0,
            "volumeMin": 0.01,
            "volumeMax": 10.0,
            "volumeStep": 0.01,
            "stopsLevelPoints": 10,
            "commissionRoundTurnPerLot": 7.0,
        }
        policy = ScalpingPolicy(risk_percent=1.0, max_open_positions=6)
        controls = {
            "armed": True,
            "stop": False,
            "sessionAllowed": True,
            "newsSafe": True,
            "dailyLossPercent": 0,
            "weeklyLossPercent": 0,
            "drawdownPercent": 0,
            "lossStreak": 0,
            "openPositions": 5,
            "lastOrderMs": None,
        }
        res_ok = plan_demo_order(
            policy=policy,
            analysis=analysis,
            spec=spec,
            tick=tick,
            account={"demo": True, "connected": True, "equity": 1000.0},
            controls=controls,
            now_ms=now,
        )
        self.assertTrue(res_ok["accepted"])
        self.assertEqual(res_ok["strategyBundle"], "ALL_BUNDLE_STRATEGY")

        controls["openPositions"] = 6
        res_cap = plan_demo_order(
            policy=policy,
            analysis=analysis,
            spec=spec,
            tick=tick,
            account={"demo": True, "connected": True, "equity": 1000.0},
            controls=controls,
            now_ms=now,
        )
        self.assertFalse(res_cap["accepted"])
        self.assertIn("Basket cap (6 positions)", res_cap["reason"])

    def test_mistake_guard_blocks_repeated_losing_pattern(self):
        t = fixtures.OutboundTests()
        t.setUp()
        try:
            t.worker.db.execute(
                "INSERT INTO mistake_guard(pattern,blocked_until_ms,losses) VALUES(?,?,1)",
                (f"XAUUSD:BUY:H{__import__('datetime').datetime.fromtimestamp(fixtures.NOW / 1000.0, __import__('datetime').timezone.utc).hour}", fixtures.NOW + 600000),
            )
            t.worker.db.commit()
            # Timestamp 1800000000000 ms is UTC hour 16
            self.assertTrue(t.worker.is_pattern_cooled_down("XAUUSD", "BUY", fixtures.NOW))
            self.assertFalse(t.worker.is_pattern_cooled_down("XAUUSD", "SELL", fixtures.NOW))
            self.assertFalse(t.worker.is_pattern_cooled_down("XAUUSD", "BUY", fixtures.NOW + 700000))
        finally:
            t.tearDown()


if __name__ == "__main__":
    unittest.main()
