"""Offline, owner-approved review of one server-reviewed demo command. Never starts trading."""
import getpass
import hashlib
import json
import os
import shutil
import sqlite3
import tempfile
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent


class Hold(Exception):
    pass


def require(ok, why):
    if not ok:
        raise Hold(why)


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def check_history(mt, cfg, evidence):
    account = mt.account_info()
    require(account and mt.terminal_info().connected and account.trade_mode == mt.ACCOUNT_TRADE_MODE_DEMO
            and str(account.login) == str(cfg['LOGIN']) and account.server == cfg['SERVER']
            and 'exness' in account.company.lower(), 'Open the matching Exness demo terminal.')
    require(mt.positions_get() == () and mt.orders_get() == (), 'Open or unverified positions or pending orders.')
    start = datetime.fromisoformat(evidence['delivered_at']).replace(hour=0, minute=0, second=0, microsecond=0)
    end = datetime.now(timezone.utc)
    require(end.timestamp() > datetime.fromisoformat(evidence['expires_at']).timestamp()+300, 'Check Windows date and time.')
    # Require positive controls for both history calls, not an empty success.
    for name, fetch in [('deals', mt.history_deals_get), ('orders', mt.history_orders_get)]:
        rows = fetch(start, end)
        expected = evidence[name]
        require(rows and len(rows)==len(expected) and len(expected)==(4 if name=='deals' else 2),
                'MT5 '+name+' changed or incomplete. Keep stopped.')
        for row in rows:
            fields = {k:getattr(row,k) for k in expected[0]}
            require(fields in expected, 'MT5 '+name+' differ from the reviewed account history.')
        require(len({row.ticket for row in rows})==len(rows), 'Duplicate MT5 history entries.')
    require(mt.account_info().login==account.login and mt.account_info().server==account.server
            and mt.positions_get()==() and mt.orders_get()==(), 'Account or exposure changed.')


def validate(db, intents, cfg, evidence):
    target=evidence['id']
    require(evidence['status']=='REVIEWED_NO_ORDER' and evidence['state']=='finished' and evidence['kind']=='DEMO_ENTRY'
            and evidence['stopped'] is True and evidence['observed']=='true' and evidence['session']=='stopped'
            and evidence['reason']=='UNCERTAIN' and evidence['ticket']==evidence['deal']=='', 'Server review not verified.')
    binding=[str(cfg['LOGIN']),cfg['SERVER'],cfg['SYMBOL']]
    require(json.loads(db.execute('SELECT binding FROM identity WHERE id=1').fetchone()[0])==binding,'Wrong local journal.')
    for con in [db,intents]:
        require(con.execute('PRAGMA integrity_check').fetchall()==[('ok',)], 'Journal integrity check failed.')
    records=intents.execute('SELECT id,started_ms,status,broker_order,broker_deal FROM intents ORDER BY started_ms').fetchall()
    require(len(records)==2 and all(r[0].startswith(':'.join(binding)+':') and r[2]=='CLOSED' and
            r[1]<datetime.fromisoformat(evidence['delivered_at']).timestamp()*1000 for r in records), 'Unmatched or unresolved broker intent.')
    tickets=[(r[3],r[4]) for r in records]
    require(tickets==[(str(d['order']),str(d['ticket'])) for d in evidence['deals'] if d['entry']==0], 'Broker tickets differ.')
    receipts=[json.loads(row[0]) for row in db.execute('SELECT receipt FROM reconciled')]
    require(sorted((r['order'],r['deal']) for r in receipts)==sorted(tickets) and all(r['status']=='RECONCILED' for r in receipts),'Missing verified closures.')
    rows=db.execute('SELECT id,kind,status,result,acknowledged FROM commands ORDER BY rowid').fetchall()
    original=None
    for i,(cid,kind,status,raw,ack) in enumerate(rows):
        require(ack==1 and raw and status!='PROCESSING','Outstanding command. Keep stopped.')
        result=json.loads(raw)
        require(result.get('commandId')==cid and result.get('status')==status, 'Command and stored result disagree.')
        if cid==target:
            require(kind=='DEMO_ENTRY' and i>0 and rows[i-1][0]==evidence['previous'] and rows[i-1][2]=='RECONCILED', 'Incident sequence differs.')
            if status=='REVIEWED_NO_ORDER':
                require(db.execute('SELECT 1 FROM command_reviews WHERE command_id=? AND conclusion=?',(cid,status)).fetchone(), 'Missing audit record.')
                raise Hold('Already reviewed. Nothing changed.')
            require(status=='UNKNOWN' and result.get('reason')=='UNCERTAIN' and result.get('order')==result.get('deal')=='' and
                    set(result)=={'commandId','status','reason','order','deal'},'Not the reviewed ticketless command.')
            original=raw
        elif original:
            require(kind=='DEMO_ENTRY' and status=='BLOCKED' and result.get('reason')=='DUPLICATE_OR_UNCERTAIN' and
                    result.get('order')==result.get('deal')=='','Unexpected later activity.')
        else:
            require(status not in ('UNKNOWN','REVIEWED_NO_ORDER'),'Another command requires review.')
            if status=='ACKNOWLEDGED':
                require((result.get('order'),result.get('deal')) in tickets,'Unmatched acknowledged order.')
    require(original and [r[0] for r in rows[-len(evidence['blocked']):]]==evidence['blocked'], 'Latest commands differ from the website.')
    return original


def apply_review(db, evidence, original):
    target=evidence['id']
    db.execute('''CREATE TABLE IF NOT EXISTS command_reviews(command_id TEXT PRIMARY KEY, original_result TEXT NOT NULL,
                reviewer TEXT NOT NULL, reviewed_at TEXT NOT NULL, conclusion TEXT NOT NULL, evidence TEXT NOT NULL)''')
    db.execute('INSERT INTO command_reviews VALUES(?,?,?,?,?,?)',(target,original,getpass.getuser(),datetime.now(timezone.utc).isoformat(),
               'REVIEWED_NO_ORDER',json.dumps(evidence)))
    result=dict(json.loads(original),status='REVIEWED_NO_ORDER',reason='NO_MATCHING_ORDER_AFTER_REVIEW')
    changed=db.execute("UPDATE commands SET status='REVIEWED_NO_ORDER',result=? WHERE id=? AND status='UNKNOWN' AND result=? AND acknowledged=1",
                       (json.dumps(result),target,original))
    require(changed.rowcount==1,'Journal changed during review.')


def repair(root, mt, evidence):
    cfg=json.loads((root/'config.json').read_text(encoding='utf-8-sig'))
    require(cfg['APP_URL'].rstrip('/')==evidence['origin'] and cfg['SERVER']==evidence['server'] and cfg['SYMBOL']==evidence['symbol'],'Website or demo binding differs.')
    state=Path(cfg['STATE_DIRECTORY'])
    app=root/'app'
    for name,old in evidence['sources'].items():
        require(digest(app/name) in (old,evidence['updates'].get(name)), 'Unexpected installed version: '+name)
    for name,expected in evidence['updates'].items():
        require(digest(HERE/name)==expected,'Incomplete update. Extract the whole ZIP.')
        compile((HERE/name).read_bytes(),name,'exec')
    with (state/'worker.lock').open('r+b') as lock:
        import msvcrt
        try:
            msvcrt.locking(lock.fileno(),msvcrt.LK_NBLCK,1)
        except OSError:
            raise Hold('Worker still running. Press Ctrl+C in its reporting window, then run this again.')
        paths=[state/'outbound.sqlite',state/'demo-intents.sqlite']
        require(all(p.is_file() for p in paths),'Installed journals missing.')
        with closing(sqlite3.connect(paths[0].as_uri()+'?mode=rw',uri=True)) as db, closing(sqlite3.connect(paths[1].as_uri()+'?mode=rw',uri=True)) as intents:
            db.execute('BEGIN IMMEDIATE')
            intents.execute('BEGIN IMMEDIATE')
            original=validate(db,intents,cfg,evidence)
            require(mt.initialize(cfg['TERMINAL_PATH'],portable=True,timeout=10000),'Cannot connect to the installed MT5 terminal.')
            try:
                check_history(mt,cfg,evidence)
                print('MATCH: 2 closed demo trades, no other orders or deals, no pending or open trades.')
                print('The website reviewed the 17:17 UTC request as no order. Both local trades preceded it.')
                print('This will back up both journals, update two worker files and record that ONE review.')
                print('No trade, restart, credential change or deletion. Only continue if website Stop was confirmed.')
                require(input('Type REPAIR to approve, or press Enter to cancel: ').strip()=='REPAIR','Cancelled.')
                backup=Path(tempfile.mkdtemp(prefix='private-review-',dir=state))
                for path in paths:
                    with closing(sqlite3.connect(path.as_uri()+'?mode=ro',uri=True)) as src, closing(sqlite3.connect(backup/path.name)) as dst:
                        src.backup(dst)
                        require(dst.execute('PRAGMA integrity_check').fetchall()==[('ok',)],'Backup failed.')
                check_history(mt,cfg,evidence)
                for name in ('demo_order_adapter.py','outbound_worker.py'):
                    shutil.copy2(app/name,backup/name)
                    temp=app/(name+'.review.tmp')
                    shutil.copyfile(HERE/name,temp)
                    require(digest(temp)==evidence['updates'][name],'Update verification failed.')
                    temp.replace(app/name)
                apply_review(db,evidence,original)
                db.commit()
                print('REPAIR COMPLETE. Backup saved privately. Worker remains stopped. No order sent.')
            finally:
                mt.shutdown()


if __name__=='__main__':
    try:
        import MetaTrader5 as mt
        repair(Path(os.environ['LOCALAPPDATA'])/'CoynBoosterOutbound',mt,json.loads((HERE/'review.json').read_text()))
    except Hold as exc:
        print('STOP:',exc)
    except Exception as exc:
        print('STOP: review not confirmed. Keep stopped. Error type:',type(exc).__name__)
