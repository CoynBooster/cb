# Optional recovery at interactive Windows logon. NEVER auto-enables order sending.
$ErrorActionPreference = 'Stop'
$root = Join-Path $env:LOCALAPPDATA 'CoynBoosterOutbound'
$start = Join-Path $root 'app\Start-Outbound.ps1'
if (-not (Test-Path -LiteralPath $start)) { throw 'Run the installer first.' }
$user = [Security.Principal.WindowsIdentity]::GetCurrent().Name
$action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument ('-NoProfile -ExecutionPolicy Bypass -File "' + $start + '"') -WorkingDirectory (Join-Path $root 'app')
$trigger = New-ScheduledTaskTrigger -AtLogOn -User $user
$settings = New-ScheduledTaskSettingsSet -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew
$principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
Register-ScheduledTask -TaskName 'CoynBooster-Outbound-Demo-ReadOnly' -Action $action -Trigger $trigger -Settings $settings -Principal $principal -Description 'Outbound-only MT5 demo monitoring. Read-only startup; no automatic order activation.' -Force | Out-Null
Write-Host 'At-logon read-only task registered. No reboot or desktop auto-login configured. No trade was placed.'
