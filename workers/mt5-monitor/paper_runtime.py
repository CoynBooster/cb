"""Connected PAPER workflow reusing the existing strategy, risk planner and adapter.

No MT5 import, passwords, network, live activation or broker credentials. All
prices, accounts, fills and P&L in this module are explicitly simulated.
"""
import json
import sqlite3
import time
from types import SimpleNamespace as NS

from demo_scalper import ScalpingPolicy, analyze_m1, ema, finite, plan_demo_order
from demo_order_adapter import DemoOrderAdapter


def closed_m5(m1, now_ms):
    """UTC-aligned aggregation; use complete groups only, never future bars."""
    groups = {}
    for bar in m1:
        stamp = bar.get("time")
        if not finite(stamp) or stamp % 60 or stamp * 1000 + 60000 > now_ms:
            raise ValueError("M1 data must be closed and minute-aligned.")
        bucket = int(stamp // 300 * 300)
        groups.setdefault(bucket, []).append(bar)
    result = []
    for bucket, rows in sorted(groups.items()):
        rows = sorted(rows, key=lambda row: row["time"])
        if [row["time"] for row in rows] != [bucket + i * 60 for i in range(5)]:
            continue
        if bucket * 1000 + 300000 > now_ms:
            continue
        result.append({"time": bucket, "open": rows[0]["open"], "high": max(r["high"] for r in rows),
                       "low": min(r["low"] for r in rows), "close": rows[-1]["close"]})
    return result


class PaperTerminal:
    """Fake broker interface consumed by the real demo precheck/intent adapter."""
    ACCOUNT_TRADE_MODE_DEMO = 0
    ORDER_TYPE_BUY, ORDER_TYPE_SELL = 0, 1
    TRADE_ACTION_DEAL, ORDER_TIME_GTC = 1, 0
    ORDER_FILLING_FOK, ORDER_FILLING_IOC = 0, 1
    TRADE_RETCODE_DONE, TRADE_RETCODE_DONE_PARTIAL, TRADE_RETCODE_PLACED = 10009, 10010, 10008

    def __init__(self, login, server, symbol, spec, clock):
        self.login, self.server, self.symbol, self.contract, self.clock = login, server, symbol, spec, clock
        self.sent = []
        self.account = NS(login=login, server=server, trade_mode=0, equity=1000.0, trade_allowed=True, trade_expert=True)
        self.terminal = NS(connected=True, trade_allowed=True)
        self.tick = NS(bid=2000.0, ask=2000.1, time_msc=clock())
        self.spec = NS(visible=True, point=spec["point"], trade_tick_size=spec["tickSize"],
                       volume_min=spec["volumeMin"], volume_max=spec["volumeMax"], volume_step=spec["volumeStep"],
                       trade_stops_level=spec["stopsLevelPoints"], filling_mode=1)
        self.unknown = False

    def account_info(self): return self.account
    def terminal_info(self): return self.terminal
    def symbol_info(self, symbol): return self.spec if symbol == self.symbol else None
    def symbol_info_tick(self, symbol): return self.tick if symbol == self.symbol else None
    def positions_get(self): return ()
    def orders_get(self): return ()
    def order_calc_profit(self, kind, symbol, volume, entry, stop):
        direction = 1 if kind == self.ORDER_TYPE_BUY else -1
        return direction * (stop - entry) / self.contract["tickSize"] * self.contract["tickValueLoss"] * volume
    def order_check(self, request): return NS(retcode=0)
    def order_send(self, request):
        self.sent.append(dict(request))
        if self.unknown: return None
        return NS(retcode=self.TRADE_RETCODE_DONE, order=len(self.sent), deal=len(self.sent))


class PaperRuntime:
    """Durable single-owner/multi-profile paper runner; NOT a web auth boundary.

    Internal callers supply a trusted owner. Exposing this directly to browser
    JSON without authenticated owner checks would be unsafe. Profiles are MOCK
    accounts; they do not provision or authorize real MT5 terminals.
    """
    def __init__(self, directory, owner, account_id, broker="exness", clock=None):
        from pathlib import Path
        import re
        if not isinstance(owner, str) or not owner or not re.fullmatch(r"[A-Za-z0-9_-]{1,64}", account_id):
            raise ValueError("Trusted owner and safe account profile required.")
        self.clock = clock or (lambda: int(time.time() * 1000))
        self.owner, self.account_id = owner, account_id
        path = Path(directory)
        path.mkdir(parents=True, exist_ok=True)
        self.db = sqlite3.connect(path / f"{account_id}-paper.sqlite", timeout=5)
        self.db.execute("PRAGMA journal_mode=WAL")
        self.db.executescript("""
          CREATE TABLE IF NOT EXISTS binding(id INTEGER PRIMARY KEY CHECK(id=1),owner TEXT NOT NULL,broker TEXT NOT NULL);
          CREATE TABLE IF NOT EXISTS settings(id INTEGER PRIMARY KEY CHECK(id=1),armed INTEGER NOT NULL DEFAULT 0,stopped INTEGER NOT NULL DEFAULT 1,balance REAL NOT NULL DEFAULT 1000,peak REAL NOT NULL DEFAULT 1000,day_key TEXT,day_start REAL,week_key TEXT,week_start REAL,streak INTEGER NOT NULL DEFAULT 0,last_order_ms INTEGER);
          CREATE TABLE IF NOT EXISTS positions(id TEXT PRIMARY KEY,side TEXT,entry REAL,sl REAL,tp REAL,volume REAL,opened_ms INTEGER,status TEXT,closed_ms INTEGER,exit REAL,pnl REAL,reason TEXT);
          CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY AUTOINCREMENT,at_ms INTEGER NOT NULL,kind TEXT NOT NULL,payload TEXT NOT NULL);
        """)
        self.db.execute("INSERT OR IGNORE INTO binding(id,owner,broker) VALUES(1,?,?)", (owner, broker))
        self.db.execute("INSERT OR IGNORE INTO settings(id) VALUES(1)")
        self.db.commit()
        if self.db.execute("SELECT owner,broker FROM binding WHERE id=1").fetchone() != (owner, broker):
            self.db.close()
            raise ValueError("Profile is bound to another owner or broker label.")
        # Restart never rearms trading, even in simulation.
        self.db.execute("UPDATE settings SET armed=0,stopped=1 WHERE id=1")
        self.db.commit()
        self.spec = {"point": .01, "tickSize": .01, "tickValueLoss": 1.0, "volumeMin": .01,
                     "volumeMax": 10.0, "volumeStep": .01, "stopsLevelPoints": 10, "commissionRoundTurnPerLot": 7.0}
        # All these values are synthetic contract data, not Exness specifications.
        self.terminal = PaperTerminal("paper", "SYNTHETIC", "SYNTHETIC_GOLD", self.spec, self.clock)
        self.adapter = DemoOrderAdapter(self.terminal, str(path / f"{account_id}-intents.sqlite"),
            login="paper", server="SYNTHETIC", symbol="SYNTHETIC_GOLD", clock=self.clock, commission_round_turn_per_lot=7.0)

    def close(self): self.adapter.close(); self.db.close()

    def event(self, kind, value):
        self.db.execute("INSERT INTO events(at_ms,kind,payload) VALUES(?,?,?)", (self.clock(), kind, json.dumps(value, allow_nan=False)))

    def _assert_reconciled(self):
        # Two ledgers are intentionally checked at the boundary. A crash after
        # adapter commit but before position commit must halt, not lose exposure.
        ack = {row[0] for row in self.adapter.db.execute("SELECT id FROM intents WHERE status='ACKNOWLEDGED'")}
        recorded = {row[0] for row in self.db.execute("SELECT id FROM positions")}
        if ack - recorded:
            raise ValueError("Paper ledger mismatch: simulated fill needs reconciliation.")

    def start(self):
        self.db.execute("BEGIN IMMEDIATE")
        try:
            self._assert_reconciled()
            if self.adapter.db.execute("SELECT 1 FROM intents WHERE status IN ('UNKNOWN','PARTIAL','PENDING','SUBMITTING')").fetchone():
                raise ValueError("Unresolved paper intent blocks activation.")
            self.db.execute("UPDATE settings SET armed=1,stopped=0 WHERE id=1")
            self.event("MANUAL_PAPER_START", {"mode": "paper-only"})
            self.db.commit()
        except Exception: self.db.rollback(); raise

    def stop(self):
        self.db.execute("BEGIN IMMEDIATE")
        self.db.execute("UPDATE settings SET armed=0,stopped=1 WHERE id=1")
        self.event("PAPER_STOP", {"newEntries": False, "existingPositions": "protective SL/TP still monitored by explicit mark() calls; no automatic flatten"})
        self.db.commit()

    def _mark(self, bid, ask):
        if not finite(bid, ask) or bid <= 0 or ask < bid: raise ValueError("Invalid quote.")
        total = 0.0
        for row in self.db.execute("SELECT id,side,entry,sl,tp,volume FROM positions WHERE status='OPEN'").fetchall():
            identity, side, entry, sl, tp, volume = row
            price = bid if side == "BUY" else ask
            reason = "SL" if (price <= sl if side == "BUY" else price >= sl) else "TP" if (price >= tp if side == "BUY" else price <= tp) else None
            pnl = (price-entry) * (1 if side == "BUY" else -1) / self.spec["tickSize"] * self.spec["tickValueLoss"] * volume - self.spec["commissionRoundTurnPerLot"] * volume
            if reason:
                # Fill at observed quote, not the ideal stop price; gaps can exceed planned risk.
                self.db.execute("UPDATE positions SET status='CLOSED',closed_ms=?,exit=?,pnl=?,reason=? WHERE id=?", (self.clock(), price, pnl, reason, identity))
                self.db.execute("UPDATE settings SET balance=balance+?,streak=CASE WHEN ?<0 THEN streak+1 ELSE 0 END WHERE id=1", (pnl, pnl))
                self.event("PAPER_CLOSE", {"id": identity, "reason": reason, "exit": price, "netPnl": pnl, "synthetic": True})
            else: total += pnl
        balance, peak = self.db.execute("SELECT balance,peak FROM settings WHERE id=1").fetchone()
        equity = balance + total
        self.db.execute("UPDATE settings SET peak=? WHERE id=1", (max(peak, equity),))
        return balance, equity

    def mark(self, bid, ask):
        self.db.execute("BEGIN IMMEDIATE")
        try:
            value = self._mark(bid, ask); self.db.commit(); return value
        except Exception: self.db.rollback(); raise

    def evaluate(self, candles, tick, *, session_allowed=False, news_safe=False):
        started = time.perf_counter()
        now = self.clock()
        self.db.execute("BEGIN IMMEDIATE")
        try:
            self._assert_reconciled()
            # The caller cannot supply an arbitrary BUY/SELL or an accepted plan.
            if not isinstance(candles, list) or not 60 <= len(candles) <= 2000:
                raise ValueError("60..2000 closed M1 candles required.")
            self.terminal.tick = NS(bid=tick["bid"], ask=tick["ask"], time_msc=tick["timeMs"])
            if not finite(tick["timeMs"], tick["bid"], tick["ask"]) or not 0 <= now-tick["timeMs"] <= 2000:
                raise ValueError("Stale or invalid paper quote.")
            analysis = analyze_m1(candles, now)
            m5 = closed_m5(candles, now)
            if len(m5) < 21 or now-(m5[-1]["time"]*1000+300000) > 360000:
                analysis = {"signal": "WAIT", "reason": "Insufficient fresh closed M5 context."}
            elif analysis["signal"] in ("BUY", "SELL"):
                closes = [b["close"] for b in m5]
                aligned = ema(closes, 9) > ema(closes, 21) if analysis["signal"] == "BUY" else ema(closes, 9) < ema(closes, 21)
                if not aligned: analysis = {"signal": "WAIT", "reason": "M5 trend disagrees with M1 candidate."}
            balance, equity = self._mark(tick["bid"], tick["ask"])
            self.terminal.account.equity = equity
            armed, stopped, peak, day_key, day_start, week_key, week_start, streak, last_order = self.db.execute("SELECT armed,stopped,peak,day_key,day_start,week_key,week_start,streak,last_order_ms FROM settings WHERE id=1").fetchone()
            from datetime import datetime, timezone
            date = datetime.fromtimestamp(now/1000, timezone.utc)
            today, week = date.strftime("%Y-%m-%d"), date.strftime("%G-W%V")
            if day_key != today: day_start = equity
            if week_key != week: week_start = equity
            self.db.execute("UPDATE settings SET day_key=?,day_start=?,week_key=?,week_start=? WHERE id=1", (today,day_start,week,week_start))
            loss = lambda anchor: max(0, (anchor-equity)/anchor*100) if anchor and anchor > 0 else 100
            controls = {"armed": bool(armed), "stop": bool(stopped), "sessionAllowed": session_allowed is True, "newsSafe": news_safe is True,
                        "dailyLossPercent": loss(day_start), "weeklyLossPercent": loss(week_start), "drawdownPercent": loss(peak),
                        "lossStreak": streak, "openPositions": self.db.execute("SELECT count(*) FROM positions WHERE status='OPEN'").fetchone()[0], "lastOrderMs": last_order}
            plan = plan_demo_order(policy=ScalpingPolicy(), analysis=analysis, spec=self.spec, tick=tick,
                account={"demo": True, "connected": True, "equity": equity}, controls=controls, now_ms=now)
            outcome = {"mode": "paper-only", "strategy": "m1-breakout-v1+m5-trend", "analysis": analysis, "plan": plan,
                       "aiProvider": None, "aiModel": None, "brokerExecutionLatencyMs": None, "realOrdersSubmitted": 0}
            if plan["accepted"]:
                try:
                    result = self.adapter.submit(plan, allow_order_send=True, permit={"armed": True,"stop":False,"sessionAllowed":True,"newsSafe":True,"expiresAtMs":now+1000})
                    outcome["paperExecution"] = result
                    if result["status"] == "ACKNOWLEDGED":
                        self.db.execute("INSERT INTO positions(id,side,entry,sl,tp,volume,opened_ms,status) VALUES(?,?,?,?,?,?,?,'OPEN')", (result["intentId"],plan["side"],plan["entry"],plan["sl"],plan["tp"],plan["volume"],now))
                        self.db.execute("UPDATE settings SET last_order_ms=? WHERE id=1", (now,))
                    else:
                        self.db.execute("UPDATE settings SET armed=0,stopped=1 WHERE id=1")
                except ValueError as error:
                    outcome["paperExecution"] = {"status": "BLOCKED", "reason": str(error), "submitted": False}
            outcome["analysisAndPaperValidationMs"] = round((time.perf_counter()-started)*1000, 3)
            self.event("PAPER_EVALUATION", outcome)
            self.db.commit()
            return outcome
        except Exception: self.db.rollback(); raise

    def report(self):
        def rows(query):
            c = self.db.execute(query); names=[d[0] for d in c.description]; return [dict(zip(names,row)) for row in c.fetchall()]
        return {"mode":"paper-only","accountProfile":self.account_id,"realOrdersSubmitted":0,
                "account":rows("SELECT armed,stopped,balance,peak,streak FROM settings"),
                "positions":rows("SELECT * FROM positions"),"journal":rows("SELECT * FROM events ORDER BY id"),
                "warning":"All accounts, contract data, fills, balance and P&L here are synthetic. Local CPU time is not broker latency. No AI provider was called."}
