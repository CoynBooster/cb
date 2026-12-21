param([string]$LauncherPath)
$ErrorActionPreference = 'Stop'
if (-not $LauncherPath -or -not (Test-Path -LiteralPath $LauncherPath)) { throw 'Provide the full path to Start-Personal.ps1.' }
$identity = [Security.Principal.WindowsIdentity]::GetCurrent().Name
# Interactive token is intentional: MT5 is a GUI terminal, not a validated
# Session-0 service. Starts at logon, not unattended before Windows logon.
$principal = New-ScheduledTaskPrincipal -UserId $identity -LogonType Interactive -RunLevel Limited
$trigger = New-ScheduledTaskTrigger -AtLogOn -User $identity
$settings = New-ScheduledTaskSettingsSet -RestartCount 20 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew -StartWhenAvailable
foreach ($component in @('backend','monitor')) {
  $name = "CoynBooster-$component"
  if (Get-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue) { throw "Task $name already exists. Review it manually before replacing it." }
  $arguments = '-NoProfile -NonInteractive -File "' + (Resolve-Path $LauncherPath).Path + '" -Component ' + $component
  $action = New-ScheduledTaskAction -Execute "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" -Argument $arguments
  Register-ScheduledTask -TaskName $name -Action $action -Trigger $trigger -Settings $settings -Principal $principal -Description 'Personal demo monitoring only; no autonomous trade activation.' | Out-Null
}
Write-Host 'Registered backend and monitor tasks at logon. Tasks were not started. No passwords stored in task arguments.'
