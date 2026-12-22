"""Source-only preserved-settings Windows updater; no secrets or runtime configuration."""
from pathlib import Path
import hashlib,json,zipfile,sys
r=Path(__file__).resolve().parents[1]/'workers/mt5-monitor'
names=['outbound_worker.py','demo_order_adapter.py','demo_scalper.py','worker.py','Start-Outbound.ps1']
manifest={n:hashlib.sha256((r/n).read_bytes()).hexdigest() for n in names}
with zipfile.ZipFile(sys.argv[1],'w',zipfile.ZIP_DEFLATED) as z:
 for n in names:z.write(r/n,n)
 z.write(r/'Update-Scan-Worker.ps1','Update-Scan-Worker.ps1')
 z.write(r/'Configure-Demo.ps1','Configure-Demo.ps1')
 z.writestr('UPDATE-HASHES.json',json.dumps(manifest,indent=2))
 option=' -DisableDemoSpreadFilter' if '--disable-demo-spread-filter' in sys.argv[2:] else ''
 if '--configure-demo' in sys.argv[2:]:option+=' -ConfigureDemo'
 lines=['@echo off',r'powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0Update-Scan-Worker.ps1"'+option,'echo.','pause']
 data=('\r\n'.join(lines)+'\r\n').encode('ascii')
 assert all(b in (10,13) or 32<=b<=126 for b in data)
 z.writestr('UPDATE-AND-START.cmd',data)
 z.writestr('START-HERE.txt', """COYN BOOSTER - EXISTING DEMO WORKER BUNDLE

Do all Windows steps INSIDE the VPS. No new key or broker password required.

FIRST: merge the matching reviewed source and let Render deploy it LIVE.
Old website may reject reports from new worker. Keep existing config/journals.

1. Keep MT5 open on your existing DEMO account.
2. Stop the old worker window with Ctrl+C once (Y if terminate batch asked).
3. Download this ZIP using Edge INSIDE the VPS.
4. Downloads -> right-click ZIP -> Extract All -> Extract.
5. Open the NEW extracted folder, double-click UPDATE-AND-START.
   Do not run inside ZIP. Press Enter when asked whether old worker stopped.
6. IF this is the Configure Demo package, answer these short prompts:
   a) Risk percentage: blank keeps your current risk. Default is 0.25%.
      On $500, 0.5% is $2.50, 1% is $5, 2% is $10 risk budget per trade.
      These are explanations, NOT recommended risk or a guaranteed loss cap.
   b) Fixed lots: blank means automatic size; e.g.0.01 requests exactly0.01.
      Fixed size can still be rejected if SL plus fees exceed chosen budget.
   c) Repeat: type YES only to permit repeated demo entries after verified exits.
   d) Read the summary, type ACCEPT DEMO SETTINGS to save deliberately.
      Any other response cancels; no new settings saved. New app may be installed.
7. At the SEPARATE launch authorization prompt, type YES if authorizing demo.
8. Keep worker and MT5 open. Wait for Worker report accepted; MT5=connected.
9. Website -> Administration -> VPS & Tokens: verify actual risk/fixed size,
   repeat permission and recent report. Old unresolved trades need exact history
   check before another Start; don't delete keys/journals or force reset.
10. Member Bot -> Start ONCE, confirm displayed demo risk/repeat mode.
    No entry guaranteed; existing candidate not proven profitable.
11. In repeat mode: one position at a time, SL/TP exit or manual MT5 closure,
    exact closed-history receipt, then next valid candle/setup may trade.
    No BE/trailing/time-exit or remote close command added in this bundle.
12. Stop blocks new entries; it does not close an existing position or cancel
    in-flight order. Uncertain fills, risk failure, lost connection or restart
    pause instead of blind retry. Review actual MT5 if outcome uncertain.

PRESERVED: website URL, account/server/symbol, commission, spread setting,
encrypted key and all durable command/order/risk journals. App/config backed up.
No real funds allowed. Actual Windows execution still needs owner verification.
If red error appears, keep window open and share only error, no key/password.
""")
 if option:
  z.writestr('DEMO-SPREAD-OPTION.txt','This package explicitly sets SPREAD_FILTER_ENABLED=false in the EXISTING private config after backup. Only the maximum-spread ceiling is disabled, as requested for this DEMO account. Actual spread still affects cost, SL/TP sizing and broker checks. Cost-to-target/risk/margin/duplicate/quote/account limits remain. No guaranteed entry or unlimited risk. Other config values/key/journals preserved. Restart does not auto-start a website session. Website must deploy before this worker reports the new status field. Windows update not executed here.\n')
 z.writestr('READ-FIRST.txt','Extract ALL files. Stop old worker with Ctrl+C; keep MT5 open. Double-click UPDATE-AND-START. No keys or account settings required. Original app backed up; config/key/state preserved. With configure-demo package choose risk percent, blank for auto size or explicit fixed lot, repeat YES if intended, then ACCEPT DEMO SETTINGS. Type YES at separate launch prompt; website Start still required. Website must deploy matching PR before continuous session works. Repeat mode, when explicitly enabled on Windows AND website, waits for full broker closure before next entry. Default remains single-entry. Risk failure/disconnect/restart/Stop still pauses; no guaranteed trade. New closed-trade check requires matching full broker history and leaves trading stopped; another Start is manual. No guarantee of entry/profit; WAIT is normal. No live funds or remote flatten. Repeat requires explicit local consent and verified broker closure. PowerShell update has not been executed on Windows here; source/mock checks are not Windows acceptance.\n')
print('Source-only update packaged; no runtime settings/secrets included.')
