"""Read-only Windows diagnostic. Does not call order_send or accept passwords.

Run using the existing private runtime.json binding after logging into MT5.
Only masked account identity and contract information are written to the report.
"""
import argparse
import json
from pathlib import Path
import time
from demo_scalper import analyze_m1


def inspect(mt5, config, symbol, now_ms):
    account, terminal = mt5.account_info(), mt5.terminal_info()
    if config.get("CB_PERSONAL_DEMO_ONLY") != "true" or account is None or terminal is None or not terminal.connected:
        raise ValueError("Personal-demo configuration and a connected terminal are required.")
    if account.trade_mode != mt5.ACCOUNT_TRADE_MODE_DEMO or str(account.login) != config.get("CB_DEMO_LOGIN") or account.server != config.get("CB_DEMO_SERVER"):
        raise ValueError("The terminal does not match the exact bound demo account/server.")
    spec, tick = mt5.symbol_info(symbol), mt5.symbol_info_tick(symbol)
    if spec is None or tick is None:
        raise ValueError("The exact symbol must already be visible and receiving quotes in MT5.")
    rates = mt5.copy_rates_from_pos(symbol, mt5.TIMEFRAME_M1, 1, 120)
    if rates is None:
        raise ValueError("MT5 did not return closed M1 candles.")
    candles = [{key: float(row[key]) for key in ("time", "open", "high", "low", "close")} for row in rates]
    started = time.perf_counter()
    analysis = analyze_m1(candles, now_ms)
    elapsed = (time.perf_counter() - started) * 1000
    return {
        "mode": "read-only-demo-diagnostic", "ordersSubmitted": 0, "executionEnabled": False,
        "accountLastFour": str(account.login)[-4:], "server": account.server, "demoVerified": True,
        "leverage": account.leverage, "freeMargin": account.margin_free, "usedMargin": account.margin,
        "symbol": symbol, "point": spec.point, "digits": spec.digits,
        "tickSize": spec.trade_tick_size, "tickValueLoss": spec.trade_tick_value_loss,
        "volumeMin": spec.volume_min, "volumeMax": spec.volume_max, "volumeStep": spec.volume_step,
        "stopsLevelPoints": spec.trade_stops_level, "freezeLevelPoints": spec.trade_freeze_level,
        "fillingMode": spec.filling_mode, "executionMode": spec.trade_exemode,
        "bid": tick.bid, "ask": tick.ask, "spreadPoints": (tick.ask - tick.bid) / spec.point if spec.point else None,
        "quoteAgeMs": now_ms - tick.time_msc, "commissionRoundTurnPerLot": None,
        "commissionNote": "Must be confirmed from actual broker pricing/account records. Zero spread does not establish zero commission.",
        "closedM1Bars": len(candles), "analysis": analysis, "analysisTimeMs": round(elapsed, 3),
        "brokerExecutionLatencyMs": None, "aiResponseTimeMs": None,
        "notice": "Local decision timing is not broker execution speed or HFT proof. No provider call or order was made.",
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--config", required=True, help="Private non-secret runtime.json path")
    parser.add_argument("--symbol", default="XAUUSD")
    parser.add_argument("--out", default="demo-diagnostic.json")
    args = parser.parse_args()
    config = json.loads(Path(args.config).read_text(encoding="utf-8-sig"))
    import MetaTrader5 as mt5
    try:
        if not mt5.initialize(config["MT5_TERMINAL_PATH"], portable=True, timeout=10000):
            raise ValueError("Could not initialize the dedicated terminal. Log into its bound DEMO account locally first.")
        result = inspect(mt5, config, args.symbol, int(time.time() * 1000))
        Path(args.out).write_text(json.dumps(result, indent=2, allow_nan=False), encoding="utf-8")
        print("Read-only report created. No order submitted. Review/redact account information before sharing.")
    except Exception:
        raise SystemExit("Diagnostic failed. Check dedicated terminal, demo identity, exact server, symbol and recent M1 data. No order was submitted.")
    finally:
        mt5.shutdown()


if __name__ == "__main__": main()
