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
import urllib.error
import urllib.request
from urllib.parse import urlparse
from demo_scalper import ScalpingPolicy, analyze_m1, plan_demo_order
from demo_order_adapter import DemoOrderAdapter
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
    commission = config["COMMISSION_PER_LOT"]
    if commission is not None and (type(commission) not in (float, int) or not math.isfinite(commission) or commission < 0):
        raise ValueError("Commission is null (unknown) or actual nonnegative round-turn cost per lot in account currency.")
    return config


def command_valid(command, config, now, boot_id=None):
    return (isinstance(command, dict) and set(command) in ({"id", "kind", "expiresAtMs", "accountNumber", "server", "symbol", "sessionAndNewsReviewed"}, {"id", "kind", "expiresAtMs", "accountNumber", "server", "symbol", "sessionAndNewsReviewed", "requestedLots", "workerBootId"})
        and ("workerBootId" not in command or command["workerBootId"] == boot_id and type(command.get("requestedLots")) in (int,float) and math.isfinite(command["requestedLots"]) and .01 <= command["requestedLots"] <= 1)
        and isinstance(command["id"], str) and re.fullmatch(r"[0-9a-fA-F-]{36}", command["id"]) is not None
        and command["kind"] in {"PROBE", "EVALUATE", "DEMO_ENTRY", "DEMO_TEST_ORDER"}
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
          CREATE TABLE IF NOT EXISTS risk(id INTEGER PRIMARY KEY CHECK(id=1),peak REAL NOT NULL,day TEXT NOT NULL,day_equity REAL NOT NULL,week TEXT NOT NULL,week_equity REAL NOT NULL);
        """)
        binding = json.dumps([str(config["LOGIN"]), config["SERVER"], config["SYMBOL"]])
        self.db.execute("INSERT OR IGNORE INTO identity VALUES(1,?)", (binding,)); self.db.commit()
        if self.db.execute("SELECT binding FROM identity WHERE id=1").fetchone()[0] != binding: raise ValueError("State directory belongs to a different terminal binding.")
        # A crash after claiming a command is never an instruction to try it again.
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
                  "mt5Connected": False, "localOrdersEnabled": self.allow, "bootId":self.boot_id,"capabilities":["bounded-scan-v1"], "observedStopped": self.observed_stopped, "communicationError": self.communication_error, "error": "NONE", "snapshot": None, "market": None, "result": self.pending_result()}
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
            unresolved = self.db.execute("SELECT 1 FROM commands WHERE status IN ('PROCESSING','UNKNOWN')").fetchone()
            self.db.execute("INSERT INTO commands(id,status) VALUES(?,'PROCESSING')", (identity,)); self.db.commit()
        except Exception: self.db.rollback(); raise
        result = {"commandId":identity,"status":"BLOCKED","reason":"FAILED","order":"","deal":""}
        try:
            if stopped: result["reason"]="STOPPED"
            elif unresolved: result["reason"]="DUPLICATE_OR_UNCERTAIN"
            else:
                report=self.collect()
                if not report["mt5Connected"]: result["reason"]="FAILED"
                elif command["kind"]=="PROBE": result.update(status="PROBE_OK",reason="READ_ONLY_OK")
                elif command["kind"]=="DEMO_TEST_ORDER": result.update(self._demo_test_order(command, report))
                else: result.update(self._evaluate(command, report))
        except Exception:
            # After execution exception, assume unknown and prohibit new entries.
            result.update(status="UNKNOWN",reason="UNCERTAIN")
        self.db.execute("UPDATE commands SET status=?,result=? WHERE id=?", (result["status"],json.dumps(result,allow_nan=False),identity)); self.db.commit()
        return result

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
        response=self.adapter.submit(plan,allow_order_send=True,permit={"armed":True,"stop":False,"sessionAllowed":True,"newsSafe":True,"expiresAtMs":min(command["expiresAtMs"],self.clock()+1000)},max_spread_points=100)
        output["submissionMs"]=round((time.perf_counter()-submitted)*1000,3)
        status="ACKNOWLEDGED" if response["status"]=="ACKNOWLEDGED" else "UNKNOWN"
        if status=="ACKNOWLEDGED":
            current=m.positions_get(symbol=symbol)
            protected=current is not None and any(p.magic==self.adapter.magic and p.symbol==symbol and p.sl>0 and p.tp>0 for p in current)
            if not protected:status="UNKNOWN"
        return {**output,"status":status,"reason":"BROKER_ACK" if status=="ACKNOWLEDGED" else "UNCERTAIN","order":response.get("brokerOrder",""),"deal":response.get("brokerDeal","")}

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
            if analysis.get("reason") and "No aligned closed-bar breakout" not in analysis["reason"]:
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
        positions,orders=m.positions_get(),m.orders_get()
        if positions is None or orders is None:return {"status":"BLOCKED","reason":"RISK_REJECTED"}
        daily,weekly,drawdown=self._risk(account.equity)
        # Baseline starts with local installation; no invented past loss history.
        last=self.adapter.db.execute("SELECT max(started_ms) FROM intents").fetchone()[0]
        controls={"armed":True,"stop":False,"sessionAllowed":command["sessionAndNewsReviewed"],"newsSafe":command["sessionAndNewsReviewed"],
            "dailyLossPercent":daily,"weeklyLossPercent":weekly,"drawdownPercent":drawdown,"lossStreak":0,"openPositions":len(positions)+len(orders),"lastOrderMs":last}
        contract={"point":spec.point,"tickSize":spec.trade_tick_size,"tickValueLoss":spec.trade_tick_value_loss,"volumeMin":spec.volume_min,
            "volumeMax":spec.volume_max,"volumeStep":spec.volume_step,"stopsLevelPoints":spec.trade_stops_level,"commissionRoundTurnPerLot":commission}
        plan=plan_demo_order(policy=ScalpingPolicy(),analysis=analysis,spec=contract,tick={"bid":market["bid"],"ask":market["ask"],"timeMs":market["timeMs"]},
            account={"demo":True,"connected":True,"equity":account.equity},controls=controls,now_ms=now)
        if not plan["accepted"]:return {"status":"BLOCKED","reason":"RISK_REJECTED","planReason":plan.get("reason","")}
        if "requestedLots" in command:
            capped=math.floor((min(plan["volume"],command["requestedLots"])+1e-12)/spec.volume_step)*spec.volume_step
            if capped < spec.volume_min:return {"status":"BLOCKED","reason":"RISK_REJECTED","detail":"RISK_OR_BROKER_RULE"}
            plan["volume"]=round(capped,8)
        output={"side":plan["side"],"volume":plan["volume"],"sl":plan["sl"],"tp":plan["tp"],"analysisMs":round((time.perf_counter()-began)*1000,3)}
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
        response=self.adapter.submit(plan,allow_order_send=send,permit={"armed":True,"stop":False,"sessionAllowed":True,"newsSafe":True,"expiresAtMs":min(command["expiresAtMs"],self.clock()+1000)})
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
                data=json.dumps(report,allow_nan=False).encode()
                request=urllib.request.Request(endpoint,data=data,method="POST",headers={"content-type":"application/json","X-CB-Worker-Token":token})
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
                delay = 0.35 if handled else (1.2 if allow_demo_orders else 2.5)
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
