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
 option=' -DisableDemoSpreadFilter' if '--disable-demo-spread-filter' in sys.argv[2:] else ''
 lines=['@echo off',r'powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0Update-Scan-Worker.ps1"'+option,'echo.','pause']
 data=('\r\n'.join(lines)+'\r\n').encode('ascii')
 assert all(b in (10,13) or 32<=b<=126 for b in data)
 z.writestr('UPDATE-AND-START.cmd',data)
 z.writestr('START-HERE.txt', """COYN BOOSTER - EXISTING WINDOWS WORKER UPDATE

Do this INSIDE your Windows VPS, not your phone's local file system.
This updates the existing installation. No broker password or new key needed.

BEFORE YOU START
The matching website source must be merged and deployed on Render first.
Keep MetaTrader 5 open on your existing demo account.

1. In the old worker's dark window, press Ctrl+C once.
   If asked Terminate batch job (Y/N), type Y then Enter.
2. Download this ZIP in Edge INSIDE the VPS.
3. Open Downloads. Right-click the ZIP -> Extract All -> Extract.
4. In the NEW extracted folder, double-click UPDATE-AND-START.
   Do NOT run it while viewing the ZIP or open individual .py files.
5. Press Enter when asked whether the old worker has stopped.
6. If you authorize local demo commands, type YES at its prompt, then Enter.
   This does not start a trade. Keep the resulting worker window open.
7. Wait for Worker report accepted; MT5=connected.
8. On your Render website, open Administration -> VPS & Tokens.
   Find Windows worker & closed-trade review.
9. Click Verify closed test in MT5 history ONCE.
   Wait for RECONCILED / CLOSED_BROKER_HISTORY. Do not reset journals
   or replace keys if the check fails. Send its result with secrets hidden.
10. Return to the member Bot page. A fresh manual Start is separate.
    Scanning now persists without a page timer until entry, safety failure or Stop.
    This is not unlimited repeated-position automation.

PRESERVED: Render URL, saved account/server/symbol, commission, encrypted key
and durable command/order/risk journals. The previous app is backed up.
Actual Windows execution of the update is not verified by local source tests.
If red text appears, keep the window open and share only the error, no keys.
Do not expose RDP passwords or send credential files to chat.
""")
 if option:
  z.writestr('DEMO-SPREAD-OPTION.txt','This package explicitly sets SPREAD_FILTER_ENABLED=false in the EXISTING private config after backup. Only the maximum-spread ceiling is disabled, as requested for this DEMO account. Actual spread still affects cost, SL/TP sizing and broker checks. Cost-to-target/risk/margin/duplicate/quote/account limits remain. No guaranteed entry or unlimited risk. Other config values/key/journals preserved. Restart does not auto-start a website session. Website must deploy before this worker reports the new status field. Windows update not executed here.\n')
 z.writestr('READ-FIRST.txt','Extract ALL files. Stop old worker with Ctrl+C; keep MT5 open. Double-click UPDATE-AND-START. No keys or account settings required. Original app backed up; config/key/state preserved. Type YES only to authorize local demo commands; website Start still required. Website must deploy matching PR before continuous session works. New sessions scan without a ten-minute limit; pause after entry, risk failure, disconnect, restart or Stop. New closed-trade check requires matching full broker history and leaves trading stopped; another Start is manual. No guarantee of entry/profit; WAIT is normal. No continuous repeated trading, live funds or remote flatten. PowerShell update has not been executed on Windows here; source/mock checks are not Windows acceptance.\n')
print('Source-only update packaged; no runtime settings/secrets included.')
