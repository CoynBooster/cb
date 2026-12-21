"""Windows MT5 account monitor. No order execution is exposed.

One provisioned terminal directory and child process per Clerk member. Bind to
loopback behind an HTTPS reverse proxy; never expose this HTTP port publicly.
"""
import hmac
import json
import math
import multiprocessing as mp
import os
import queue
import threading
import time
import urllib.request
from datetime import datetime, timedelta, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


def snapshot(mt5, account_id, server):
    account = mt5.account_info()
    terminal = mt5.terminal_info()
    if account is None or terminal is None or not terminal.connected:
        raise ValueError("The MT5 terminal is offline. Reconnect your account.")
    if str(account.login) != account_id or account.server != server:
        raise ValueError("Terminal identity does not match the assigned account.")
    if account.trade_mode not in (mt5.ACCOUNT_TRADE_MODE_DEMO, mt5.ACCOUNT_TRADE_MODE_REAL):
        raise ValueError("Contest accounts are not supported.")
    positions = mt5.positions_get()
    deals = mt5.history_deals_get(datetime.now(timezone.utc) - timedelta(days=30), datetime.now(timezone.utc))
    if positions is None or deals is None:
        raise ValueError("MT5 did not return a complete account snapshot.")
    closed = [d for d in deals if d.entry in (mt5.DEAL_ENTRY_OUT, mt5.DEAL_ENTRY_OUT_BY, mt5.DEAL_ENTRY_INOUT)
              and d.type in (mt5.DEAL_TYPE_BUY, mt5.DEAL_TYPE_SELL)]
    history = [{"ticket": str(d.ticket), "symbol": d.symbol,
                "type": "BUY" if d.type == mt5.DEAL_TYPE_BUY else "SELL", "volume": d.volume,
                "profit": round(d.profit + d.swap + d.commission + getattr(d, "fee", 0), 8),
                "closeTime": datetime.fromtimestamp(d.time, timezone.utc).isoformat()} for d in closed]
    return {
        "accountNumber": str(account.login), "server": account.server,
        "isDemo": account.trade_mode == mt5.ACCOUNT_TRADE_MODE_DEMO,
        "currency": account.currency, "balance": account.balance, "equity": account.equity,
        "freeMargin": account.margin_free, "usedMargin": account.margin, "floatingProfit": account.profit,
        "leverage": getattr(account, "leverage", None),
        "positions": [{"ticket": str(p.ticket), "symbol": p.symbol,
                       "type": "BUY" if p.type == mt5.POSITION_TYPE_BUY else "SELL", "volume": p.volume,
                       "openPrice": p.price_open, "currentPrice": p.price_current,
                       "sl": p.sl or None, "tp": p.tp or None, "profit": p.profit + p.swap,
                       "openTime": datetime.fromtimestamp(p.time, timezone.utc).isoformat()} for p in positions][:200],
        "history": sorted(history, key=lambda d: d["closeTime"], reverse=True)[:200],
        "wins": sum(d["profit"] > 0 for d in history), "losses": sum(d["profit"] < 0 for d in history),
        "netClosedProfit": round(sum(d["profit"] for d in history), 8),
    }


class NoRedirects(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *_args, **_kwargs):
        return None


def terminal_process(path, payload, result, stop, heartbeat_url):
    import MetaTrader5 as mt5  # Windows only; deliberately not imported by tests.
    opener = urllib.request.build_opener(NoRedirects())
    try:
        if not mt5.initialize(path, login=int(payload["accountId"]), password=payload.pop("password"),
                              server=payload["server"], timeout=10000, portable=True):
            raise ValueError("MT5 login failed. Verify your login, password, and exact broker server.")
        symbol = payload.get("activeSymbol", "XAUUSDm")
        if mt5.symbol_info(symbol) is None:
            raise ValueError("The selected symbol is not available on this broker account.")
        data = snapshot(mt5, payload["accountId"], payload["server"])
        if data["isDemo"] != (payload["accountMode"] == "demo"):
            raise ValueError("The account's actual Demo/Real mode differs from your selection.")
        result.put({"data": data})
        while not stop.wait(5):
            # Identity is checked on EVERY snapshot. An operator switching a
            # terminal account cannot send another member's account records.
            data = snapshot(mt5, payload["accountId"], payload["server"])
            if data["isDemo"] != (payload["accountMode"] == "demo"):
                raise ValueError("Terminal account mode changed. Reconnection required.")
            req = urllib.request.Request(heartbeat_url, data=json.dumps(data, allow_nan=False).encode(), method="POST",
                                         headers={"Content-Type": "application/json", "X-CB-Bridge-Token": payload["bridgeToken"]})
            try:
                with opener.open(req, timeout=10) as response:
                    response.read(4096)
                # Never consume botRunning or pendingCommand: monitoring only.
            except Exception:
                # The app marks snapshots offline after 60 seconds. Retry next
                # heartbeat, never fabricate figures or replay a trade.
                pass
    except Exception:
        result.put({"error": "Could not verify the isolated MT5 terminal. Check the assigned terminal, broker credentials, server, and account mode."})
    finally:
        mt5.shutdown()


def verify_terminal_snapshot(mt5, payload):
    """Read actual account/specs after initialize; never infer demo mode from server name."""
    data = snapshot(mt5, payload["accountId"], payload["server"])
    if data["isDemo"] is not True:
        raise ValueError("Only demo verification is enabled.")
    symbol = payload["activeSymbol"]
    spec, tick, account = mt5.symbol_info(symbol), mt5.symbol_info_tick(symbol), mt5.account_info()
    symbols = mt5.symbols_get()
    if spec is None or tick is None or account is None or symbols is None or spec.point <= 0:
        raise ValueError("Missing broker contract information.")
    values = (spec.point, spec.trade_tick_size, spec.trade_tick_value_loss, spec.volume_min,
              spec.volume_max, spec.volume_step, spec.trade_stops_level, spec.trade_freeze_level,
              tick.bid, tick.ask, account.leverage)
    if not all(isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v) for v in values) or tick.bid <= 0 or tick.ask < tick.bid:
        raise ValueError("Invalid broker contract information.")
    names = [row.name for row in symbols if isinstance(row.name, str) and 0 < len(row.name) <= 128]
    # Include selected symbol first even on accounts with more than 2000 instruments.
    names = list(dict.fromkeys([symbol] + names))[:2000]
    return {"snapshot": data, "specifications": {
        "symbol": symbol, "currency": account.currency, "leverage": account.leverage,
        "tradeAllowed": bool(account.trade_allowed), "expertAllowed": bool(account.trade_expert),
        "point": spec.point, "tickSize": spec.trade_tick_size, "tickValueLoss": spec.trade_tick_value_loss,
        "volumeMin": spec.volume_min, "volumeMax": spec.volume_max, "volumeStep": spec.volume_step,
        "stopsLevelPoints": spec.trade_stops_level, "freezeLevelPoints": spec.trade_freeze_level,
        "spreadPoints": (tick.ask - tick.bid) / spec.point, "symbols": names}}


def verify_terminal_process(path, payload, result):
    """Separate process keeps the MT5 library's global account state isolated."""
    import MetaTrader5 as mt5
    try:
        password = payload.pop("password")
        if not mt5.initialize(path, login=int(payload["accountId"]), password=password,
                              server=payload["server"], timeout=10000, portable=True):
            raise ValueError("Login failed")
        del password
        result.put({"data": verify_terminal_snapshot(mt5, payload)})
    except Exception:
        result.put({"error": "Demo verification failed. Check private terminal configuration and credentials."})
    finally:
        mt5.shutdown()


def load_terminal_paths(raw):
    paths = json.loads(raw)
    if not isinstance(paths, dict) or not paths:
        raise ValueError("MT5_TERMINALS_JSON must map member IDs to unique terminal executable paths.")
    normalized = [str(Path(value).resolve()).casefold() for value in paths.values()]
    if len(set(normalized)) != len(normalized):
        raise ValueError("Each member needs a different terminal executable and portable directory.")
    return paths


def validate_personal_binding(paths, env):
    """Optional single-demo profile. No account provisioning or live access."""
    if env.get("CB_PERSONAL_DEMO_ONLY") != "true":
        return None
    user = env.get("CB_PERSONAL_USER_ID", "")
    login = env.get("CB_DEMO_LOGIN", "")
    server = env.get("CB_DEMO_SERVER", "")
    if len(paths) != 1 or user not in paths or not login.isascii() or not login.isdigit() or not 1 <= len(login) <= 20 or not 2 <= len(server) <= 128:
        raise ValueError("Personal demo mode requires one bound member, numeric login and exact server.")
    return {"userId": user, "accountId": login, "server": server}


class MonitorService:
    def __init__(self, paths, heartbeat_url, binding=None, verification_paths=None):
        self.paths, self.heartbeat_url = paths, heartbeat_url
        self.binding = binding
        self.verification_paths = verification_paths or {}
        active = {str(Path(value).resolve()).casefold() for value in paths.values()}
        checking = {str(Path(value).resolve()).casefold() for value in self.verification_paths.values()}
        if active.intersection(checking) or len(checking) != len(self.verification_paths):
            raise ValueError("Password verification requires separate unique portable terminals, never the active monitor directory.")
        self.processes = {}
        self.lock = threading.Lock()

    def connect(self, payload):
        user = payload.get("userId")
        if self.binding and (payload.get("accountMode") != "demo" or any(payload.get(key) != value for key, value in self.binding.items())):
            raise ValueError("Only the bound personal demo account is permitted.")
        if user not in self.paths:
            raise ValueError("An administrator must provision an isolated MT5 terminal for this member.")
        if not isinstance(payload.get("accountId"), str) or not payload["accountId"].isdigit() or not 1 <= len(payload["accountId"]) <= 20:
            raise ValueError("Invalid MT5 login number.")
        if not isinstance(payload.get("password"), str) or not 1 <= len(payload["password"]) <= 128:
            raise ValueError("An MT5 password is required.")
        if not isinstance(payload.get("server"), str) or not 2 <= len(payload["server"]) <= 128:
            raise ValueError("An exact MT5 server is required.")
        if payload.get("accountMode") not in ("demo", "real") or not isinstance(payload.get("bridgeToken"), str) or not payload["bridgeToken"].startswith("cb_"):
            raise ValueError("Invalid account mode or heartbeat token.")
        with self.lock:
            self.disconnect(user)
            result, stop = mp.Queue(), mp.Event()
            proc = mp.Process(target=terminal_process, args=(self.paths[user], payload, result, stop, self.heartbeat_url), daemon=True)
            proc.start()
            try:
                reply = result.get(timeout=15)
                if "error" in reply:
                    raise ValueError(reply["error"])
            except (queue.Empty, ValueError):
                stop.set()
                proc.join(timeout=1)
                if proc.is_alive(): proc.terminate()
                raise ValueError("MT5 verification failed or timed out. No account was connected.")
            self.processes[user] = (proc, stop)
            return reply["data"]

    def verify(self, payload):
        # Initial rollout is restricted to the explicitly provisioned personal demo binding.
        if not isinstance(payload, dict) or self.binding is None or payload.get("accountMode") != "demo":
            raise ValueError("A provisioned personal demo binding is required.")
        if any(payload.get(key) != value for key, value in self.binding.items()):
            raise ValueError("Verification cannot switch the provisioned account/server.")
        user = payload.get("userId")
        if user not in self.verification_paths or not isinstance(payload.get("password"), str) or not 1 <= len(payload["password"]) <= 128:
            raise ValueError("Invalid demo credentials or terminal mapping.")
        symbol = payload.get("activeSymbol")
        if not isinstance(symbol, str) or not 1 <= len(symbol) <= 32:
            raise ValueError("An exact symbol is required.")
        with self.lock:
            if user in self.processes:
                raise ValueError("A Python monitor is active. Do not run competing account controllers.")
            result = mp.Queue()
            proc = mp.Process(target=verify_terminal_process, args=(self.verification_paths[user], dict(payload), result), daemon=True)
            proc.start()
            try:
                reply = result.get(timeout=15)
                if "error" in reply:
                    raise ValueError("Demo verification failed.")
                return reply["data"]
            except queue.Empty:
                raise ValueError("Demo verification timed out.") from None
            finally:
                proc.join(timeout=1)
                if proc.is_alive():
                    proc.terminate()
                    proc.join(timeout=1)
                result.close()

    def disconnect(self, user):
        entry = self.processes.pop(user, None)
        if entry:
            proc, stop = entry
            stop.set()
            proc.join(timeout=2)
            if proc.is_alive(): proc.terminate()


def main():
    secret = os.environ["MT5_VPS_BRIDGE_SECRET"]
    if len(secret) < 32: raise ValueError("Use a strong worker secret of at least 32 characters.")
    heartbeat_url = os.environ["APP_URL"].rstrip("/") + "/api/cb/bridge/heartbeat"
    if not heartbeat_url.startswith("https://"): raise ValueError("APP_URL must use HTTPS.")
    paths = load_terminal_paths(os.environ["MT5_TERMINALS_JSON"])
    verification_paths = load_terminal_paths(os.environ["MT5_VERIFICATION_TERMINALS_JSON"]) if os.environ.get("MT5_VERIFICATION_TERMINALS_JSON") else {}
    service = MonitorService(paths, heartbeat_url, validate_personal_binding(paths, os.environ), verification_paths)

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *_args): pass  # Never log credentials or request bodies.

        def do_POST(self):
            if not hmac.compare_digest(self.headers.get("X-CB-Worker-Secret", ""), secret):
                self.reply(401, {"error": "Unauthorized worker request."}); return
            try:
                length = int(self.headers.get("Content-Length", "0"))
                if not 0 < length <= 8192: raise ValueError("Invalid request size.")
                payload = json.loads(self.rfile.read(length))
                if self.path == "/verify": self.reply(200, service.verify(payload))
                elif self.path == "/connect": self.reply(200, service.connect(payload))
                elif self.path == "/disconnect":
                    with service.lock: service.disconnect(payload.get("userId"))
                    self.reply(200, {"ok": True})
                else: self.reply(404, {"error": "No order execution endpoint exists."})
            except (ValueError, KeyError, TypeError):
                self.reply(422, {"error": "Check member provisioning, MT5 credentials, exact server and account type."})

        def reply(self, status, payload):
            body = json.dumps(payload, allow_nan=False).encode()
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

    ThreadingHTTPServer(("127.0.0.1", int(os.environ.get("MT5_WORKER_PORT", "8090"))), Handler).serve_forever()


if __name__ == "__main__":
    mp.freeze_support()
    main()
