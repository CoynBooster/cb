"""Build a source-only Windows worker ZIP. Never includes runtime config/secrets/state."""
from pathlib import Path
import hashlib
import json
import sys
import zipfile

ROOT=Path(__file__).resolve().parents[1]
FILES=('outbound_worker.py','demo_scalper.py','demo_order_adapter.py','worker.py','requirements.txt','check_connector.py',
       'Install-Outbound.ps1','Start-Outbound.ps1','Register-OutboundStartup.ps1','OUTBOUND-WINDOWS-SETUP.md')

def build(destination):
    source=ROOT/'workers/mt5-monitor'
    hashes={name:hashlib.sha256((source/name).read_bytes()).hexdigest() for name in FILES}
    with zipfile.ZipFile(destination,'w',zipfile.ZIP_DEFLATED) as archive:
        for name in FILES:archive.write(source/name,name)
        archive.writestr('SHA256SUMS.json',json.dumps(hashes,indent=2)+'\n')
        archive.writestr('READ-FIRST.txt', '''COYN BOOSTER OUTBOUND WINDOWS WORKER\n\nRead OUTBOUND-WINDOWS-SETUP.md before installing.\nNo credential, password, account number or active configuration included.\nRequires matching website endpoints deployed.\nExisting chart EA/token stays unchanged. Default read-only; no real accounts.\n\nOn Windows VPS: extract, open folder, type powershell in File Explorer address bar, then run:\npowershell.exe -NoProfile -ExecutionPolicy Bypass -File .\\Install-Outbound.ps1\n\nThis package has local mocked tests, not actual Windows/broker acceptance.\nNever paste secrets into chat/Git. Do not delete durable state to reset safety locks.\n''')
    return hashes

if __name__=='__main__':
    if len(sys.argv)!=2:raise SystemExit('Usage: python scripts/package-outbound-worker.py OUTPUT.zip')
    result=build(sys.argv[1]);print('Packaged',len(result),'explicit source files only; no runtime secrets.')
