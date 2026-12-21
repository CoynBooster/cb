$ErrorActionPreference = 'Stop'
$root = Join-Path $env:LOCALAPPDATA 'CoynBoosterOutbound'
try {
  if (-not (Test-Path -LiteralPath (Join-Path $root 'config.json'))) { throw 'Existing worker installation not found. Do not reinstall or enter new credentials here.' }
  Write-Host 'Stop the running worker with Ctrl+C first. Keep MT5 open. Existing website address, account, commission, key and durable state are preserved.'
  Read-Host 'Press Enter after the old worker has stopped'
  $config = Get-Content -LiteralPath (Join-Path $root 'config.json') -Raw | ConvertFrom-Json
  $lockPath = Join-Path $config.STATE_DIRECTORY 'worker.lock'
  $guard = [IO.File]::Open($lockPath, [IO.FileMode]::OpenOrCreate, [IO.FileAccess]::ReadWrite, [IO.FileShare]::None)
  $guard.Close()
  $stage = Join-Path $root 'scan-update-staging'
  if (Test-Path -LiteralPath $stage) { throw 'A previous staging update exists. Stop and request help; do not delete state.' }
  New-Item -ItemType Directory -Path $stage | Out-Null
  Get-ChildItem -LiteralPath (Join-Path $root 'app') -Force | Copy-Item -Destination $stage -Recurse -Force
  $manifest = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'UPDATE-HASHES.json') -Raw | ConvertFrom-Json
  foreach ($property in $manifest.PSObject.Properties) {
    $path = Join-Path $PSScriptRoot $property.Name
    if ((Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash.ToLowerInvariant() -ne $property.Value) { throw 'Package integrity check failed.' }
    Copy-Item -LiteralPath $path -Destination (Join-Path $stage $property.Name) -Force
  }
  $python = Join-Path $root 'venv\Scripts\python.exe'
  & $python -m py_compile (Join-Path $stage 'outbound_worker.py') (Join-Path $stage 'demo_order_adapter.py') (Join-Path $stage 'demo_scalper.py')
  if ($LASTEXITCODE -ne 0) { throw 'Python source validation failed; old installation unchanged.' }
  $backup = Join-Path $root ('app-before-scan-' + (Get-Date -Format 'yyyyMMdd-HHmmss'))
  Move-Item -LiteralPath (Join-Path $root 'app') -Destination $backup
  try { Move-Item -LiteralPath $stage -Destination (Join-Path $root 'app') }
  catch { Move-Item -LiteralPath $backup -Destination (Join-Path $root 'app'); throw }
  Write-Host 'Updated worker. Private settings/key/state unchanged. Original app backed up.' -ForegroundColor Green
  Write-Host 'Next, type YES only if you authorize local demo instructions. Website Start is still separately required; no order starts from this update.'
  & (Join-Path $root 'app\Start-Outbound.ps1') -AllowOneShotDemoOrders
} catch {
  Write-Host ('Update/start stopped: ' + $_.Exception.GetType().Name)
  Write-Host 'No successful start is claimed. Check that the old worker is stopped and package extracted. Do not delete config, key or state. Share redacted error only.'
}
