# One-time personal DEMO worker installer. Run as the SAME Windows user that runs MT5.
$ErrorActionPreference = 'Stop'
$root = Join-Path $env:LOCALAPPDATA 'CoynBoosterOutbound'
New-Item -ItemType Directory -Path $root -Force | Out-Null
$sid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
& icacls.exe $root /inheritance:r /grant:r "*${sid}:(OI)(CI)F" '*S-1-5-18:(OI)(CI)F' | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'Could not restrict private worker folder permissions.' }
Write-Host 'This installs a personal outbound DEMO worker. It does not place a trade or replace the chart EA.'
$python = Read-Host 'Full path to installed 64-bit Python 3.13 python.exe (not the Windows Store alias)'
if (-not (Test-Path -LiteralPath $python -PathType Leaf)) { throw 'Install official 64-bit Python first; then rerun. Do not enter a password here.' }
$terminal = Read-Host 'Full path to the already logged-in demo MT5 terminal64.exe'
if (-not (Test-Path -LiteralPath $terminal -PathType Leaf)) { throw 'MT5 terminal executable not found.' }
$login = Read-Host 'DEMO MT5 account number (not a password)'
if ($login -notmatch '^[0-9]{1,20}$') { throw 'Invalid demo login.' }
$server = Read-Host 'Exact demo server shown in MT5'
$symbol = Read-Host 'Exact gold symbol shown in MT5 (for example XAUUSD)'
if ($server.Length -lt 2 -or $server.Length -gt 128 -or $symbol -notmatch '^[A-Za-z0-9][A-Za-z0-9._#!+\-]{0,31}$') { throw 'Invalid exact server/symbol.' }
$commissionText = Read-Host 'Confirmed round-turn commission PER LOT in account currency, or leave BLANK if unknown (orders will be blocked)'
$commission = $null
if ($commissionText) {
  $commission = [double]::Parse($commissionText, [Globalization.CultureInfo]::InvariantCulture)
  if ([double]::IsNaN($commission) -or [double]::IsInfinity($commission) -or $commission -lt 0) { throw 'Invalid commission.' }
}
$token = Read-Host 'Paste DEDICATED cbvps_ worker credential from website Administration; NOT chart token' -AsSecureString
# DPAPI encryption bound to current Windows user/machine. No broker password collected.
$token | Export-Clixml -LiteralPath (Join-Path $root 'worker-secret.xml')
$app = Join-Path $root 'app'
New-Item -ItemType Directory -Path $app -Force | Out-Null
foreach ($name in @('outbound_worker.py','demo_scalper.py','demo_order_adapter.py','worker.py','requirements.txt','Start-Outbound.ps1')) {
  Copy-Item -LiteralPath (Join-Path $PSScriptRoot $name) -Destination (Join-Path $app $name) -Force
}
& $python -m venv (Join-Path $root 'venv')
if ($LASTEXITCODE -ne 0) { throw 'Python environment creation failed.' }
$workerPython = Join-Path $root 'venv\Scripts\python.exe'
& $workerPython -m pip install -r (Join-Path $app 'requirements.txt')
if ($LASTEXITCODE -ne 0) { throw 'Official MT5 package installation failed. Check Python wheel compatibility/network; do not use unofficial packages.' }
& $workerPython -c 'import MetaTrader5; print("MT5 connector import succeeded")'
if ($LASTEXITCODE -ne 0) { throw 'MT5 connector cannot load.' }
$config = @{
  APP_URL = 'https://www.coynbooster.site'; LOGIN = $login; SERVER = $server; SYMBOL = $symbol
  TERMINAL_PATH = $terminal; STATE_DIRECTORY = (Join-Path $root 'state'); COMMISSION_PER_LOT = $commission
}
$config | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $root 'config.json') -Encoding UTF8
Write-Host 'Installed locally. No connection/trade test is claimed yet.' -ForegroundColor Green
Write-Host 'Starting READ-ONLY mode now. Keep MT5 open. Check Administration -> Connection setup -> Windows VPS connection.'
& (Join-Path $app 'Start-Outbound.ps1')
