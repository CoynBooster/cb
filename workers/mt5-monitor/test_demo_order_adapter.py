import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace as NS
from demo_order_adapter import DemoOrderAdapter

NOW = 1800000000000


class FakeBroker:
    ACCOUNT_TRADE_MODE_DEMO = 0
    ORDER_TYPE_BUY, ORDER_TYPE_SELL, TRADE_ACTION_DEAL, ORDER_TIME_GTC = 0, 1, 1, 0
    ORDER_FILLING_FOK, ORDER_FILLING_IOC = 0, 1
    TRADE_RETCODE_DONE, TRADE_RETCODE_DONE_PARTIAL, TRADE_RETCODE_PLACED = 10009, 10010, 10008

    def __init__(self):
        self.account = NS(login=123, server="ExactDemo", trade_mode=0, equity=1000, trade_allowed=True, trade_expert=True)
        self.terminal = NS(connected=True, trade_allowed=True)
        self.spec = NS(visible=True, point=.01, trade_tick_size=.01, volume_min=.01, volume_max=10,
                       volume_step=.01, trade_stops_level=10, filling_mode=1)
        self.tick = NS(bid=2000, ask=2000.1, time_msc=NOW)
        self.positions = (); self.orders = (); self.sent = []; self.check_ok = True
        self.response = NS(retcode=10009, order=11, deal=12)

    def account_info(self): return self.account
    def terminal_info(self): return self.terminal
    def positions_get(self): return self.positions
    def orders_get(self): return self.orders
    def symbol_info(self, symbol): return self.spec
    def symbol_info_tick(self, symbol): return self.tick
    def order_calc_profit(self, kind, symbol, volume, entry, stop): return -abs(entry - stop) / .01 * volume
    def order_check(self, request): return NS(retcode=0 if self.check_ok else 1)
    def order_send(self, request): self.sent.append(request); return self.response


def plan():
    return {"accepted": True, "side": "BUY", "entry": 2000.1, "sl": 1998.6, "tp": 2002.35,
            "volume": .01, "budget": 2.5, "signalId": f"m1-breakout-v1:{NOW // 1000 - 60}:BUY"}


class AdapterTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(); self.broker = FakeBroker(); self.path = str(Path(self.temp.name) / "intents.sqlite")
        self.adapter = DemoOrderAdapter(self.broker, self.path, login="123", server="ExactDemo", symbol="XAUUSD", clock=lambda: NOW, commission_round_turn_per_lot=7)

    def tearDown(self): self.adapter.close(); self.temp.cleanup()

    def test_dry_run_default_never_submits(self):
        result = self.adapter.submit(plan())
        self.assertEqual(result["status"], "DRY_RUN"); self.assertEqual(self.broker.sent, [])
        self.assertEqual(result["request"]["comment"], "POWERED BY COYN BOOSTER 1.0")
        self.assertGreater(result["request"]["sl"], 0); self.assertGreater(result["request"]["tp"], 0)

    def test_explicit_demo_submission_and_duplicate_block(self):
        self.assertEqual(self.adapter.submit(plan(), allow_order_send=True, permit={"armed": True, "stop": False, "sessionAllowed": True, "newsSafe": True, "expiresAtMs": self.adapter.clock() + 1000})["status"], "ACKNOWLEDGED")
        with self.assertRaises(ValueError): self.adapter.submit(plan(), allow_order_send=True, permit={"armed": True, "stop": False, "sessionAllowed": True, "newsSafe": True, "expiresAtMs": self.adapter.clock() + 1000})
        self.assertEqual(len(self.broker.sent), 1)

    def test_submission_without_manual_permit_is_blocked(self):
        with self.assertRaises(ValueError): self.adapter.submit(plan(), allow_order_send=True)
        self.assertEqual(self.broker.sent, [])

    def test_slow_broker_precheck_cannot_extend_demo_permission(self):
        clock=[NOW]
        self.adapter.clock=lambda:clock[0]
        def slow_check(_request):
            clock[0]+=1500
            return NS(retcode=0)
        self.broker.order_check=slow_check
        with self.assertRaisesRegex(ValueError,"expired"):
            self.adapter.submit(plan(),allow_order_send=True,permit={"armed":True,"stop":False,"sessionAllowed":True,"newsSafe":True,"expiresAtMs":NOW+1000})
        self.assertEqual(self.broker.sent,[])

    def test_final_clock_expiry_never_calls_order_send(self):
        times=iter([NOW,NOW,NOW+2000])
        self.adapter.clock=lambda:next(times)
        with self.assertRaisesRegex(ValueError,"expired"):
            self.adapter.submit(plan(),allow_order_send=True,permit={"armed":True,"stop":False,"sessionAllowed":True,"newsSafe":True,"expiresAtMs":NOW+1000})
        self.assertEqual(self.broker.sent,[])
        self.assertEqual(self.adapter.db.execute("SELECT status FROM intents").fetchone()[0],"NOT_SUBMITTED_EXPIRED")

    def test_terminal_switch_during_precheck_cannot_trade_other_account(self):
        def switch_account(_request):
            self.broker.account.login=999
            return NS(retcode=0)
        self.broker.order_check=switch_account
        with self.assertRaisesRegex(ValueError,"Terminal identity"):
            self.adapter.submit(plan(),allow_order_send=True,permit={"armed":True,"stop":False,"sessionAllowed":True,"newsSafe":True,"expiresAtMs":NOW+1000})
        self.assertEqual(self.broker.sent,[])

    def test_new_manual_exposure_during_precheck_blocks_order(self):
        def manual_position(_request):
            self.broker.positions=(NS(ticket=99),)
            return NS(retcode=0)
        self.broker.order_check=manual_position
        with self.assertRaisesRegex(ValueError,"Terminal identity"):
            self.adapter.submit(plan(),allow_order_send=True,permit={"armed":True,"stop":False,"sessionAllowed":True,"newsSafe":True,"expiresAtMs":NOW+1000})
        self.assertEqual(self.broker.sent,[])

    def test_unknown_commission_cannot_be_assumed_free(self):
        self.adapter.commission = None
        with self.assertRaises(ValueError): self.adapter.submit(plan())
        self.assertEqual(self.broker.sent, [])

    def test_real_and_wrong_terminal_block(self):
        self.broker.account.trade_mode = 2
        with self.assertRaises(ValueError): self.adapter.submit(plan(), allow_order_send=True, permit={"armed": True, "stop": False, "sessionAllowed": True, "newsSafe": True, "expiresAtMs": self.adapter.clock() + 1000})
        self.broker.account.trade_mode = 0; self.broker.account.server = "Other"
        with self.assertRaises(ValueError): self.adapter.submit(plan(), allow_order_send=True, permit={"armed": True, "stop": False, "sessionAllowed": True, "newsSafe": True, "expiresAtMs": self.adapter.clock() + 1000})
        self.assertEqual(self.broker.sent, [])

    def test_timeout_blocks_replay_after_restart(self):
        self.broker.response = None
        self.assertEqual(self.adapter.submit(plan(), allow_order_send=True, permit={"armed": True, "stop": False, "sessionAllowed": True, "newsSafe": True, "expiresAtMs": self.adapter.clock() + 1000})["status"], "UNKNOWN")
        self.adapter.close()
        self.adapter = DemoOrderAdapter(self.broker, self.path, login="123", server="ExactDemo", symbol="XAUUSD", clock=lambda: NOW + 60001, commission_round_turn_per_lot=7)
        self.broker.tick.time_msc = NOW + 60001
        new = plan(); new["signalId"] = f"m1-breakout-v1:{NOW // 1000}:BUY"
        with self.assertRaisesRegex(ValueError, "unresolved"): self.adapter.submit(new, allow_order_send=True, permit={"armed": True, "stop": False, "sessionAllowed": True, "newsSafe": True, "expiresAtMs": self.adapter.clock() + 1000})
        self.assertEqual(len(self.broker.sent), 1)

    def test_partial_fill_stays_locked(self):
        self.broker.response.retcode = self.broker.TRADE_RETCODE_DONE_PARTIAL
        self.assertEqual(self.adapter.submit(plan(), allow_order_send=True, permit={"armed": True, "stop": False, "sessionAllowed": True, "newsSafe": True, "expiresAtMs": self.adapter.clock() + 1000})["status"], "PARTIAL")

    def test_risk_check_stop_and_permissions_block(self):
        for mutate in [lambda: setattr(self.broker.account, "trade_allowed", False),
                       lambda: setattr(self.broker, "positions", (NS(ticket=99),)),
                       lambda: setattr(self.broker, "orders", None),
                       lambda: setattr(self.broker, "check_ok", False),
                       lambda: setattr(self.broker.tick, "time_msc", NOW - 3000)]:
            self.broker = FakeBroker(); self.adapter.mt5 = self.broker; mutate()
            with self.assertRaises(ValueError): self.adapter.submit(plan(), allow_order_send=True, permit={"armed": True, "stop": False, "sessionAllowed": True, "newsSafe": True, "expiresAtMs": self.adapter.clock() + 1000})
            self.assertEqual(self.broker.sent, [])

    def test_invalid_protective_prices_and_volume_block(self):
        for change in [{"sl": 2001}, {"tp": 1999}, {"volume": .015}, {"volume": 1}, {"sl": float("nan")}, {"budget": 999999, "volume": 1}]:
            p = plan(); p.update(change)
            with self.assertRaises(ValueError): self.adapter.submit(p, allow_order_send=True, permit={"armed": True, "stop": False, "sessionAllowed": True, "newsSafe": True, "expiresAtMs": self.adapter.clock() + 1000})
        self.assertEqual(self.broker.sent, [])


if __name__ == "__main__": unittest.main()
