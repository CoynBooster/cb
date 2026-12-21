# Latest status — read before historical worker setup

This folder now includes a separate demo password-verification operation and local paper/strategy-registry tools. **Read ../../docs/INTEGRATION-IMPLEMENTATION-STATUS.md first.** Current website uses Supabase UUIDs, not the older Clerk identity references below. /verify requires an explicit personal demo binding and distinct MT5_VERIFICATION_TERMINALS_JSON terminals, never active chart monitor directory. Existing /connect remains a legacy monitor path and is not wired as current website multi-account execution. No real trades or universal provisioning implemented. Optional PDF dependencies are in requirements-research.txt; these are not required for the already-running chart EA.

# Windows MT5 monitor — not an execution robot

This worker can authenticate and monitor MT5 accounts once installed on a compatible Windows VPS. It does **not** send orders, implement strategy execution, close positions, or claim to be HFT. The Python tests use a fake terminal; no broker/VPS test has been run.

## Provisioning

1. Use an administered Windows VPS, supported 64-bit Python and the broker's official MT5 installation. Check that the pinned MetaTrader5 Python package has a wheel for that Python version. Do not install an unofficial terminal or package mirror.
2. Create one **distinct portable MT5 installation directory per member**. Never point two member IDs at the same executable/directory. For stronger isolation, use separate Windows identities/VMs and separate worker instances per trust boundary. One process per directory avoids accidental switching, but is not an OS sandbox against a compromised administrator.
3. Restrict terminal directories to the service's Windows account. Enable encrypted storage (for example, BitLocker), restrict backups and interactive login, and use a locked-down service account. MT5 itself may cache account credentials in its terminal directory; the Python application does not write passwords to disk. Memory, OS/terminal storage and the host must be protected too.
4. Create a virtual environment and install `requirements.txt`. The published pinned version was found in the MetaQuotes PyPI listing; installing/running its Windows wheel remains a VPS verification step. Record/review the full resolved dependency set on that host before production.
5. Set `MT5_TERMINALS_JSON` in the worker service environment to a JSON object mapping **actual Clerk member IDs** to **absolute paths to separate terminal executables**. Values are paths, not login credentials. Provisioning is manual; unknown members receive a connection error, not a shared terminal.
6. Set `APP_URL` to the confirmed public HTTPS application origin and `MT5_VPS_BRIDGE_SECRET` to the same strong secret configured in the Node backend. Enter secrets in the Windows service manager or a secure administrator-managed secret store; do not put them in this repository. `MT5_WORKER_PORT` defaults to 8090.
7. Run `python worker.py` under an auto-restarting Windows service. The listener binds only `127.0.0.1`. Put an authenticated HTTPS reverse proxy in front of it; only allow the trusted backend to reach it. The same service secret is checked before each request. Do not expose the loopback HTTP listener through a public firewall rule.
8. Set the backend `MT5_VPS_BRIDGE_URL` to that HTTPS origin. The public browser never receives the worker secret. Set `METAAPI_TOKEN` only if intentionally choosing the alternative cloud path, which takes precedence.

## Protocol

- Authenticated backend `POST /connect` supplies Clerk user ID, exact MT5 login/server/password, selected demo/real mode, requested symbol, and a freshly generated per-member heartbeat token. These fields are never accepted from an unauthenticated public worker request.
- The service starts a dedicated child process for the provisioned member terminal, passes credentials in memory, calls MT5 `initialize` with those explicit values, confirms `account_info.login`, exact server and terminal connection, and compares actual terminal demo/real mode with the user's selection. It verifies that the requested symbol exists.
- Only a confirmed snapshot is returned to the backend. An unknown terminal, unsupported contest account, wrong credentials/server, missing symbol, timeout or incomplete snapshot fails closed. Failed login does not create a fake demo balance.
- The child sends actual snapshots every five seconds to `APP_URL/api/cb/bridge/heartbeat`. Each heartbeat uses its own member-bound token, and re-checks account identity so manually switching terminals cannot leak another member's data. HTTP redirects are not followed with the token.
- Missing heartbeats for 60 seconds mean offline. Network failures retry snapshots, never trading commands. A broker-terminal disconnect stops that process; the member must reconnect to re-authenticate. Automatic password replay/persistent storage is deliberately not implemented.
- Backend `POST /disconnect` stops the member process. The backend also revokes its heartbeat token, so delayed snapshots are rejected even if the Windows service cannot be reached. Terminal processes can remain open on Windows after Python shuts down; the service administrator is responsible for terminal logout/OS lifecycle and protected cached credentials.
- There is **no `/trade` endpoint**, no `order_send`, and no consumption of legacy `botRunning` or `pendingCommand` fields. Do not enable the legacy EA alongside this monitor.

## Demo acceptance before release

Use a demo account only. Verify correct/wrong password, real-vs-demo mismatch, exact server, unknown/custom symbol, unprovisioned member, duplicate terminal mapping, isolation of two members, concurrent reconnects, backend downtime, invalid/revoked token, manual terminal account switching, process restart, and stale-state presentation. Compare every balance, equity, margin, position ticket, SL/TP and closing-deal figure against the actual broker terminal.

History covers closing deals in the last 30 days; only 200 are displayed. Net closing-deal profit includes the returned profit, swap, commission and fee. Entry-deal costs and partially closed positions need further reconciliation for lifetime/strategy reporting.

The next execution implementation must use a durable authenticated command ledger, idempotent broker IDs, pre-trade risk checks, correct tick/volume precision, verified broker-side SL/TP and order reconciliation. The monitor passing tests must never be described as those execution tests passing.

## Tests (no Windows terminal needed)

```
python -m unittest discover -s workers/mt5-monitor -v
```

Official MT5 contract: https://www.mql5.com/en/docs/python_metatrader5/mt5initialize_py
Package: https://pypi.org/project/metatrader5/
