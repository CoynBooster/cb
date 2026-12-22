"""Demo execution adapter candidate. NOT wired to website or monitoring worker.

Default is dry-run. Only an authenticated future controller may pass an accepted
plan and enable submission after demo acceptance. Actual MT5 behavior has not
been tested here. A durable uncertain-intent lock prevents blind retries.
"""
import math
import sqlite3
import time


class NotSubmitted(ValueError):
    """Only explicit local rejections before order_send may use this type."""


class DemoOrderAdapter:
    def __init__(self, mt5, database_path, *, login, server, symbol, magic=260122, clock=None, commission_round_turn_per_lot=None):
        self.mt5, self.login, self.server, self.symbol, self.magic = mt5, str(login), server, symbol, magic
        self.commission = commission_round_turn_per_lot
        self.clock = clock or (lambda: int(time.time() * 1000))
        self.db = sqlite3.connect(database_path, timeout=5)
        self.db.execute("PRAGMA journal_mode=WAL")
        self.db.execute("CREATE TABLE IF NOT EXISTS intents (id TEXT PRIMARY KEY, started_ms INTEGER NOT NULL, status TEXT NOT NULL, broker_order TEXT, broker_deal TEXT)")
        self.db.commit()

    def close(self):
        self.db.close()

    def submit(self, plan, *, allow_order_send=False, permit=None, max_spread_points=30, spread_filter_enabled=True, max_risk_percent=0.5, burst=None, siblings=()):
        # Never accept arbitrary MQL commands, account IDs or symbols in a plan.
        if not isinstance(plan, dict) or plan.get("accepted") is not True or plan.get("side") not in ("BUY", "SELL"):
            raise NotSubmitted("An accepted, validated strategy plan is required.")
        for key in ("entry", "sl", "tp", "volume", "budget"):
            if not isinstance(plan.get(key), (int, float)) or isinstance(plan[key], bool) or not math.isfinite(plan[key]) or plan[key] <= 0:
                raise NotSubmitted("Order plan contains an invalid numeric field.")
        signal_id = plan.get("signalId", "")
        if not isinstance(signal_id, str) or not (signal_id.startswith("m1-breakout-v1:") or signal_id.startswith("demo-connectivity-test:")) or len(signal_id) > 150:
            raise NotSubmitted("A stable strategy signal ID is required.")
        parts = signal_id.split(":")
        if len(parts) != 3 or parts[2] != plan["side"]:
            raise NotSubmitted("Signal identity does not match the order side.")
        try:
            signal_time = int(parts[1]) * 1000 + 60000
        except (ValueError, IndexError):
            raise NotSubmitted("Invalid signal timestamp.") from None
        now = self.clock()
        if signal_time > now or now - signal_time > 90000:
            raise NotSubmitted("Signal expired or unfinished.")
        m = self.mt5
        account, terminal = m.account_info(), m.terminal_info()
        if account is None or terminal is None or not terminal.connected or account.trade_mode != m.ACCOUNT_TRADE_MODE_DEMO:
            raise NotSubmitted("Connected DEMO terminal required. Real accounts are rejected.")
        if str(account.login) != self.login or account.server != self.server:
            raise NotSubmitted("Terminal identity differs from the bound demo account.")
        if not account.trade_allowed or not account.trade_expert or not terminal.trade_allowed:
            raise NotSubmitted("Terminal/account trading permissions are not enabled.")
        positions, orders = m.positions_get(), m.orders_get()
        def safe_exposure(ps, os):
            if ps is None or os is None or len(os) or len(ps)!=len(siblings):return False
            if not siblings:return True
            return (burst and len(siblings)<6 and {str(p.ticket) for p in ps}==set(siblings)
                    and all(p.symbol==self.symbol and p.magic==self.magic and p.sl>0 and p.tp>0 for p in ps))
        if not safe_exposure(positions,orders):
            raise NotSubmitted("Existing or unknown exposure blocks a new demo order.")
        spec, tick = m.symbol_info(self.symbol), m.symbol_info_tick(self.symbol)
        if spec is None or tick is None or not spec.visible:
            raise NotSubmitted("Bound symbol is unavailable in Market Watch.")
        numbers = (tick.bid, tick.ask, tick.time_msc, spec.point, spec.trade_tick_size, spec.volume_min, spec.volume_max, spec.volume_step, spec.trade_stops_level, account.equity)
        if not all(isinstance(v, (int, float)) and math.isfinite(v) for v in numbers) or min(spec.point, spec.trade_tick_size, spec.volume_step, spec.volume_min, account.equity, tick.bid) <= 0 or tick.ask < tick.bid:
            raise NotSubmitted("Broker data is incomplete or invalid.")
        if tick.time_msc > now or now - tick.time_msc > 2000:
            raise NotSubmitted("Quote is stale or future-dated.")
        if type(spread_filter_enabled) is not bool or type(max_spread_points) not in (int,float) or not math.isfinite(max_spread_points) or max_spread_points<=0:
            raise NotSubmitted("Explicit Boolean spread-filter policy and positive ceiling required.")
        if spread_filter_enabled and (tick.ask - tick.bid) / spec.point > max_spread_points:
            raise NotSubmitted("Actual spread is above the adapter safety ceiling.")
        price = tick.ask if plan["side"] == "BUY" else tick.bid
        if abs(price - plan["entry"]) > 5 * spec.point + 1e-9:
            raise NotSubmitted("Price moved beyond the allowed pre-submit drift.")
        v = plan["volume"]
        if v < spec.volume_min or v > spec.volume_max or abs(v / spec.volume_step - round(v / spec.volume_step)) > 1e-7:
            raise NotSubmitted("Volume violates broker limits.")
        for key in ("sl", "tp"):
            if abs(plan[key] / spec.trade_tick_size - round(plan[key] / spec.trade_tick_size)) > 1e-6:
                raise NotSubmitted("Protective price violates tick-size precision.")
        minimum = max(spec.trade_stops_level * spec.point, spec.trade_tick_size)
        if plan["side"] == "BUY":
            valid_stops = plan["sl"] <= tick.bid - minimum and plan["tp"] >= tick.bid + minimum
        else:
            valid_stops = plan["sl"] >= tick.ask + minimum and plan["tp"] <= tick.ask - minimum
        if not valid_stops:
            raise NotSubmitted("SL/TP violate side or current broker stop distance.")
        kind = m.ORDER_TYPE_BUY if plan["side"] == "BUY" else m.ORDER_TYPE_SELL
        if type(max_risk_percent) not in (int,float) or not math.isfinite(max_risk_percent) or not 0<max_risk_percent<=2:
            raise NotSubmitted("Explicit demo risk ceiling must be positive and at most 2 percent.")
        loss = m.order_calc_profit(kind, self.symbol, v, price, plan["sl"])
        if not isinstance(self.commission, (int, float)) or isinstance(self.commission, bool) or not math.isfinite(self.commission) or self.commission < 0:
            raise NotSubmitted("Confirm round-turn commission from broker records before preparing orders.")
        if loss is None or not math.isfinite(loss) or loss >= 0 or abs(loss) + v * self.commission > min(plan["budget"], account.equity * max_risk_percent / 100) + 1e-8:
            raise NotSubmitted("Broker-calculated stop loss exceeds risk budget.")
        # Conservative maximum budget is independent of any browser-supplied budget.
        # Round-trip commission was modeled by the planner; actual costs/slippage
        # must still be reconciled in terminal acceptance tests.
        filling = m.ORDER_FILLING_FOK if spec.filling_mode & 1 else m.ORDER_FILLING_IOC if spec.filling_mode & 2 else None
        if filling is None:
            raise NotSubmitted("No supported FOK/IOC filling policy is verified.")
        request = {"action": m.TRADE_ACTION_DEAL, "symbol": self.symbol, "volume": v, "type": kind,
                   "price": price, "sl": plan["sl"], "tp": plan["tp"], "deviation": 5,
                   "magic": self.magic, "comment": "POWERED BY COYN BOOSTER 1.0", "type_time": m.ORDER_TIME_GTC,
                   "type_filling": filling}
        checked = m.order_check(request)
        if checked is None or checked.retcode != 0:
            raise NotSubmitted("Broker order_check did not accept the request. No submission.")
        if not allow_order_send:
            return {"status": "DRY_RUN", "submitted": False, "request": request}
        if allow_order_send is not True:
            raise NotSubmitted("Submission requires the explicit Boolean True, not a truthy value.")
        # Broker order_check can block; a precheck-start timestamp must not
        # extend the caller's short-lived activation permission.
        now = self.clock()
        if signal_time > now or now - signal_time > 90000 or tick.time_msc > now or now - tick.time_msc > 2000:
            raise NotSubmitted("Signal or quote expired during broker precheck.")
        if not isinstance(permit, dict) or any(permit.get(key) is not value for key, value in
                {"armed": True, "stop": False, "sessionAllowed": True, "newsSafe": True}.items()):
            raise NotSubmitted("An explicit manual demo activation and safe-session permit is required.")
        expiry = permit.get("expiresAtMs")
        if not isinstance(expiry, (int, float)) or isinstance(expiry, bool) or not math.isfinite(expiry) or not now < expiry <= now + 5000:
            raise NotSubmitted("Demo permit is expired or too long-lived.")
        intent_id = f"{self.login}:{self.server}:{self.symbol}:{signal_id}"
        if burst:
            intent_id += f":burst:{burst}:{len(siblings)}"
        # A committed intent is recorded before the broker call. Any uncertain
        # result remains locked for manual reconciliation; no automatic retry.
        self.db.execute("BEGIN IMMEDIATE")
        try:
            if self.db.execute("SELECT 1 FROM intents WHERE id=?", (intent_id,)).fetchone():
                raise NotSubmitted("Duplicate signal blocked.")
            if self.db.execute("SELECT 1 FROM intents WHERE status IN ('SUBMITTING','UNKNOWN','PENDING','PARTIAL')").fetchone():
                raise NotSubmitted("An unresolved broker intent requires reconciliation.")
            last = self.db.execute("SELECT MAX(started_ms) FROM intents").fetchone()[0]
            if siblings:
                owned=self.db.execute("SELECT broker_order FROM intents WHERE id LIKE ? AND status='ACKNOWLEDGED'",(f'%:burst:{burst}:%',)).fetchall()
                if set(siblings)!={r[0] for r in owned}:raise NotSubmitted('Basket ownership mismatch.')
            elif last is not None and now - last < (5000 if burst else 60000):
                raise NotSubmitted("Persistent one-minute cooldown is active.")
            self.db.execute("INSERT INTO intents(id,started_ms,status) VALUES(?,?,?)", (intent_id, now, "SUBMITTING"))
            self.db.commit()
        except Exception:
            self.db.rollback()
            raise
        # A DB lock/fsync may also consume the remaining permit. Recheck at
        # the LAST local boundary before any order submission, never after.
        submit_now = self.clock()
        if not now <= submit_now < expiry or submit_now - signal_time > 90000 or submit_now - tick.time_msc > 2000:
            self.db.execute("UPDATE intents SET status='NOT_SUBMITTED_EXPIRED' WHERE id=?", (intent_id,))
            self.db.commit()
            raise NotSubmitted("Demo permit expired before submission; no order sent.")
        latest_account, latest_terminal = m.account_info(), m.terminal_info()
        latest_tick = m.symbol_info_tick(self.symbol)
        latest_positions, latest_orders = m.positions_get(), m.orders_get()
        final_now = self.clock()
        identity_safe = (latest_account is not None and latest_terminal is not None and latest_terminal.connected
            and latest_account.trade_mode == m.ACCOUNT_TRADE_MODE_DEMO and str(latest_account.login) == self.login
            and latest_account.server == self.server and latest_account.trade_allowed and latest_account.trade_expert and latest_terminal.trade_allowed)
        exposure_safe = safe_exposure(latest_positions,latest_orders)
        quote_safe = (latest_tick is not None and isinstance(latest_tick.time_msc, (int, float))
            and final_now >= latest_tick.time_msc and final_now - latest_tick.time_msc <= 2000
            and math.isfinite(latest_tick.bid) and math.isfinite(latest_tick.ask) and 0 < latest_tick.bid <= latest_tick.ask
            and abs((latest_tick.ask if plan["side"] == "BUY" else latest_tick.bid) - price) <= 5 * spec.point + 1e-9)
        if not identity_safe or not exposure_safe or not quote_safe or not submit_now <= final_now < expiry:
            self.db.execute("UPDATE intents SET status='NOT_SUBMITTED_CHANGED' WHERE id=?", (intent_id,))
            self.db.commit()
            raise NotSubmitted("Terminal identity, exposure, quote or permit changed before submission; no order sent.")
        try:
            response = m.order_send(request)
        except Exception:
            response = None
        if response is None:
            status = "UNKNOWN"
        elif response.retcode == m.TRADE_RETCODE_DONE:
            status = "ACKNOWLEDGED"  # Not proof the position is later closed or profitable.
        elif response.retcode == m.TRADE_RETCODE_DONE_PARTIAL:
            status = "PARTIAL"
        elif response.retcode == m.TRADE_RETCODE_PLACED:
            status = "PENDING"
        else:
            # Timeout/connection/rejection differences must be reconciled by the
            # controller; conservatively lock every non-success result.
            status = "UNKNOWN"
        self.db.execute("UPDATE intents SET status=?,broker_order=?,broker_deal=? WHERE id=?", (
            status, str(getattr(response, "order", "")), str(getattr(response, "deal", "")), intent_id))
        self.db.commit()
        return {"status": status, "submitted": True, "intentId": intent_id,
                "brokerOrder": str(getattr(response, "order", "")), "brokerDeal": str(getattr(response, "deal", ""))}
