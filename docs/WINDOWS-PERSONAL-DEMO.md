# Windows Server 2025 — one personal Exness MT5 demo

## Status: prepared, not remotely installed

This session cannot connect through RDP or administer the Windows host. Do not send an administrator password. These files and instructions prepare the existing repository; they do not establish that any software is installed on your VPS.

The Python worker is **monitoring-only**. It reports actual account/position/history snapshots; it cannot place, close or manage orders. No AI analysis, demo execution, broker-side SL/TP modification or remote emergency-stop test has succeeded. The website Start control must stay disabled. Implementing the execution ledger/strategy-to-MT5 layer remains work, not a configuration toggle.

Use only `replit-backup/2026-12-21-coyn-booster-latest`. Preserve current Exness signed API integration. This setup does not use MetaApi or Deriv tokens and does not provision additional accounts.

## What runs where

| Host | Required component |
| --- | --- |
| Vercel | `artifacts/coyn-booster`: actual authenticated TanStack app, not the isolated showcase mode |
| Windows VPS | Exness MT5 terminal in a writable dedicated portable directory |
| Windows VPS | `workers/mt5-monitor/worker.py` using its Python virtual environment; binds 127.0.0.1:8090 |
| Windows VPS | Existing Express backend `artifacts/api-server/dist/index.mjs`; binds 127.0.0.1:5000 through the personal launcher |
| Windows VPS | HTTPS reverse proxy (Caddy), exposing ONLY the backend at a confirmed API hostname |
| Hosted PostgreSQL | Existing Drizzle account/session tables; reviewed migrations and grants required. Do not open a new public PostgreSQL port on Windows. |

Flow: browser -> same-origin Vercel `/api/cb/*` -> HTTPS VPS backend -> **loopback** monitor -> MT5. Snapshots return via `APP_URL/api/cb/bridge/heartbeat`, forwarded by Vercel to the backend. The worker port is never public. The website and backend must use the same configured Clerk application.

The added personal worker profile requires exactly one provisioned Clerk ID/login/server and rejects other identities or a selected Real mode before starting MT5. The existing terminal verification also rejects a real terminal when Demo was requested. This is a single-account deployment constraint, not new multi-user infrastructure. Existing backend auth still applies.

## 1. Secure Windows first

- Connect using the provider's Remote Desktop instructions. Install Windows updates and reboot before setup. Keep Defender and Windows Firewall enabled.
- Use a dedicated Windows standard user for Coyn Booster after administrator-led installation. Restrict its source/config/terminal directories to that user, SYSTEM and the necessary administrator. Do not run the application permanently as Administrator.
- Restrict provider firewall and Windows RDP inbound access to your own trusted admin IP/VPN. Do not publish TCP 3389 to the whole internet. Keep a tested provider console recovery path before changing RDP rules.
- Enable appropriate disk encryption/backups with the VPS provider. DPAPI protects application secrets at rest but does not protect a compromised Windows session, administrator access, process memory or all MT5-managed credential caches.
- Keep MT5 Algo Trading disabled during monitoring setup. Do not attach an existing EA or enable the old downloaded bridge EA alongside this Python monitor.

## 2. Install the software locally on Windows

Obtain software only from official sources:

- Node.js **24.x** 64-bit, matching repository engines; Git for Windows if you use a local Git checkout.
- A currently security-maintained 64-bit CPython version with a wheel for the pinned MetaTrader5 package. Test a supported 3.12/3.13 interpreter with `py -0p`; do not install an old patch release just because an example uses the minor version. If the pinned package has no compatible Windows wheel, stop and choose a compatible supported interpreter. Do not bypass it with an unofficial wheel.
- Exness MT5 from https://www.exness.com/metatrader-5/ . Install a dedicated terminal at `C:\CoynBooster\MT5-Demo` (adjust if installer chooses another path). Use the official terminal and confirm the actual `terminal64.exe` path.
- Caddy's official Windows binary from https://caddyserver.com/docs/install ; verify its download/signature as documented. Put the executable at `C:\CoynBooster\bin\caddy.exe`.

Extract the delivered **source ZIP** so `package.json` is at `C:\CoynBooster\source\package.json`. A Git checkout of the named branch alone does not include unpublished local commits; use the delivered source or apply the delivered patches first.

From a PowerShell console under your dedicated Windows user:

```powershell
Set-Location C:\CoynBooster\source
node --version
npm install --global pnpm@12.29.0
pnpm install --frozen-lockfile
pnpm --filter @workspace/api-server run build
py -0p
# Choose the supported installed interpreter whose wheel compatibility you checked:
py -3.12 -m venv .venv-mt5
.\.venv-mt5\Scripts\python.exe -m pip install --upgrade pip
.\.venv-mt5\Scripts\python.exe -m pip install -r workers\mt5-monitor\requirements.txt
.\.venv-mt5\Scripts\python.exe -c "import MetaTrader5; print(MetaTrader5.__version__)"
.\.venv-mt5\Scripts\python.exe -m unittest discover -s workers\mt5-monitor -v
```

The package has not been installed/tested on your actual Windows host by this session. Review registry/package errors rather than changing authentication or downloading alternate binaries blindly.

Open the dedicated terminal yourself, confirm it can reach your **demo** account's exact Exness server, then close it before the controlled connection test. Never infer Demo from the word `Trial` in a server name. Keep broker credentials out of scripts and the source repository. The app submits them via its authenticated HTTPS connection; the worker keeps them only for initialization in memory. MT5 itself may cache credentials, so protect the terminal directory too.

## 3. Prepare non-secret runtime configuration

```powershell
$dir = Join-Path $env:LOCALAPPDATA CoynBooster
New-Item -ItemType Directory -Force $dir | Out-Null
Copy-Item .\workers\mt5-monitor\runtime.example.json (Join-Path $dir runtime.json)
notepad (Join-Path $dir runtime.json)
```

Edit only these values in that local file:

- `CB_PERSONAL_USER_ID`: your actual Clerk user ID, not your email and not a Vercel user ID.
- `CB_DEMO_LOGIN`: your one demo MT5 login number, stored as a string.
- `CB_DEMO_SERVER`: exact Exness demo server copied from your account details; no guessed names.
- `MT5_TERMINAL_PATH`, `REPOSITORY_PATH`, `PYTHON_PATH`, `NODE_PATH`: actual installed absolute paths.
- `APP_URL`: final public website HTTPS origin. The proposed value is `https://coynbooster.site`, but it must resolve to the **working authenticated app**, not a 404 or the showcase.

Do not add passwords, API keys or a database URL to `runtime.json`. The launch script forces `CB_BOT_WORKER_ENABLED=false`, uses the local worker, and removes inherited MetaApi/Deriv tokens from its child process to avoid selecting the wrong account/provider.

## 4. Secrets: local encrypted store, never send values to the agent

First revoke/rotate any private keys, signing keys or tokens already pasted in chat/files. Reusing them in Vercel does not make the exposure safe. Do not send replacements here.

Under the **same Windows user** that will run the tasks, enter replacements locally in PowerShell's concealed prompts. Do not use PowerShell transcription, screenshots or clipboard logging while configuring them. This creates Windows DPAPI-encrypted SecureStrings, bound to this user and computer. It is not a portable backup and will not work under another task account.

```powershell
$vault = @{}
foreach ($name in @('CLERK_SECRET_KEY','CLERK_PUBLISHABLE_KEY','DATABASE_URL','MT5_VPS_BRIDGE_SECRET')) {
    $vault[$name] = Read-Host "Enter replacement $name locally" -AsSecureString
}
$vault | Export-Clixml (Join-Path $env:LOCALAPPDATA 'CoynBooster\secrets.xml')
Remove-Variable vault
```

Use a newly generated strong worker secret of at least 32 characters. Since backend and monitor run under the same launcher/vault, both receive the same secret without putting it in Vercel or in task arguments. Store only needed server keys here. Exness Open API variables can be added separately using the same local concealed-prompt/DPAPI process if you want that existing integration; its account-specific Gateway URL is also required. It is separate from your MT5 demo password.

Do NOT save the MT5 password in this vault: reconnect through the authenticated app when needed. Do not include `METAAPI_TOKEN`, `DERIV_REAL_API_TOKEN` or `DERIV_DEMO_API_TOKEN` in this personal worker vault. Do not copy entire `env.txt` into an environment settings import.

[Microsoft documents the Windows-only DPAPI behavior of Export-Clixml](https://learn.microsoft.com/en-us/powershell/module/microsoft.powershell.utility/export-clixml).

## 5. Start privately first; install automatic logon tasks second

Two local terminals under the same Windows account:

```powershell
# Console 1
Set-Location C:\CoynBooster\source
.\workers\mt5-monitor\Start-Personal.ps1 -Component monitor
# Console 2
Set-Location C:\CoynBooster\source
.\workers\mt5-monitor\Start-Personal.ps1 -Component backend
```

Check listeners from another PowerShell window:

```powershell
Get-NetTCPConnection -State Listen | Where-Object LocalPort -in 5000,8090 | Select-Object LocalAddress,LocalPort
```

Both must be on **127.0.0.1**, not 0.0.0.0 or the public IP. No real credentials are needed for this listener check. A running process is not a verified broker connection.

After the manual runs work, stop those console processes, then register tasks:

```powershell
.\workers\mt5-monitor\Register-PersonalTasks.ps1 -LauncherPath C:\CoynBooster\source\workers\mt5-monitor\Start-Personal.ps1
Start-ScheduledTask -TaskName CoynBooster-monitor
Start-ScheduledTask -TaskName CoynBooster-backend
Get-ScheduledTaskInfo -TaskName CoynBooster-monitor
Get-ScheduledTaskInfo -TaskName CoynBooster-backend
```

The helper **does not start tasks automatically during registration**, overwrite existing tasks, store login passwords or install Windows services. It uses a limited interactive token and starts at **Windows logon**, with up to 20 restart attempts one minute apart if the launcher exits in error. MT5 GUI behavior in Session 0 is not validated, so no false promise of a pre-logon Windows service is made.

Disconnecting RDP is different from signing out. A reboot/sign-out may end the terminal session. Do not enable unattended auto-login to solve this by storing a Windows password. Sign in after a reboot, confirm task status, and re-authenticate the demo account through the app. There is no automatic trading reactivation.

Network heartbeat failures retry every five seconds; stale snapshots become offline after 60 seconds. A terminal identity/connection failure stops that child monitor. Restarting the parent does not restore a broker connection or replay orders. Reconnect manually. Worker backoff for broker authentication and unattended credential storage are intentionally not introduced.

## 6. HTTPS, DNS and firewall

Choose and verify ownership of an API subdomain, for example **api.coynbooster.site**. This is a proposed hostname, not an already-created record. Its A record must point to the VPS public IP you supplied. Keep the root website domain on Vercel. Do not point the root domain to Windows by accident. This preparation does not modify DNS.

Once DNS resolves correctly and you have reviewed exposure of the authenticated backend, use a Caddyfile with ONLY:

```caddyfile
api.coynbooster.site {
    reverse_proxy 127.0.0.1:5000
}
```

Create that non-secret file at `C:\CoynBooster\Caddyfile`. Validate/start in the foreground first:

```powershell
C:\CoynBooster\bin\caddy.exe validate --config C:\CoynBooster\Caddyfile --adapter caddyfile
C:\CoynBooster\bin\caddy.exe run --config C:\CoynBooster\Caddyfile --adapter caddyfile
```

Follow Caddy's official Windows service guidance for a persistent HTTPS proxy after a successful certificate test. Do not register `caddy.exe` directly as a Windows service unless using its documented service-wrapper method. Configure service restart and preserve Caddy's certificate storage under its service identity.

Firewall requirements (provider AND Windows):

- Inbound TCP **443** to the HTTPS proxy. Inbound TCP **80** if using HTTP ACME validation/redirects. Never expose a plaintext backend route on port 80.
- Inbound RDP only from your trusted admin network; maintain provider console recovery.
- **No inbound public 5000, 8090, 5432**. No port-forward of the worker. Do not disable Windows Firewall.
- Outbound HTTPS/DNS/time synchronization for dependencies, Clerk, PostgreSQL provider, app heartbeat and certificate renewal; allow MT5's broker connectivity according to the broker's actual endpoint requirements. Do not invent a universal MT5 port rule.
- Avoid unrestricted custom firewall changes from copied commands. Review current provider security groups/firewall rules before adding Windows rules, and verify from an independent network that 5000/8090 remain closed.

HTTPS is mandatory between Vercel and VPS. Do not set BACKEND_API_URL to a raw public HTTP IP. Source-IP allowlisting is only appropriate if a stable Vercel egress address is actually provisioned; do not guess one.

## 7. Vercel variables — what the inspection really showed

Project `cb-yfyn` now has most pasted-name variables saved for **Production only**. The browser publishable key also targets Preview. Presence is not validation, and no value was tested or copied. Never put a secret key in a VITE_ variable.

Required website configuration:

| Name | Purpose |
| --- | --- |
| `APP_URL` | Working canonical website origin |
| `BACKEND_API_URL` | Verified HTTPS VPS backend origin, e.g. https://api.coynbooster.site after DNS/TLS setup |
| `CLERK_SECRET_KEY` | Matching rotated Clerk server key for SSR |
| `VITE_CLERK_PUBLISHABLE_KEY` | Matching public Clerk browser key, applied at build time |
| `CLERK_PUBLISHABLE_KEY` | Same application's public key where the SSR/backend configuration expects it |

No VPS worker secret or broker password belongs in a public VITE_ variable. Database/worker credentials must also exist on the actual backend host; setting them only in Vercel does not configure Windows.

For a genuine authenticated staging test, set appropriate distinct demo/test values in **Preview** yourself, not just Production. Existing deployments retain their old environment values; a **new build/deployment** is required, especially for VITE_ build variables. The current prebuilt showcase intentionally blocks APIs and does not become authenticated just because a key was added later. Do not promote the showcase as the functioning member application.

The local AI base URL `localhost:1106` in the supplied file is a development sidecar address, not a hosted AI endpoint available on Vercel or this VPS. The dummy key is not provider authentication. A real configured provider/service is still required before AI analysis can be verified.

The current domain diagnostic reports healthy Vercel DNS and certificate issuance but **HTTP 404 NOT_FOUND** for the root site. Fixing its deployment/routing is a separate release step before using that root as the worker heartbeat destination. Do not send heartbeats into the showcase or a 404.

## 8. Acceptance checklist — do not skip

**Without broker credentials:** install/build dependencies, run tests, inspect private listener bindings, verify HTTPS certificate, confirm unauthorized API/worker calls are rejected, confirm real/other-login requests fail personal binding, confirm Start is disabled. Do not show token values in test logs.

**With your one demo account, entered by you in the authenticated website:** verify correct and incorrect password, exact server, actual demo account mode, symbol existence, and the reported login's masked identity. Compare balance/equity/free margin/positions/history/SL/TP with MT5. History is closing deals from the provider window, not proven lifetime strategy P&L. Disconnect/reconnect and confirm token revocation/offline behavior. Reboot/log back in and verify no trading activates automatically.

**Not implemented/verified:** AI-to-MT5 execution, entry orders, broker-side SL/TP submission, trailing stops, active risk enforcement, order-event acknowledgments, latency/slippage, kill switch. Read-only snapshots may show existing SL/TP, but that does not prove the application set or manages them. No real-money trading is allowed.

## Local changes and tests

This iteration adds one-person/demo binding, a strict same-host loopback worker-origin exception, configurable backend listener binding, a DPAPI-consuming launcher, at-logon task registration, non-secret runtime template and this runbook. No Exness API signing code is changed. No external VPS, DNS, firewall, Windows task, database or Vercel setting is configured by these local files alone.

Python tests use a fake terminal. TypeScript tests check worker-origin validation. PowerShell scripts require Windows acceptance testing; no Windows PowerShell interpreter/MT5 terminal is available in the sandbox. Review these scripts before running them.
