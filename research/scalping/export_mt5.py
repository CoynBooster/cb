"""Optional Windows historical exporter. NEVER calls login, orders, secrets or website.

Existing private config is read only for TERMINAL_PATH / LOGIN / SERVER binding.
No values from it are copied into the dataset. Demo identity checked before reads.
History availability is broker-dependent; missing days stay missing.
"""
import argparse
import csv
from datetime import datetime, timedelta, timezone
import gzip
import json
from pathlib import Path
from .data import audit, digest, utc_ms


def export(mt5, config, symbol, canonical, start, end, directory):
    if canonical not in ('XAUUSD','NASDAQ','BTCUSD') or not symbol or not start<end:
        raise ValueError('Exact broker symbol, canonical name and valid dates required')
    account=mt5.account_info()
    if account is None or account.trade_mode!=mt5.ACCOUNT_TRADE_MODE_DEMO or str(account.login)!=str(config['LOGIN']) or account.server!=config['SERVER']:
        raise ValueError('Already logged-in bound demo account required; no password accepted')
    terminal=mt5.terminal_info()
    if terminal is None or not terminal.connected: raise ValueError('Terminal is offline')
    spec=mt5.symbol_info(symbol)
    if spec is None or not spec.visible: raise ValueError('Exact broker symbol must already be visible in MT5')
    directory=Path(directory); directory.mkdir(parents=True,exist_ok=False)
    path=directory/'ticks.csv.gz'; empty_days=[]
    with gzip.open(path,'wt',encoding='utf-8',newline='') as f:
        writer=csv.writer(f);writer.writerow(['time_ms','bid','ask'])
        current=start; previous=None
        while current<end:
            until=min(current+timedelta(days=1),end)
            rows=mt5.copy_ticks_range(symbol,current,until,mt5.COPY_TICKS_ALL)
            if rows is None: raise ValueError('MT5 tick request failed; partial export is NOT accepted')
            count=0
            for row in rows:
                ms=int(row['time_msc'])
                if not int(current.timestamp()*1000)<=ms<int(until.timestamp()*1000): continue
                item=(ms,float(row['bid']),float(row['ask']))
                # MT5 inclusive day boundaries are filtered above. Do not silently
                # drop data duplicates; strict reader will flag exact duplicates.
                if previous and item[0]<previous[0]: raise ValueError('Terminal returned unsorted history')
                writer.writerow(item);previous=item;count+=1
            if not count:empty_days.append(current.date().isoformat())
            current=until
    checks=audit([path])  # fail empty, crossed, zero or duplicate data
    manifest=dict(symbol=canonical,broker_symbol=symbol,source='MT5 broker terminal export',
                  source_url='https://www.mql5.com/en/docs/python_metatrader5/mt5copyticksrange_py',
                  retrieved_at=datetime.now(timezone.utc).isoformat(),license_note='Private export; confirm broker data terms before redistribution',
                  synthetic=False,coverage_reviewed=False,shards=[dict(path=path.name,sha256=digest(path))],
                  requested_from=start.isoformat(),requested_until=end.isoformat(),empty_utc_dates=empty_days,
                  current_contract_reference_only=dict(point=spec.point,tick_size=spec.trade_tick_size,
                    tick_value_loss=spec.trade_tick_value_loss,volume_min=spec.volume_min,volume_max=spec.volume_max,volume_step=spec.volume_step,
                    stops_level_points=spec.trade_stops_level,currency=account.currency),
                  warning='Current specifications are NOT historical contracts. Commission, swap, historical margin and execution delay still need explicit research scenarios.')
    (directory/'manifest.json').write_text(json.dumps(manifest,indent=2,allow_nan=False),encoding='utf-8')
    (directory/'audit.json').write_text(json.dumps(checks,indent=2,allow_nan=False),encoding='utf-8')
    return checks


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--config',required=True);p.add_argument('--symbol',required=True)
    p.add_argument('--canonical',required=True,choices=['XAUUSD','NASDAQ','BTCUSD'])
    p.add_argument('--from-utc',required=True);p.add_argument('--until-utc',required=True);p.add_argument('--out',required=True)
    a=p.parse_args()
    config=json.loads(Path(a.config).read_text(encoding='utf-8-sig'))
    start=datetime.fromtimestamp(utc_ms(a.from_utc)/1000,timezone.utc);end=datetime.fromtimestamp(utc_ms(a.until_utc)/1000,timezone.utc)
    import MetaTrader5 as mt5
    try:
        if not mt5.initialize(path=config['TERMINAL_PATH']):raise ValueError('Terminal initialization failed')
        result=export(mt5,config,a.symbol,a.canonical,start,end,a.out)
        print(f"Export complete: {result['ticks']} actual ticks. History completeness/profitability NOT established.")
    finally: mt5.shutdown()

if __name__=='__main__':main()
