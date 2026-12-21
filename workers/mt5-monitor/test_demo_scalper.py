import unittest
import math
from dataclasses import replace
from demo_scalper import ScalpingPolicy, analyze_m1, plan_demo_order

NOW = 1800000000000


def fixture():
    return dict(policy=ScalpingPolicy(), analysis={"signal": "BUY", "atr": 1, "barTime": NOW // 1000 - 60},
                spec={"point": .01, "tickSize": .01, "tickValueLoss": 1, "volumeMin": .01,
                      "volumeMax": 100, "volumeStep": .01, "stopsLevelPoints": 10, "commissionRoundTurnPerLot": 7},
                tick={"timeMs": NOW, "bid": 2000, "ask": 2000.1},
                account={"demo": True, "connected": True, "equity": 1000},
                controls={"armed": True, "stop": False, "sessionAllowed": True, "newsSafe": True,
                          "dailyLossPercent": 0, "weeklyLossPercent": 0, "drawdownPercent": 0, "lossStreak": 0, "openPositions": 0, "lastOrderMs": None}, now_ms=NOW)


class ScalperTests(unittest.TestCase):
    def test_plan_includes_protection_and_no_execution(self):
        result = plan_demo_order(**fixture())
        self.assertTrue(result["accepted"])
        self.assertFalse(result["executionEnabled"])
        self.assertLess(result["sl"], result["entry"])
        self.assertGreater(result["tp"], result["entry"])
        self.assertLessEqual(result["modeledLoss"], result["budget"])

    def test_sell_protective_prices(self):
        f = fixture(); f["analysis"]["signal"] = "SELL"
        result = plan_demo_order(**f)
        self.assertTrue(result["accepted"])
        self.assertGreater(result["sl"], result["entry"])
        self.assertLess(result["tp"], result["entry"])

    def test_zero_spread_does_not_waive_commission(self):
        f = fixture(); f["tick"]["ask"] = f["tick"]["bid"]
        f["spec"]["commissionRoundTurnPerLot"] = 1000
        self.assertFalse(plan_demo_order(**f)["accepted"])
        del f["spec"]["commissionRoundTurnPerLot"]
        self.assertFalse(plan_demo_order(**f)["accepted"])

    def test_each_account_gate_blocks(self):
        for key, value in [("demo", False), ("connected", False), ("equity", 0)]:
            f = fixture(); f["account"][key] = value
            self.assertFalse(plan_demo_order(**f)["accepted"], key)

    def test_each_risk_control_blocks(self):
        changes = {"armed": False, "stop": True, "sessionAllowed": False, "newsSafe": None,
                   "dailyLossPercent": 2, "weeklyLossPercent": 5, "drawdownPercent": 5, "lossStreak": 3, "openPositions": 1,
                   "lastOrderMs": NOW - 1000}
        for key, value in changes.items():
            f = fixture(); f["controls"][key] = value
            self.assertFalse(plan_demo_order(**f)["accepted"], key)

    def test_stale_crossed_and_spread_quotes_block(self):
        for change in [{"timeMs": NOW - 2001}, {"timeMs": NOW + 1}, {"bid": 2001}, {"ask": 2001}]:
            f = fixture(); f["tick"].update(change)
            self.assertFalse(plan_demo_order(**f)["accepted"])

    def test_unaffordable_minimum_does_not_force_larger_lot(self):
        f = fixture(); f["account"]["equity"] = 1
        self.assertFalse(plan_demo_order(**f)["accepted"])

    def test_invalid_policy_and_expired_signal(self):
        f = fixture(); f["policy"] = replace(ScalpingPolicy(), risk_percent=50)
        self.assertFalse(plan_demo_order(**f)["accepted"])
        f = fixture(); f["analysis"]["barTime"] -= 180
        self.assertFalse(plan_demo_order(**f)["accepted"])

    def candles(self):
        return [{"time": NOW // 1000 - (60 - i) * 60, "open": 2000, "high": 2001, "low": 1999, "close": 2000} for i in range(60)]

    def test_flat_prices_do_not_create_random_trades(self):
        candles = self.candles()
        a = analyze_m1(candles, NOW); b = analyze_m1(candles, NOW)
        self.assertEqual(a, b); self.assertEqual(a["signal"], "WAIT"); self.assertEqual(a["rsi14"], 50)

    def test_unfinished_missing_and_bad_candles_block(self):
        for change in [{"time": NOW // 1000}, {"low": -1}, {"close": float("nan")}]:
            candles = self.candles(); candles[-1].update(change)
            self.assertEqual(analyze_m1(candles, NOW)["signal"], "WAIT")
        candles = self.candles(); candles[10]["time"] += 1
        self.assertIn("gap", analyze_m1(candles, NOW)["reason"])
        self.assertEqual(analyze_m1([], NOW)["signal"], "WAIT")


    def test_closed_breakout_candidates_in_both_directions(self):
        for side, expected in [(1, "BUY"), (-1, "SELL")]:
            closes = [2000 + side * (i * .03 + .3 * math.sin(i * 1.5)) for i in range(60)]
            closes[-1] = max(closes[-11:-1]) + .12 if side == 1 else min(closes[-11:-1]) - .12
            candles = [{"time": NOW // 1000 - (60 - i) * 60, "open": x, "close": x, "high": x + .02, "low": x - .02} for i, x in enumerate(closes)]
            result = analyze_m1(candles, NOW)
            self.assertEqual(result["signal"], expected)

    def test_replay_never_reads_future_bars_and_never_claims_profit(self):
        from replay_scalper import replay
        candles = self.candles()
        candles += [{**candles[-1], "time": candles[-1]["time"] + 60}]
        full = replay(candles)
        short = replay(candles[:-1])
        self.assertEqual(full["decisions"][:len(short["decisions"])], short["decisions"])
        self.assertIsNone(full["profit"])
        self.assertEqual(full["ordersSubmitted"], 0)


if __name__ == "__main__": unittest.main()
