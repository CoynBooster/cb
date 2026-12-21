"""Chronological signal replay, not a P&L backtest and never an order sender.

Input: local JSON array of M1 OHLC bars with epoch-second `time` values.
No terminal access or network requests. Future bars are never passed to analysis.
"""
import argparse
from collections import Counter
import json
from pathlib import Path
from demo_scalper import analyze_m1


def replay(candles):
    decisions = []
    for end in range(60, len(candles) + 1):
        past = candles[max(0, end - 120):end]
        now = past[-1]["time"] * 1000 + 60000
        decision = analyze_m1(past, now)
        decisions.append({"observedAtMs": now, **decision})
    counts = Counter(decision["signal"] for decision in decisions)
    return {"mode": "closed-bar-signal-replay-only", "ordersSubmitted": 0,
            "bars": len(candles), "decisions": decisions, "signalCounts": dict(counts),
            "profit": None, "winRate": None, "brokerLatencyMs": None,
            "warning": "No fills, spreads, commission, stop execution or P&L are simulated. Counts are not profitability or HFT evidence."}


def main():
    p = argparse.ArgumentParser(); p.add_argument("candles"); p.add_argument("--out", default="signal-replay.json")
    args = p.parse_args()
    candles = json.loads(Path(args.candles).read_text())
    if not isinstance(candles, list) or len(candles) > 100000:
        raise SystemExit("Provide a local JSON candle array with at most 100,000 bars.")
    Path(args.out).write_text(json.dumps(replay(candles), indent=2, allow_nan=False))
    print("Signal replay written. No order submitted; no P&L claim.")


if __name__ == "__main__": main()
