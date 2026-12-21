param([switch]$AllowOneShotDemoOrders)
$ErrorActionPreference = 'Stop'
$root = Join-Path $env:LOCALAPPDATA 'CoynBoosterOutbound'
$secret = Import-Clixml -LiteralPath (Join-Path $root 'worker-secret.xml')
if ($secret -isnot [Security.SecureString]) { throw 'Invalid encrypted worker credential store.' }
$pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
try {
  $env:CB_VPS_WORKER_TOKEN = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer)
  if ($env:CB_VPS_WORKER_TOKEN -notmatch '^cbvps_[a-f0-9]{64}$') { throw 'Dedicated worker credential format is invalid. Chart tokens are not interchangeable.' }
  $python = Join-Path $root 'venv\Scripts\python.exe'
  $worker = Join-Path $root 'app\outbound_worker.py'
  $config = Join-Path $root 'config.json'
  if ($AllowOneShotDemoOrders) { & $python $worker --config $config --allow-demo-orders }
  else { & $python $worker --config $config }
  if ($LASTEXITCODE -ne 0) { throw 'Worker stopped with an error. Review the redacted status; never share secrets.' }
} finally {
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)
  Remove-Item Env:CB_VPS_WORKER_TOKEN -ErrorAction SilentlyContinue
}
