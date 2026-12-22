"""Personal DEMO outbound worker. No inbound listener/password storage/AI calls.

Uses terminal already logged in. Dedicated cbvps_ credential is NOT chart token.
See OUTBOUND-WINDOWS-SETUP.md before installing. Default PROBE/EVALUATE only;
DEMO_ENTRY also needs explicit local manual opt-in and a fresh owner command.
"""
import argparse
import json
import math
import os
from pathlib import Path
import random
import re
import sqlite3
import time
import uuid
from decimal import Decimal
import urllib.error
import urllib.request
from urllib.parse import urlparse
from demo_scalper import ScalpingPolicy, analyze_m1, compute_trailing_stop, plan_demo_order
from demo_order_adapter import DemoOrderAdapter, NotSubmitted
from worker import snapshot, NoRedirects

STATUSES = {"NONE", "TERMINAL_UNAVAILABLE", "ACCOUNT_MISMATCH", "REAL_ACCOUNT_BLOCKED", "MARKET_DATA_UNAVAILABLE", "LOCAL_CONFIGURATION", "RECONCILIATION_REQUIRED"}


def validate_config(config):
    required = {"APP_URL", "LOGIN", "SERVER", "SYMBOL", "TERMINAL_PATH", "STATE_DIRECTORY", "COMMISSION_PER_LOT"}
    if not isinstance(config, dict) or not required <= config.keys(): raise ValueError("Missing local configuration.")
    url = urlparse(config["APP_URL"])
    if url.scheme != "https" or not url.hostname or url.username or url.password or url.path not in ("", "/") or url.query or url.fragment:
        raise ValueError("Use a fixed final HTTPS website origin.")
    if not re.fullmatch(r"[0-9]{1,20}", str(config["LOGIN"])) or not 2 <= len(config["SERVER"]) <= 128 or not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._#!+\-]{0,31}", config["SYMBOL"]):
        raise ValueError("Invalid exact demo account/server/symbol binding.")
    if type(config.get("SPREAD_FILTER_ENABLED",True)) is not bool:
        raise ValueError("SPREAD_FILTER_ENABLED must be a JSON Boolean, not text.")
    demo_policy(config)
    commission = config["COMMISSION_PER_LOT"]
    if commission is not None and (type(commission) not in (float, int) or not math.isfinite(commission) or commission < 0):
        raise ValueError("Commission is null (unknown) or actual nonnegative round-turn cost per lot in account currency.")
    return config


def demo_policy(config):
    """Local-only explicit risk consent. No secret data in returned policy."""
    risk=config.get('DEMO_RISK_PERCENT',.25);fixed=config.get('DEMO_FIXED_LOTS')
    if type(risk) not in (int,float) or not math.isfinite(risk) or not .05<=risk<=2:raise ValueError('Demo risk must be 0.05 to 2 percent.')
    if risk>.5 and config.get('DEMO_HIGH_RISK_ACCEPTED') is not True:raise ValueError('Explicit local high-risk demo acceptance required above 0.5 percent.')
    if fixed is not None and (type(fixed) not in (int,float) or not math.isfinite(fixed) or not .01<=fixed<=1):raise ValueError('Explicit demo fixed lots must be 0.01 to 1, or null for automatic.')
    if type(config.get('DEMO_REPEAT_ENABLED',False)) is not bool:raise ValueError('Repeat mode must be Boolean.')
    max_pos=config.get('MAX_OPEN_POSITIONS',1)
    if type(max_pos) is not int or not 1<=max_pos<=6:raise ValueError('MAX_OPEN_POSITIONS must be an integer from 1 to 6.')
    allow_real=config.get('ALLOW_REAL_ACCOUNTS',False)
    if type(allow_real) is not bool:raise ValueError('ALLOW_REAL_ACCOUNTS must be Boolean.')
    return ScalpingPolicy(risk_percent=risk,fixed_lots=fixed,spread_filter_enabled=config.get('SPREAD_FILTER_ENABLED',True),max_open_positions=max_pos,allow_real_account=allow_real)


def command_valid(command, config, now, boot_id=None):
    return (isinstance(command, dict) and set(command) in ({"id", "kind", "expiresAtMs", "accountNumber", "server", "symbol", "sessionAndNewsReviewed"}, {"id", "kind", "expiresAtMs", "accountNumber", "server", "symbol", "sessionAndNewsReviewed", "requestedLots", "workerBootId"}, {"id", "kind", "expiresAtMs", "accountNumber", "server", "symbol", "sessionAndNewsReviewed", "targetCommandId"}, {"id", "kind", "expiresAtMs", "accountNumber", "server", "symbol", "sessionAndNewsReviewed", "targetCommandId", "watchOpen"})
        and ("watchOpen" not in command or command["kind"]=="RECONCILE" and type(command["watchOpen"]) is bool)
        and ((command.get("kind")=="RECONCILE") == ("targetCommandId" in command))
        and ("targetCommandId" not in command or isinstance(command["targetCommandId"],str) and re.fullmatch(r"[0-9a-fA-F-]{36}",command["targetCommandId"]) is not None)
        and ("workerBootId" not in command or command["workerBootId"] == boot_id and type(command.get("requestedLots")) in (int,float) and math.isfinite(command["requestedLots"]) and .01 <= command["requestedLots"] <= 1)
        and isinstance(command["id"], str) and re.fullmatch(r"[0-9a-fA-F-]{36}", command["id"]) is not None
        and command["kind"] in {"PROBE", "EVALUATE", "DEMO_ENTRY", "DEMO_TEST_ORDER", "RECONCILE"}
        and type(command["expiresAtMs"]) in (int, float) and math.isfinite(command["expiresAtMs"])
        and now < command["expiresAtMs"] <= now + 31000
        and command["accountNumber"] == str(config["LOGIN"]) and command["server"] == config["SERVER"] and command["symbol"] == config["SYMBOL"]
        and type(command["sessionAndNewsReviewed"]) is bool)


class OutboundWorker:
    def __init__(self, mt5, config, *, allow_demo_orders=False, clock=None):
        self.config = validate_config(config)
        self.mt5 = mt5
        self.clock = clock or (lambda: int(time.time() * 1000))
        self.allow = allow_demo_orders is True
        self.boot_id = str(uuid.uuid4())
        directory = Path(config["STATE_DIRECTORY"]); directory.mkdir(parents=True, exist_ok=True)
        self.db = sqlite3.connect(directory / "outbound.sqlite", timeout=5)
        self.db.executescript("""
          PRAGMA journal_mode=WAL;
          CREATE TABLE IF NOT EXISTS identity(id INTEGER PRIMARY KEY CHECK(id=1),binding TEXT NOT NULL);
          CREATE TABLE IF NOT EXISTS commands(id TEXT PRIMARY KEY,status TEXT NOT NULL,result TEXT,acknowledged INTEGER NOT NULL DEFAULT 0);
          CREATE TABLE IF NOT EXISTS reconciled(command_id TEXT PRIMARY KEY,receipt TEXT NOT NULL);
          CREATE TABLE IF NOT EXISTS risk(id INTEGER PRIMARY KEY CHECK(id=1),peak REAL NOT NULL,day TEXT NOT NULL,day_equity REAL NOT NULL,week TEXT NOT NULL,week_equity REAL NOT NULL);
          CREATE TABLE IF NOT EXISTS mistake_guard(pattern TEXT PRIMARY KEY,blocked_until_ms INTEGER NOT NULL,losses INTEGER NOT NULL DEFAULT 1);
        """)
        binding = json.dumps([str(config["LOGIN"]), config["SERVER"], config["SYMBOL"]])
        self.db.execute("INSERT OR IGNORE INTO identity VALUES(1,?)", (binding,)); self.db.commit()
        if self.db.execute("SELECT binding FROM identity WHERE id=1").fetchone()[0] != binding: raise ValueError("State directory belongs to a different terminal binding.")
        # Additive migration: old rows have unknown kind and MUST remain
        # uncertain after crash. Only positively recorded read-only work is safe
        # to fail as BLOCKED, without replay or removal of original order locks.
        columns={row[1] for row in self.db.execute("PRAGMA table_info(commands)")}
        if 'kind' not in columns:
            self.db.execute("ALTER TABLE commands ADD COLUMN kind TEXT")
        interrupted=self.db.execute("SELECT id FROM commands WHERE status='PROCESSING' AND kind='RECONCILE'").fetchall()
        for (identity,) in interrupted:
            failed={"commandId":identity,"status":"BLOCKED","reason":"RECONCILIATION_REQUIRED","order":"","deal":"","analysisReason":"Read-only history check interrupted by restart. No order attempted by this check; original trade remains locked."}
            self.db.execute("UPDATE commands SET status='BLOCKED',result=? WHERE id=? AND status='PROCESSING'",(json.dumps(failed),identity))
        # All potential order submissions/legacy untyped work stay uncertain.
        self.db.execute("UPDATE commands SET status='UNKNOWN',result=NULL WHERE status='PROCESSING'")
        self.db.commit()
        self.adapter = DemoOrderAdapter(mt5, str(directory / "demo-intents.sqlite"), login=str(config["LOGIN"]), server=config["SERVER"], symbol=config["SYMBOL"],
            clock=self.clock, commission_round_turn_per_lot=config["COMMISSION_PER_LOT"])
        self.last_error = "NONE"
        self.communication_error = "NONE"
        self.observed_stopped = True

    def close(self): self.adapter.close(); self.db.close()

    def collect(self):
        report = {"version": 1, "accountNumber": str(self.config["LOGIN"]), "server": self.config["SERVER"], "symbol": self.config["SYMBOL"], "broker": "Exness",
                  "mt5Connected": False, "localOrdersEnabled": self.allow, "spreadFilterEnabled":self.config.get("SPREAD_FILTER_ENABLED",True), "bootId":self.boot_id,"capabilities":["bounded-scan-v1","closed-trade-v1","demo-repeat-v1"],"repeatEnabled":self.config.get('DEMO_REPEAT_ENABLED',False),"demoRiskPercent":demo_policy(self.config).risk_percent,"fixedLots":demo_policy(self.config).fixed_lots, "observedStopped": self.observed_stopped, "communicationError": self.communication_error, "error": "NONE", "snapshot": None, "market": None, "result": self.pending_result()}
        m = self.mt5
        try:
            account, terminal = m.account_info(), m.terminal_info()
            if account is None or terminal is None or not terminal.connected: report["error"] = "TERMINAL_UNAVAILABLE"; return report
            if str(account.login) != str(self.config["LOGIN"]) or account.server != self.config["SERVER"]: report["error"] = "ACCOUNT_MISMATCH"; return report
            if account.trade_mode != m.ACCOUNT_TRADE_MODE_DEMO: report["error"] = "REAL_ACCOUNT_BLOCKED"; return report
            if "exness" not in str(getattr(account,"company","")).lower(): report["error"]="ACCOUNT_MISMATCH"; return report
            data = snapshot(m, str(self.config["LOGIN"]), self.config["SERVER"])
            self._risk(account.equity)
            symbol = self.config["SYMBOL"]
            spec, tick = m.symbol_info(symbol), m.symbol_info_tick(symbol)
            rates = m.copy_rates_from_pos(symbol, m.TIMEFRAME_M1, 1, 120)
            if spec is None or tick is None or rates is None: report["error"] = "MARKET_DATA_UNAVAILABLE"; return report
            bars = [{"time": int(row["time"]), **{key: float(row[key]) for key in ("open", "high", "low", "close")}} for row in rates]
            report.update(mt5Connected=True, snapshot=data, market={"timeMs":tick.time_msc,"bid":tick.bid,"ask":tick.ask,
                "point":spec.point,"tickSize":spec.trade_tick_size,"volumeMin":spec.volume_min,"volumeMax":spec.volume_max,"volumeStep":spec.volume_step,
                "m1":bars,"tradeAllowed":bool(account.trade_allowed and account.trade_expert and terminal.trade_allowed)})
            # Never upload arbitrary Python/MT5 exceptions or credential values.
            json.dumps(report, allow_nan=False)
            return report
        except Exception:
            report.update(mt5Connected=False, snapshot=None, market=None, error="MARKET_DATA_UNAVAILABLE")
            return report

    def journal_state(self):
        # Check the whole journal, not just the website's last 20 rows.
        if self.db.execute("""SELECT 1 FROM commands WHERE status IN ('UNKNOWN','PROCESSING')
                OR result IS NULL OR NOT json_valid(result) OR json_extract(result,'$.status') IS NOT status
                OR json_extract(result,'$.commandId') IS NOT id LIMIT 1""").fetchone():
            return 'locked'
        if self.adapter.db.execute("SELECT 1 FROM intents WHERE status NOT IN ('CLOSED','ACKNOWLEDGED','NOT_SUBMITTED_CHANGED','NOT_SUBMITTED_EXPIRED') LIMIT 1").fetchone():
            return 'locked'
        reviews = self.db.execute("SELECT id FROM commands WHERE status='REVIEWED_NO_ORDER'").fetchall()
        if not reviews:
            return 'clear'
        if len(reviews)!=1 or not self.db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='command_reviews'").fetchone():
            return 'locked'
        target = reviews[0][0]
        if not self.db.execute("SELECT 1 FROM command_reviews WHERE command_id=? AND conclusion='REVIEWED_NO_ORDER'",(target,)).fetchone():
            return 'locked'
        return 'reviewed:' + target

    def pending_result(self):
        row = self.db.execute("SELECT id,status,result FROM commands WHERE acknowledged=0 ORDER BY rowid LIMIT 1").fetchone()
        if not row: return None
        if row[2]: return json.loads(row[2])
        return {"commandId":row[0],"status":"UNKNOWN","reason":"UNCERTAIN","order":"","deal":""}

    def acknowledge(self, identity):
        if isinstance(identity, str):
            self.db.execute("UPDATE commands SET acknowledged=1 WHERE id=? AND status!='PROCESSING'", (identity,)); self.db.commit()

    def _risk(self, equity):
        from datetime import datetime, timezone
        current = datetime.fromtimestamp(self.clock()/1000, timezone.utc)
        day, week = current.strftime("%Y-%m-%d"), current.strftime("%G-W%V")
        row = self.db.execute("SELECT peak,day,day_equity,week,week_equity FROM risk WHERE id=1").fetchone()
        peak, de, we = (max(row[0],equity),row[2] if row[1]==day else equity,row[4] if row[3]==week else equity) if row else (equity,equity,equity)
        self.db.execute("INSERT OR REPLACE INTO risk VALUES(1,?,?,?,?,?)", (peak,day,de,week,we)); self.db.commit()
        loss = lambda anchor:max(0,(anchor-equity)/anchor*100) if anchor>0 else 100
        return loss(de),loss(we),loss(peak)

    def handle(self, command, *, stopped):
        now = self.clock()
        if not command_valid(command, self.config, now, self.boot_id): return None
        identity = command["id"]
        try:
            self.db.execute("BEGIN IMMEDIATE")
            if self.db.execute("SELECT 1 FROM commands WHERE id=?", (identity,)).fetchone():
                self.db.rollback(); return None
            unresolved = self.journal_state() == 'locked'
            self.db.execute("INSERT INTO commands(id,status,kind) VALUES(?,'PROCESSING',?)", (identity,command["kind"])); self.db.commit()
        except Exception: self.db.rollback(); raise
        result = {"commandId":identity,"status":"BLOCKED","reason":"FAILED","order":"","deal":""}
        try:
            if stopped and command["kind"]!="RECONCILE": result["reason"]="STOPPED"
            elif unresolved: result["reason"]="DUPLICATE_OR_UNCERTAIN"
            else:
                report=self.collect()
                if not report["mt5Connected"]: result["reason"]="FAILED"
                elif command["kind"]=="RECONCILE": result.update(self._watch_reconcile(command) if command.get('watchOpen') else self._reconcile(command))
                elif command["kind"]=="PROBE": result.update(status="PROBE_OK",reason="READ_ONLY_OK")
                elif command["kind"]=="DEMO_TEST_ORDER": result.update(self._demo_test_order(command, report))
                else: result.update(self._evaluate(command, report))
        except NotSubmitted as rejection:
            result.update(status="BLOCKED", reason="RISK_REJECTED", planReason="Not submitted: " + str(rejection)[:190])
        except Exception:
            if command["kind"]=="RECONCILE":
                # No broker write is attempted by this command. Preserve original
                # ACK lock; do not label a history-read failure a new uncertain fill.
                result.update(status="BLOCKED",reason="RECONCILIATION_REQUIRED",analysisReason="Broker history check was not completed. Original trade remains locked.")
            else:
                result.update(status="UNKNOWN",reason="UNCERTAIN")
        self.db.execute("UPDATE commands SET status=?,result=? WHERE id=?", (result["status"],json.dumps(result,allow_nan=False),identity)); self.db.commit()
        return result

    def _watch_reconcile(self,command):
        """Read only. A matching tracked position means WAIT, never release/retry."""
        if self.config.get('DEMO_REPEAT_ENABLED',False) is not True:return {"status":"BLOCKED","reason":"LOCAL_DISARMED","analysisReason":"Local repeat mode not authorized."}
        original=self.db.execute("SELECT status,result FROM commands WHERE id=?",(command['targetCommandId'],)).fetchone()
        if not original or original[0]!='ACKNOWLEDGED' or not original[1]:return {"status":"BLOCKED","reason":"RECONCILIATION_REQUIRED","analysisReason":"Tracked opening acknowledgement missing."}
        a=self.mt5.account_info();t=self.mt5.terminal_info()
        if a is None or t is None or not t.connected or a.trade_mode!=self.mt5.ACCOUNT_TRADE_MODE_DEMO or str(a.login)!=str(self.config['LOGIN']) or a.server!=self.config['SERVER']:return {"status":"BLOCKED","reason":"RECONCILIATION_REQUIRED","analysisReason":"Matching demo identity required."}
        p=self.mt5.positions_get();o=self.mt5.orders_get()
        if p is None or o is None or len(o):return {"status":"BLOCKED","reason":"RECONCILIATION_REQUIRED","analysisReason":"Exposure could not be verified."}
        if len(p):
            # Wait only; never infers closed history or sends another order.
            value=json.loads(original[1]);ticket=value.get('order','')
            if len(p)==1 and p[0].symbol==self.config['SYMBOL'] and p[0].magic==self.adapter.magic and str(p[0].ticket)==ticket and p[0].sl>0 and p[0].tp>0:
                return {"status":"WAIT","reason":"POSITION_OPEN","analysisReason":"Tracked position remains open with SL/TP; no new entry."}
            return {"status":"BLOCKED","reason":"RECONCILIATION_REQUIRED","analysisReason":"Unmatched or unprotected exposure requires review."}
        return self._reconcile(command)

    def _reconcile(self, command):
        """No order API. Only release a KNOWN full ACK after complete matching
        broker history. Unknown/partial/reversal/exposed/missing states stay locked.
        Original commands/intents retained; result is retried until server ACK.
        """
        target=command["targetCommandId"]
        saved=self.db.execute("SELECT receipt FROM reconciled WHERE command_id=?",(target,)).fetchone()
        if saved:return json.loads(saved[0])
        def blocked(detail):return {"status":"BLOCKED","reason":"RECONCILIATION_REQUIRED","analysisReason":detail}
        row=self.db.execute("SELECT status,result FROM commands WHERE id=?",(target,)).fetchone()
        if not row or row[0]!="ACKNOWLEDGED" or not row[1]:return blocked("Known locally acknowledged command required; uncertain outcomes remain locked.")
        original=json.loads(row[1]);order=original.get("order","");deal=original.get("deal","")
        if not order.isdigit() or not deal.isdigit() or int(order)<=0 or int(deal)<=0:return blocked("Broker opening identifiers are unavailable.")
        m=self.mt5
        # collect() has just validated exact demo identity. Recheck here before reads.
        a=m.account_info();t=m.terminal_info()
        if a is None or t is None or not t.connected or a.trade_mode!=m.ACCOUNT_TRADE_MODE_DEMO or str(a.login)!=str(self.config["LOGIN"]) or a.server!=self.config["SERVER"]:
            return blocked("Matching connected demo account required.")
        positions=m.positions_get();orders=m.orders_get()
        if positions is None or orders is None or len(positions) or len(orders):return blocked("Open or unverified exposure prevents reconciliation.")
        if self.adapter.db.execute("SELECT 1 FROM intents WHERE status IN ('SUBMITTING','UNKNOWN','PARTIAL','PENDING')").fetchone():return blocked("Another uncertain local intent must be reviewed.")
        intent=self.adapter.db.execute("SELECT id,status,started_ms FROM intents WHERE broker_order=? AND broker_deal=?",(order,deal)).fetchall()
        if len(intent)!=1 or intent[0][1] not in ("ACKNOWLEDGED","CLOSED"):return blocked("Opening trade does not match one local intent.")
        # MetaQuotes supports both ticket/position and explicit date ranges.
        # Some terminal/connector combinations reject the filtered call even
        # while snapshot() already reads a date range successfully. Fall back
        # to the known intent's bounded UTC window, never guess IDs/closure.
        def history(*args,**kwargs):
            try:
                rows=m.history_deals_get(*args,**kwargs)
            except Exception:
                return None,"exception"
            if rows is not None:return rows,"none"
            try:
                code=m.last_error()[0]
                safe_codes={1,-1,-2,-3,-4,-5,-6,-7,-8,-10000,-10001,-10002,-10003,-10005}
                return None,str(code) if type(code) is int and code in safe_codes else "unavailable"
            except Exception:return None,"unavailable"
        ranged=None;range_code="not requested"
        def range_history():
            nonlocal ranged,range_code
            if range_code!="not requested":return ranged,range_code
            from datetime import datetime,timezone
            now=self.clock();began=intent[0][2]
            if not isinstance(began,(int,float)) or not math.isfinite(began) or began<0 or began>now or now-began>31*86400000:
                range_code="outside 31-day window";return None,range_code
            begin=datetime.fromtimestamp(max(0,began-300000)/1000,timezone.utc)
            end=datetime.fromtimestamp(now/1000,timezone.utc)
            ranged,range_code=history(begin,end)
            return ranged,range_code
        order_deals,order_code=history(ticket=int(order))
        if order_deals is None or not len(order_deals):
            recent,range_code=range_history()
            if recent is None:return blocked(f"MT5 history unavailable: order code {order_code}; UTC-range code {range_code}. No trade record changed.")
            order_deals=[d for d in recent if str(d.order)==order]
            if not order_deals:return blocked("Recorded opening order was not found in the bounded UTC history. Closure is not verified; original trade remains locked.")
        # One order can generate multiple fills. Locate the exact recorded deal,
        # then verify ALL position entries/exits below, never pick arbitrary row0.
        candidates=[d for d in order_deals if str(d.ticket)==deal and str(d.order)==order]
        if len(candidates)!=1:return blocked("The recorded opening deal is missing or duplicated in MT5 order history. Original trade remains locked.")
        opening=candidates[0];symbol=self.config["SYMBOL"]
        if str(opening.ticket)!=deal or str(opening.order)!=order or opening.symbol!=symbol or opening.magic!=self.adapter.magic or opening.entry!=m.DEAL_ENTRY_IN or opening.type not in (m.DEAL_TYPE_BUY,m.DEAL_TYPE_SELL) or opening.position_id<=0:
            return blocked("Opening deal identity or entry type does not match.")
        deals,position_code=history(position=int(opening.position_id))
        if deals is None or len(deals)<2:
            recent,range_code=range_history()
            if recent is None:return blocked(f"MT5 position history unavailable: position code {position_code}; UTC-range code {range_code}. Original trade remains locked.")
            deals=[d for d in recent if d.position_id==opening.position_id]
            if len(deals)<2:return blocked("Complete opening and closing deal history was not found in the bounded UTC range. Original trade remains locked.")
        seen=set();vin=Decimal('0');vout=Decimal('0');profit=0.;closed=0;has_original=False
        entry_times=[getattr(d,"time_msc",d.time*1000) for d in deals if d.entry==m.DEAL_ENTRY_IN and str(d.order)==order]
        opened_at=min(entry_times) if entry_times else getattr(opening,"time_msc",opening.time*1000)
        for d in deals:
            if d.ticket in seen or d.symbol!=symbol or d.position_id!=opening.position_id or d.entry not in (m.DEAL_ENTRY_IN,m.DEAL_ENTRY_OUT):return blocked("Duplicate, reversal or unsupported position history.")
            seen.add(d.ticket)
            if d.type not in (m.DEAL_TYPE_BUY,m.DEAL_TYPE_SELL) or d.volume<=0 or not math.isfinite(d.volume):return blocked("Invalid position history volume/type.")
            volume=Decimal(str(d.volume))
            at=getattr(d,"time_msc",d.time*1000)
            if at<opened_at or at>self.clock():return blocked("Invalid broker history timestamps.")
            if d.entry==m.DEAL_ENTRY_IN:
                if str(d.order)!=order or d.type!=opening.type or d.magic!=self.adapter.magic:return blocked("Unexpected entry/scale-in in position history.")
                vin+=volume;has_original|=str(d.ticket)==deal
            else:
                if d.type==opening.type:return blocked("Closing direction does not match opening.")
                vout+=volume;closed=max(closed,at)
            costs=(d.profit,d.commission,d.swap,getattr(d,"fee",0))
            if not all(isinstance(v,(int,float)) and math.isfinite(v) for v in costs):return blocked("Nonfinite broker cost record.")
            profit+=sum(costs)
        expected=Decimal(str(original.get("volume",0)))
        if not has_original or vin<=0 or vin!=vout or vin!=expected or not closed:return blocked("Position is not fully closed at the originally acknowledged volume.")
        # No broker writes; protect against account/exposure change during history read.
        latest=m.account_info();p=m.positions_get();o=m.orders_get()
        if latest is None or str(latest.login)!=str(self.config["LOGIN"]) or latest.server!=self.config["SERVER"] or latest.trade_mode!=m.ACCOUNT_TRADE_MODE_DEMO or p is None or o is None or len(p) or len(o):return blocked("Account/exposure changed during reconciliation.")
        receipt={"status":"RECONCILED","reason":"CLOSED_BROKER_HISTORY","targetCommandId":target,"order":order,"deal":deal,"positionId":str(opening.position_id),"closedAtMs":closed,"closedVolume":float(vin),"netProfit":round(profit,8)}
        # Local adapter first, then receipt. Crash in-between safely accepts CLOSED
        # only with same original ACK and rechecked broker history next attempt.
        self.adapter.db.execute("UPDATE intents SET status='CLOSED' WHERE id=? AND status='ACKNOWLEDGED'",(intent[0][0],));self.adapter.db.commit()
        self.db.execute("INSERT INTO reconciled VALUES(?,?)",(target,json.dumps(receipt,allow_nan=False)))
        if receipt["netProfit"] < 0:
            from datetime import datetime, timezone
            hour = datetime.fromtimestamp(closed / 1000.0, timezone.utc).hour
            side = "BUY" if opening.type == m.DEAL_TYPE_BUY else "SELL"
            pattern = f"{symbol}:{side}:H{hour}"
            self.db.execute(
                "INSERT INTO mistake_guard(pattern,blocked_until_ms,losses) VALUES(?,?,1) ON CONFLICT(pattern) DO UPDATE SET blocked_until_ms=excluded.blocked_until_ms,losses=mistake_guard.losses+1",
                (pattern, int(self.clock()) + 15 * 60 * 1000),
            )
        self.db.commit()
        return receipt

    def _demo_test_order(self, command, report):
        """Explicit minimum-lot DEMO connectivity test order (NOT a strategy signal)."""
        began=time.perf_counter();m=self.mt5;market=report["market"];account=m.account_info();symbol=self.config["SYMBOL"];spec=m.symbol_info(symbol)
        if not self.allow:return {"status":"BLOCKED","reason":"LOCAL_DISARMED","detail":"CONNECTIVITY_TEST"}
        if self.adapter.db.execute("SELECT 1 FROM intents WHERE status='ACKNOWLEDGED'").fetchone():
            return {"status":"BLOCKED","reason":"DUPLICATE_OR_UNCERTAIN","detail":"CONNECTIVITY_TEST"}
        positions,orders=m.positions_get(),m.orders_get()
        if positions is None or orders is None:return {"status":"BLOCKED","reason":"RISK_REJECTED","planReason":"Could not verify open positions."}
        if len(positions)+len(orders)>0:return {"status":"BLOCKED","reason":"RISK_REJECTED","detail":"EXISTING_EXPOSURE","planReason":"Close existing open positions/orders before running a connectivity test."}
        if self.clock()>=command["expiresAtMs"]:return {"status":"BLOCKED","reason":"EXPIRED"}
        bid,ask=float(market["bid"]),float(market["ask"])
        if bid<=0 or ask<bid or spec is None or spec.volume_min<=0 or spec.trade_tick_size<=0 or spec.point<=0:
            return {"status":"BLOCKED","reason":"RISK_REJECTED","planReason":"Invalid broker quote or contract specification."}
        spread=ask-bid;size=spec.trade_tick_size
        distance=max(spec.trade_stops_level*spec.point+spread+5*size,spread*2+50*spec.point)
        entry=ask
        sl=math.floor((entry-distance)/size)*size
        actual_distance=abs(entry-sl)
        tp=math.ceil((entry+actual_distance*1.5)/size)*size
        volume=round(float(spec.volume_min),8)
        budget=round(float(account.equity)*0.005,8)
        if min(sl,tp)<=0 or actual_distance<=0:return {"status":"BLOCKED","reason":"RISK_REJECTED","planReason":"Invalid protective SL/TP levels."}
        margin=m.order_calc_margin(m.ORDER_TYPE_BUY,symbol,volume,entry)
        if margin is None or not math.isfinite(margin) or margin<0 or margin>account.margin_free:
            return {"status":"BLOCKED","reason":"RISK_REJECTED","planReason":"Insufficient free margin for minimum demo lot."}
        plan={"accepted":True,"side":"BUY","entry":entry,"sl":sl,"tp":tp,"volume":volume,"budget":budget,"signalId":f"demo-connectivity-test:{int(self.clock()//1000)-60}:BUY","reason":"Explicit demo execution connectivity test (not a strategy signal)"}
        output={"side":"BUY","volume":volume,"sl":sl,"tp":tp,"detail":"CONNECTIVITY_TEST","analysisMs":round((time.perf_counter()-began)*1000,3)}
        submitted=time.perf_counter()
        response=self.adapter.submit(plan,allow_order_send=True,permit={"armed":True,"stop":False,"sessionAllowed":True,"newsSafe":True,"expiresAtMs":min(command["expiresAtMs"],self.clock()+1000)},max_spread_points=100,spread_filter_enabled=self.config.get("SPREAD_FILTER_ENABLED",True))
        output["submissionMs"]=round((time.perf_counter()-submitted)*1000,3)
        status="ACKNOWLEDGED" if response["status"]=="ACKNOWLEDGED" else "UNKNOWN"
        if status=="ACKNOWLEDGED":
            current=m.positions_get(symbol=symbol)
            protected=current is not None and any(p.magic==self.adapter.magic and p.symbol==symbol and p.sl>0 and p.tp>0 for p in current)
            if not protected:status="UNKNOWN"
        return {**output,"status":status,"reason":"BROKER_ACK" if status=="ACKNOWLEDGED" else "UNCERTAIN","order":response.get("brokerOrder",""),"deal":response.get("brokerDeal","")}

    def is_pattern_cooled_down(self, symbol, side, now_ms):
        from datetime import datetime, timezone
        hour = datetime.fromtimestamp(now_ms / 1000.0, timezone.utc).hour
        pattern = f"{symbol}:{side}:H{hour}"
        row = self.db.execute("SELECT blocked_until_ms FROM mistake_guard WHERE pattern=?", (pattern,)).fetchone()
        return bool(row and row[0] > now_ms)

    def manage_open_positions(self, market):
        """Break-even & real-time profit trail for tracked positions. Never widens risk."""
        if not self.config.get("PROFIT_TRAIL_ENABLED", True) or not market:
            return 0
        m = self.mt5
        symbol = self.config["SYMBOL"]
        positions = m.positions_get(symbol=symbol)
        spec = m.symbol_info(symbol)
        if not positions or spec is None:
            return 0
        bars = market.get("m1") or []
        if len(bars) < 15:
            return 0
        atr = sum(
            max(bars[i]["high"] - bars[i]["low"], abs(bars[i]["high"] - bars[i - 1]["close"]), abs(bars[i]["low"] - bars[i - 1]["close"]))
            for i in range(len(bars) - 14, len(bars))
        ) / 14
        stops_dist = getattr(spec, "trade_stops_level", 0) * spec.point
        modified = 0
        for pos in positions:
            if getattr(pos, "magic", 0) != self.adapter.magic or getattr(pos, "sl", 0) <= 0:
                continue
            side = "BUY" if pos.type == getattr(m, "POSITION_TYPE_BUY", 0) else "SELL"
            price = market["bid"] if side == "BUY" else market["ask"]
            new_sl = compute_trailing_stop(
                side=side,
                entry=pos.price_open,
                current_sl=pos.sl,
                current_price=price,
                atr=atr,
                tick_size=spec.trade_tick_size,
                stops_level_distance=stops_dist,
            )
            if new_sl is not None and hasattr(m, "TRADE_ACTION_SLTP"):
                req = {"action": m.TRADE_ACTION_SLTP, "position": pos.ticket, "symbol": symbol, "sl": new_sl, "tp": pos.tp}
                res = m.order_send(req)
                if res is not None and getattr(res, "retcode", -1) == getattr(m, "TRADE_RETCODE_DONE", 10009):
                    modified += 1
        return modified

    def _evaluate(self, command, report):
        began=time.perf_counter();m=self.mt5;now=self.clock();market=report["market"];account=m.account_info();symbol=self.config["SYMBOL"];spec=m.symbol_info(symbol)
        commission=self.config["COMMISSION_PER_LOT"]
        if commission is None:return {"status":"BLOCKED","reason":"RISK_REJECTED","detail":"MISSING_COST"}
        analysis=analyze_m1(market["m1"],now)
        if analysis["signal"]=="WAIT":
            bars=market["m1"]
            prior=bars[-11:-1] if len(bars)>=11 else []
            prior_high=max(b["high"] for b in prior) if prior else None
            prior_low=min(b["low"] for b in prior) if prior else None
            last_close=bars[-1]["close"] if bars else None
            breakout=bool(prior and last_close is not None and (last_close>prior_high or last_close<prior_low))
            detail="TREND_OR_RSI_FILTER" if breakout else "NO_BREAKOUT"
            if analysis.get("reason") and "No aligned closed-bar breakout" not in analysis["reason"] and "All-Bundle Strategy waiting" not in analysis["reason"]:
                detail="DATA_OR_FRESHNESS_CHECK"
            return {
                "status":"WAIT",
                "reason":"NO_SIGNAL",
                "detail":detail,
                "analysisReason":analysis.get("reason",""),
                "ema9":analysis.get("ema9"),
                "ema21":analysis.get("ema21"),
                "rsi14":analysis.get("rsi14"),
                "lastClose":last_close,
                "priorHigh":prior_high,
                "priorLow":prior_low,
                "analysisMs":round((time.perf_counter()-began)*1000,3),
            }
        if self.is_pattern_cooled_down(symbol, analysis["signal"], now):
            return {"status":"WAIT","reason":"NO_SIGNAL","detail":"TREND_OR_RSI_FILTER","analysisReason":"Mistake guard active: cooling down after recent loss in this setup/hour.","analysisMs":round((time.perf_counter()-began)*1000,3)}
        positions,orders=m.positions_get(),m.orders_get()
        if positions is None or orders is None:return {"status":"BLOCKED","reason":"RISK_REJECTED"}
        daily,weekly,drawdown=self._risk(account.equity)
        # Baseline starts with local installation; no invented past loss history.
        last=self.adapter.db.execute("SELECT max(started_ms) FROM intents").fetchone()[0]
        streak=0
        closed=[json.loads(r[0]) for r in self.db.execute("SELECT receipt FROM reconciled")]
        for record in sorted(closed,key=lambda r:r['closedAtMs'],reverse=True):
            if record['netProfit']<0:streak+=1
            else:break
        controls={"armed":True,"stop":False,"sessionAllowed":command["sessionAndNewsReviewed"],"newsSafe":command["sessionAndNewsReviewed"],
            "dailyLossPercent":daily,"weeklyLossPercent":weekly,"drawdownPercent":drawdown,"lossStreak":streak,"openPositions":len(positions)+len(orders),"lastOrderMs":last}
        contract={"point":spec.point,"tickSize":spec.trade_tick_size,"tickValueLoss":spec.trade_tick_value_loss,"volumeMin":spec.volume_min,
            "volumeMax":spec.volume_max,"volumeStep":spec.volume_step,"stopsLevelPoints":spec.trade_stops_level,"commissionRoundTurnPerLot":commission}
        plan=plan_demo_order(policy=demo_policy(self.config),analysis=analysis,spec=contract,tick={"bid":market["bid"],"ask":market["ask"],"timeMs":market["timeMs"]},
            account={"demo":True,"connected":True,"equity":account.equity},controls=controls,now_ms=now)
        if not plan["accepted"]:return {"status":"BLOCKED","reason":"RISK_REJECTED","planReason":plan.get("reason",""),**{k:plan[k] for k in ('riskBudget','minimumLotRisk','requestedLotRisk','riskPercent','sizingMode') if k in plan}}
        if "requestedLots" in command and demo_policy(self.config).fixed_lots is None:
            capped=math.floor((min(plan["volume"],command["requestedLots"])+1e-12)/spec.volume_step)*spec.volume_step
            if capped < spec.volume_min:return {"status":"BLOCKED","reason":"RISK_REJECTED","detail":"RISK_OR_BROKER_RULE"}
            original_volume=plan["volume"]
            plan["volume"]=round(capped,8)
            plan["modeledLoss"]=plan["modeledLoss"]*plan["volume"]/original_volume
            plan["requestedLotRisk"]=plan["modeledLoss"]
        output={**{k:plan[k] for k in ('riskBudget','minimumLotRisk','requestedLotRisk','riskPercent','sizingMode') if k in plan},"side":plan["side"],"volume":plan["volume"],"sl":plan["sl"],"tp":plan["tp"],"analysisMs":round((time.perf_counter()-began)*1000,3)}
        if command["kind"]=="DEMO_ENTRY" and not self.allow:return {**output,"status":"BLOCKED","reason":"LOCAL_DISARMED"}
        send=command["kind"]=="DEMO_ENTRY" and self.allow
        # First release allows ONE confirmed real demo entry per durable installation.
        # Further trading requires separate acceptance/reconciliation development.
        if send and self.adapter.db.execute("SELECT 1 FROM intents WHERE status='ACKNOWLEDGED'").fetchone():
            return {**output,"status":"BLOCKED","reason":"DUPLICATE_OR_UNCERTAIN"}
        # Expiry rechecked immediately before adapter. No stale queued permission.
        if self.clock()>=command["expiresAtMs"]:return {**output,"status":"BLOCKED","reason":"EXPIRED"}
        # Broker margin checks are independent of LLM/browser risk claims.
        kind=m.ORDER_TYPE_BUY if plan["side"]=="BUY" else m.ORDER_TYPE_SELL
        margin=m.order_calc_margin(kind,symbol,plan["volume"],plan["entry"])
        if margin is None or not math.isfinite(margin) or margin<0 or margin+plan["modeledLoss"]>account.margin_free:return {**output,"status":"BLOCKED","reason":"RISK_REJECTED"}
        submitted=time.perf_counter()
        response=self.adapter.submit(plan,allow_order_send=send,permit={"armed":True,"stop":False,"sessionAllowed":True,"newsSafe":True,"expiresAtMs":min(command["expiresAtMs"],self.clock()+1000)},spread_filter_enabled=self.config.get("SPREAD_FILTER_ENABLED",True),max_risk_percent=demo_policy(self.config).risk_percent)
        output["submissionMs"]=round((time.perf_counter()-submitted)*1000,3) # Entire local precheck+adapter, NOT isolated broker latency.
        if response["status"]=="DRY_RUN":return {**output,"status":"DRY_RUN","reason":"CHECKED_NO_ORDER"}
        status="ACKNOWLEDGED" if response["status"]=="ACKNOWLEDGED" else "UNKNOWN"
        if status=="ACKNOWLEDGED":
            # Broker success code alone is not protective-position confirmation.
            current=m.positions_get(symbol=symbol)
            protected=current is not None and any(p.magic==self.adapter.magic and p.symbol==symbol and p.sl>0 and p.tp>0 for p in current)
            if not protected:status="UNKNOWN"
        return {**output,"status":status,"reason":"BROKER_ACK" if status=="ACKNOWLEDGED" else "UNCERTAIN",
            "order":response.get("brokerOrder", ""),"deal":response.get("brokerDeal", "")}


def run(config_path, allow):
    config=validate_config(json.loads(Path(config_path).read_text(encoding="utf-8-sig")))
    token=os.environ.get("CB_VPS_WORKER_TOKEN","")
    if not re.fullmatch(r"cbvps_[a-f0-9]{64}",token):raise ValueError("Dedicated worker credential missing. Do not use the chart token.")
    import MetaTrader5 as mt5
    endpoint=config["APP_URL"].rstrip("/")+"/api/cb/vps/poll"
    worker=OutboundWorker(mt5,config,allow_demo_orders=allow)
    opener=urllib.request.build_opener(NoRedirects());delay=5
    try:
        while True:
            try:
                if mt5.terminal_info() is None or not mt5.terminal_info().connected:
                    # No password replay or account switching. Restore locally saved terminal session only.
                    mt5.initialize(config["TERMINAL_PATH"],portable=True,timeout=10000)
                report=worker.collect()
                if report.get("mt5Connected") and report.get("market"):
                    try: worker.manage_open_positions(report["market"])
                    except Exception: pass
                journal = worker.journal_state()
                if journal == 'locked':
                    report.update(error='RECONCILIATION_REQUIRED', localOrdersEnabled=False)
                data=json.dumps(report,allow_nan=False).encode()
                request=urllib.request.Request(endpoint,data=data,method="POST",headers={"content-type":"application/json","X-CB-Worker-Token":token,"X-CB-Journal":journal})
                with opener.open(request,timeout=15) as response:
                    raw=response.read(65537)
                    if len(raw)>65536:raise ValueError("Invalid reply")
                    reply=json.loads(raw)
                if reply.get("version")!=1 or type(reply.get("stopped")) is not bool:raise ValueError("Invalid reply")
                worker.observed_stopped = reply["stopped"]
                if report["result"] and reply.get("acknowledgedResultId")==report["result"]["commandId"]:worker.acknowledge(report["result"]["commandId"])
                handled = False
                if reply.get("command"):
                    worker.handle(reply["command"],stopped=reply["stopped"])
                    handled = True
                delay = 0.35 if handled else (1.2 if allow else 2.5)
                print("Worker report accepted; MT5="+("connected" if report["mt5Connected"] else report["error"]),flush=True)
            except urllib.error.HTTPError as error:
                worker.communication_error="HTTP_REJECTED"
                print("Worker request rejected HTTP "+str(error.code)+"; no new order dispatched.",flush=True)
                if error.code in (401,403,409):break
                delay=min(60,max(2,delay*2))
            except Exception:
                # Never echo raw exceptions, bodies, terminal paths, passwords or tokens.
                worker.communication_error="NETWORK_OR_TERMINAL"
                print("Communication/terminal issue; backing off without replaying orders.",flush=True);delay=min(60,max(2,delay*2))
            time.sleep(delay if delay < 2 else delay + random.random() * 0.25)
    finally:worker.close();mt5.shutdown()


def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument("--config",required=True);p.add_argument("--allow-demo-orders",action="store_true")
    a=p.parse_args()
    if os.name!="nt":raise SystemExit("Windows MT5 host required. Use unit-test fakes only on other platforms.")
    if a.allow_demo_orders and input("Type YES to authorize locally bounded demo commands (website Start still required): ")!="YES":raise SystemExit("Not activated.")
    cfg_check=validate_config(json.loads(Path(a.config).read_text(encoding="utf-8-sig")))
    if cfg_check.get("ALLOW_REAL_ACCOUNTS") is True and input("REAL MONEY MODE: Type YES REAL MONEY to confirm live account execution: ")!="YES REAL MONEY":raise SystemExit("Real account not activated.")
    # Prevent duplicate worker processes on this Windows account/profile.
    import msvcrt
    cfg=validate_config(json.loads(Path(a.config).read_text(encoding="utf-8-sig")))
    directory=Path(cfg["STATE_DIRECTORY"]);directory.mkdir(parents=True,exist_ok=True)
    with (directory/"worker.lock").open("a+b") as lock:
        lock.seek(0);lock.write(b"0");lock.flush();lock.seek(0)
        try:msvcrt.locking(lock.fileno(),msvcrt.LK_NBLCK,1)
        except OSError:raise SystemExit("Another worker already uses this state directory.")
        try:run(a.config,a.allow_demo_orders)
        finally:lock.seek(0);msvcrt.locking(lock.fileno(),msvcrt.LK_UNLCK,1)

if __name__=="__main__":main()
