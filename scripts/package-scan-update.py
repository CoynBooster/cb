"""Source-only preserved-settings Windows updater; no secrets or runtime configuration."""
from pathlib import Path
import hashlib,json,zipfile,sys
r=Path(__file__).resolve().parents[1]/'workers/mt5-monitor'
names=['outbound_worker.py','demo_order_adapter.py','demo_scalper.py','worker.py','Start-Outbound.ps1']
manifest={n:hashlib.sha256((r/n).read_bytes()).hexdigest() for n in names}
with zipfile.ZipFile(sys.argv[1],'w',zipfile.ZIP_DEFLATED) as z:
 for n in names:z.write(r/n,n)
 z.write(r/'Update-Scan-Worker.ps1','Update-Scan-Worker.ps1')
 z.writestr('UPDATE-HASHES.json',json.dumps(manifest,indent=2))
 lines=['@echo off',r'powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0Update-Scan-Worker.ps1"','echo.','pause']
 data=('\r\n'.join(lines)+'\r\n').encode('ascii')
 assert all(b in (10,13) or 32<=b<=126 for b in data)
 z.writestr('UPDATE-AND-START.cmd',data)
 z.writestr('READ-FIRST.txt','Extract ALL files. Stop old worker with Ctrl+C; keep MT5 open. Double-click UPDATE-AND-START. No keys or account settings required. Original app backed up; config/key/state preserved. Type YES only to authorize local demo commands; website Start still required. Website must deploy matching PR before continuous session works. Scan stops after an entry, block, ten minutes, disconnect, restart or Stop. New closed-trade check requires matching full broker history and leaves trading stopped; another Start is manual. No guarantee of entry/profit; WAIT is normal. No continuous repeated trading, live funds or remote flatten. PowerShell update has not been executed on Windows here; source/mock checks are not Windows acceptance.\n')
print('Source-only update packaged; no runtime settings/secrets included.')
