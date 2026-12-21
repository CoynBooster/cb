param(
  [ValidateSet('backend','monitor')][string]$Component,
  [string]$ConfigPath = "$env:LOCALAPPDATA\CoynBooster\runtime.json",
  [string]$SecretPath = "$env:LOCALAPPDATA\CoynBooster\secrets.xml"
)
$ErrorActionPreference = 'Stop'
# Run under the same Windows account that encrypted secrets.xml with DPAPI.
# Never place secret values in task arguments, runtime.json or source files.
$config = Get-Content -LiteralPath $ConfigPath -Raw | ConvertFrom-Json
$secrets = Import-Clixml -LiteralPath $SecretPath
if ($config.CB_PERSONAL_DEMO_ONLY -ne 'true') { throw 'Personal demo-only configuration required.' }
$required = @('CB_PERSONAL_USER_ID','CB_DEMO_LOGIN','CB_DEMO_SERVER','MT5_TERMINAL_PATH','APP_URL','REPOSITORY_PATH','PYTHON_PATH','NODE_PATH')
foreach ($key in $required) { if (-not $config.$key) { throw "Missing non-secret setting: $key" } }
if (-not (Test-Path -LiteralPath $config.MT5_TERMINAL_PATH)) { throw 'MT5 terminal path not found.' }
foreach ($property in $config.PSObject.Properties) { [Environment]::SetEnvironmentVariable($property.Name, [string]$property.Value, 'Process') }
foreach ($key in $secrets.Keys) {
  if ($secrets[$key] -isnot [Security.SecureString]) { throw 'Encrypted secret store contains an invalid value.' }
  $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secrets[$key])
  try { [Environment]::SetEnvironmentVariable($key, [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer), 'Process') }
  finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer) }
}
$env:HOST = '127.0.0.1'
$env:PORT = '5000'
$env:NODE_ENV = 'production'
$env:CB_BOT_WORKER_ENABLED = 'false'
$env:MT5_WORKER_PORT = '8090'
$env:MT5_VPS_BRIDGE_URL = 'http://127.0.0.1:8090'
$env:MT5_TERMINALS_JSON = @{ ([string]$config.CB_PERSONAL_USER_ID) = [string]$config.MT5_TERMINAL_PATH } | ConvertTo-Json -Compress
# Cloud provider precedence and shared Deriv accounts must not hijack this VPS test.
foreach ($name in @('METAAPI_TOKEN','DERIV_REAL_API_TOKEN','DERIV_DEMO_API_TOKEN','DERIV_OWNER_USER_ID')) { Remove-Item "Env:$name" -ErrorAction SilentlyContinue }
Set-Location -LiteralPath $config.REPOSITORY_PATH
if ($Component -eq 'monitor') {
  & $config.PYTHON_PATH 'workers\mt5-monitor\worker.py'
} else {
  & $config.NODE_PATH '--enable-source-maps' 'artifacts\api-server\dist\index.mjs'
}
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
