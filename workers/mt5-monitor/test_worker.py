import unittest
from types import SimpleNamespace as NS
from worker import snapshot, load_terminal_paths, MonitorService, validate_personal_binding, verify_terminal_snapshot


class FakeMT5:
    ACCOUNT_TRADE_MODE_DEMO = 0
    ACCOUNT_TRADE_MODE_REAL = 2
    DEAL_ENTRY_OUT = 1
    DEAL_ENTRY_OUT_BY = 3
    DEAL_ENTRY_INOUT = 2
    DEAL_TYPE_BUY = 0
    DEAL_TYPE_SELL = 1
    POSITION_TYPE_BUY = 0

    def __init__(self):
        self.account = NS(login=123456, server="FixtureServer", trade_mode=0, currency="USD", balance=100,
                          equity=102, leverage=2000, margin_free=90, margin=12, profit=2)
        self.terminal = NS(connected=True)
        self.positions = [NS(ticket=1, symbol="XAUUSDm", type=0, volume=.01, price_open=2000,
                             price_current=2002, sl=1998, tp=2006, profit=2, swap=0, time=1797811200)]
        self.deals = [NS(ticket=2, symbol="XAUUSDm", type=1, entry=1, volume=.01, profit=4,
                         swap=-.1, commission=-.2, fee=-.1, time=1797811200)]

    def account_info(self): return self.account
    def terminal_info(self): return self.terminal
    def positions_get(self): return self.positions
    def history_deals_get(self, *_): return self.deals


class MonitorTests(unittest.TestCase):
    def test_balance_equity_and_terminal_identity(self):
        data = snapshot(FakeMT5(), "123456", "FixtureServer")
        self.assertEqual(data["balance"], 100)
        self.assertEqual(data["equity"], 102)
        self.assertEqual(data["leverage"], 2000)
        self.assertTrue(data["isDemo"])

    def test_login_isolation(self):
        with self.assertRaises(ValueError): snapshot(FakeMT5(), "987654", "FixtureServer")

    def test_exact_server_isolation(self):
        with self.assertRaises(ValueError): snapshot(FakeMT5(), "123456", "DifferentServer")

    def test_offline_is_not_a_connected_snapshot(self):
        mt5 = FakeMT5(); mt5.terminal.connected = False
        with self.assertRaises(ValueError): snapshot(mt5, "123456", "FixtureServer")

    def test_mode_is_from_terminal_not_server_name(self):
        mt5 = FakeMT5(); mt5.account.trade_mode = 2
        self.assertFalse(snapshot(mt5, "123456", "FixtureServer")["isDemo"])
        mt5.account.trade_mode = 1
        with self.assertRaises(ValueError): snapshot(mt5, "123456", "FixtureServer")

    def test_profit_includes_reported_close_costs(self):
        data = snapshot(FakeMT5(), "123456", "FixtureServer")
        self.assertAlmostEqual(data["netClosedProfit"], 3.6)
        self.assertEqual(data["wins"], 1)
        self.assertEqual(data["history"][0]["type"], "SELL")

    def test_stop_loss_and_take_profit_are_preserved(self):
        position = snapshot(FakeMT5(), "123456", "FixtureServer")["positions"][0]
        self.assertEqual(position["sl"], 1998)
        self.assertEqual(position["tp"], 2006)

    def test_missing_positions_or_history_is_not_zero(self):
        for field in ["positions", "deals"]:
            mt5 = FakeMT5(); setattr(mt5, field, None)
            with self.assertRaises(ValueError): snapshot(mt5, "123456", "FixtureServer")

    def test_different_members_cannot_share_a_terminal(self):
        with self.assertRaises(ValueError): load_terminal_paths('{"a":"terminal.exe","b":"terminal.exe"}')

    def test_unprovisioned_member_is_rejected_before_starting_terminal(self):
        service = MonitorService({"a": "terminal.exe"}, "https://app.invalid/api/cb/bridge/heartbeat")
        with self.assertRaises(ValueError): service.connect({"userId": "b"})
        self.assertEqual(service.processes, {})


class PersonalDemoTests(unittest.TestCase):
    def env(self):
        return {"CB_PERSONAL_DEMO_ONLY": "true", "CB_PERSONAL_USER_ID": "personal", "CB_DEMO_LOGIN": "123456", "CB_DEMO_SERVER": "ExactDemo"}

    def test_single_binding(self):
        self.assertEqual(validate_personal_binding({"personal": "terminal.exe"}, self.env())["accountId"], "123456")

    def test_multiple_accounts_rejected(self):
        with self.assertRaises(ValueError):
            validate_personal_binding({"personal": "one.exe", "other": "two.exe"}, self.env())

    def test_real_and_other_identities_rejected_before_terminal_start(self):
        binding = {"userId": "personal", "accountId": "123456", "server": "ExactDemo"}
        service = MonitorService({"personal": "terminal.exe"}, "https://app.invalid", binding)
        base = {**binding, "accountMode": "demo"}
        for change in [{"accountMode": "real"}, {"accountId": "999"}, {"server": "Other"}, {"userId": "other"}]:
            with self.assertRaises(ValueError): service.connect({**base, **change})
        self.assertEqual(service.processes, {})


class PasswordVerificationTests(unittest.TestCase):
    def terminal(self):
        mt5=FakeMT5()
        mt5.account.trade_allowed=True;mt5.account.trade_expert=True
        mt5.symbol_info=lambda symbol:NS(point=.01,trade_tick_size=.01,trade_tick_value_loss=1,volume_min=.01,volume_max=10,volume_step=.01,trade_stops_level=10,trade_freeze_level=0)
        mt5.symbol_info_tick=lambda symbol:NS(bid=2000,ask=2000.1)
        mt5.symbols_get=lambda:[NS(name="GOLD.test"),NS(name="EURUSD.test")]
        return mt5

    def test_report_uses_broker_data_and_no_password_or_token(self):
        value=verify_terminal_snapshot(self.terminal(),{"accountId":"123456","server":"FixtureServer","activeSymbol":"GOLD.test"})
        self.assertEqual(value["specifications"]["leverage"],2000)
        self.assertEqual(value["specifications"]["volumeStep"],.01)
        self.assertIn("GOLD.test",value["specifications"]["symbols"])
        self.assertNotIn("password",value)
        self.assertNotIn("bridgeToken",value)

    def test_real_and_wrong_identity_rejected(self):
        mt5=self.terminal();mt5.account.trade_mode=2
        with self.assertRaises(ValueError):verify_terminal_snapshot(mt5,{"accountId":"123456","server":"FixtureServer","activeSymbol":"GOLD.test"})
        with self.assertRaises(ValueError):verify_terminal_snapshot(self.terminal(),{"accountId":"999","server":"FixtureServer","activeSymbol":"GOLD.test"})

    def test_verification_cannot_reuse_monitor_terminal_directory(self):
        with self.assertRaises(ValueError):MonitorService({"u":"terminal.exe"},"https://app.invalid",verification_paths={"u":"terminal.exe"})

    def test_verify_requires_personal_binding_before_spawning(self):
        service=MonitorService({"u":"terminal.exe"},"https://app.invalid")
        with self.assertRaises(ValueError):service.verify({"userId":"u"})
        service.binding={"userId":"u","accountId":"123","server":"ExactDemo"}
        for payload in [{"userId":"other"},{"userId":"u","accountId":"123","server":"ExactDemo","accountMode":"real"}]:
            with self.assertRaises(ValueError):service.verify(payload)


if __name__ == "__main__": unittest.main()
