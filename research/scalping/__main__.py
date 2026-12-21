"""Stage 1 command: validate provenance and ticks, not a strategy performance claim."""
import argparse
import json
from pathlib import Path
from .data import audit, load_dataset


def main():
    p=argparse.ArgumentParser(description='Offline tick audit. Does not connect to MT5 or submit orders.')
    p.add_argument('manifest');p.add_argument('--out',required=True)
    args=p.parse_args()
    m,paths,h=load_dataset(args.manifest)
    report=dict(symbol=m['symbol'],source=m['source'],synthetic=m['synthetic'],dataset_sha256=h,
                audit=audit(paths),profitability='NOT_TESTED',strategy_library='STAGE_2_PENDING_APPROVAL')
    Path(args.out).parent.mkdir(parents=True,exist_ok=True)
    Path(args.out).write_text(json.dumps(report,indent=2,allow_nan=False),encoding='utf-8')
    print('Tick audit saved. No strategy profitability or broker-execution claim.')

if __name__=='__main__':main()
