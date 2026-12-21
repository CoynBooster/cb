"""Executable demonstration with entirely SYNTHETIC data; zero broker/model calls."""
import argparse
import json
import math
from pathlib import Path
import tempfile
from paper_runtime import PaperRuntime


def fixture(now, side=1):
    # UTC aligned M1 sample with noisy trend, then an explicit synthetic breakout.
    boundary = now // 300000 * 300000
    closes = [2000 + side * (i*.06 + .6*math.sin(i*1.5)) for i in range(180)]
    closes[-1] = max(closes[-11:-1])+.24 if side == 1 else min(closes[-11:-1])-.24
    bars = [{"time":boundary//1000-(180-i)*60,"open":x,"close":x,"high":x+.02,"low":x-.02} for i,x in enumerate(closes)]
    price=closes[-1]
    return boundary,bars,{"bid":price-.05,"ask":price+.05,"timeMs":boundary}


def demonstrate(directory):
    now,bars,tick=fixture(1800000000000)
    clock=[now]
    runtime=PaperRuntime(directory,"synthetic-owner","synthetic-gold",clock=lambda:clock[0])
    try:
        disarmed=runtime.evaluate(bars,tick,session_allowed=True,news_safe=True)
        runtime.start()
        signal=runtime.evaluate(bars,tick,session_allowed=True,news_safe=True)
        blocked=runtime.evaluate(bars,tick,session_allowed=True,news_safe=True)
        plan=signal["plan"]
        if not plan["accepted"] or signal.get("paperExecution",{}).get("status")!="ACKNOWLEDGED":
            raise RuntimeError("Synthetic fixture did not exercise the intended paper fill; not a broker failure.")
        clock[0]+=1000
        # Explicitly generated target-reaching quote, NOT an observed market move.
        price=plan["tp"]+.01
        runtime.mark(price,price+.10)
        runtime.stop()
        result=runtime.report()
        result["demonstration"]={"disarmed":disarmed,"activatedSignal":signal,"repeatBlocked":blocked,
            "generatedExit":"Synthetic bid deliberately moved above TP; NOT a real trade or a performance backtest."}
        return result
    finally:runtime.close()


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out",default="paper-workflow-report.json")
    args=parser.parse_args()
    with tempfile.TemporaryDirectory(prefix="cb-paper-") as directory:
        result=demonstrate(directory)
    Path(args.out).write_text(json.dumps(result,indent=2,allow_nan=False),encoding="utf-8")
    print("PAPER WORKFLOW ONLY: synthetic signal -> risk plan -> fake broker acknowledgement -> synthetic TP close -> stop.")
    print("Real broker orders: 0. AI provider calls: 0. Report includes synthetic P&L, NOT performance evidence.")

if __name__=="__main__":main()
