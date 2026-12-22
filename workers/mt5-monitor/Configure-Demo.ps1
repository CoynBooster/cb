# Explicit non-secret demo-test settings. Run with old worker STOPPED.
$ErrorActionPreference = 'Stop'
$root = Join-Path $env:LOCALAPPDATA 'CoynBoosterOutbound'
$configFile = Join-Path $root 'config.json'
$config = Get-Content -LiteralPath $configFile -Raw | ConvertFrom-Json
$guard = [IO.File]::Open((Join-Path $config.STATE_DIRECTORY 'worker.lock'),[IO.FileMode]::OpenOrCreate,[IO.FileAccess]::ReadWrite,[IO.FileShare]::None)
try {
  Write-Host 'DEMO testing only. No keys/passwords requested. Settings do NOT place an order.'
  Write-Host 'Default risk remains 0.25%; absolute demo test cap is 2%. Daily/weekly/drawdown limits remain.'
  $text = Read-Host 'Risk percent per demo trade, e.g. 0.5 or 1 (blank keeps current)'
  $risk = if ($null -ne $config.DEMO_RISK_PERCENT) { [double]$config.DEMO_RISK_PERCENT } else { 0.25 }
  if ($text) { $risk = [double]::Parse($text,[Globalization.CultureInfo]::InvariantCulture) }
  if ([double]::IsNaN($risk) -or [double]::IsInfinity($risk) -or $risk -lt 0.05 -or $risk -gt 2) { throw 'Invalid demo risk: 0.05 to 2 only.' }
  $fixedText = Read-Host 'Fixed demo lots, e.g. 0.01 (blank = automatic risk-sized volume)'
  $fixed = $null
  if ($fixedText) {
    $fixed = [double]::Parse($fixedText,[Globalization.CultureInfo]::InvariantCulture)
    if ([double]::IsNaN($fixed) -or [double]::IsInfinity($fixed) -or $fixed -lt 0.01 -or $fixed -gt 1) { throw 'Invalid fixed size: 0.01 to 1 or blank.' }
  }
  $repeat = (Read-Host 'Allow repeated DEMO entries after verified closures? Type YES, otherwise remains OFF') -ceq 'YES'
  Write-Host "Proposed: risk budget $risk percent of equity; fixed lots $fixed (blank automatic); repeat $repeat."
  Write-Host 'Loss may exceed estimated SL risk on gaps/slippage. Fixed lot is rejected if costs/SL exceed this budget. No guaranteed trade/profit. Existing strategy not proven profitable.'
  $consent = Read-Host 'Type ACCEPT DEMO SETTINGS to save; anything else cancels without change'
  if ($consent -cne 'ACCEPT DEMO SETTINGS') { throw 'Cancelled; settings unchanged.' }
  Copy-Item -LiteralPath $configFile -Destination (Join-Path $root ('config-before-demo-' + [guid]::NewGuid().ToString('N') + '.json'))
  $config | Add-Member -NotePropertyName DEMO_RISK_PERCENT -NotePropertyValue $risk -Force
  $config | Add-Member -NotePropertyName DEMO_FIXED_LOTS -NotePropertyValue $fixed -Force
  $config | Add-Member -NotePropertyName DEMO_HIGH_RISK_ACCEPTED -NotePropertyValue ($risk -gt 0.5) -Force
  $config | Add-Member -NotePropertyName DEMO_REPEAT_ENABLED -NotePropertyValue $repeat -Force
  $next = Join-Path $root ('config-demo-' + [guid]::NewGuid().ToString('N') + '.json')
  $config | ConvertTo-Json -Depth 20 | Set-Content -LiteralPath $next -Encoding UTF8
  Move-Item -LiteralPath $next -Destination $configFile -Force
  Write-Host 'Demo settings saved after explicit acceptance. Existing key/account/host/commission/journals preserved.'
} finally { $guard.Close() }
