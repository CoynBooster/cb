# Checkpoint B evidence — not yet accepted against a provider account

Source baseline main08161cf. No API keys available in this environment; no credential values inspected or requested in chat. No provider login/stream, broker trade, provisioning, subscription, hosting deployment or VPS operation performed.

## Local evidence

- 39new Tickwire observer tests pass. FixtureHTTP+stream sync/warmup/bothsymbolticks, identity+demo restrictions, read-only-routeallowlist, no-keyURLs, retryheaders/weightedlimits, replay/gaps/resume+sessionId, candleUTCboundaries/firstpartialbar/existinggaps, nofakequota/latency, safehealthlogging. Actual **loopback** WebSocket15 handshake/subscription/sync and cross-hostredirectrefusal tested; this is NOT Tickwire/Exness connectivity.
- Existing TypeScript safety suite145/145 pass.
- Existing Windows worker discovery128run,127pass,1skip (existing optional dependency); no oldworker source modified.
- Frozen workspace install/full typecheck+build pass. pipcheck for isolated observer dependencies passes.
- Existing built-routing runtime smoke passes (authenticatedAPI401boundaries, VPSmissingkey401, brandingassets/SSRmetadata).
- Optional `node tests/interactive-preview.mjs` FAILS at line22: expects literal `COYN BOOSTER BOT:` while the unchanged baseline MemberWorkspace renders the newer separate BOT OFF/ON indicator. No `artifacts/` or `tests/` runtime/source changes exist in this diff. This test/render mismatch predates this checkpoint; left unchanged to preserve approved UI. Do not claim allchecks green or browserverification. No previewbrowser, ownerimpersonation or authbypass used.

## Actual provider checks — all PENDING

- Tickwire trialexpiry/entitlements and exactaccountpermissions (publicdocumentation reviewed only).
- Bound Exness MT5 DEMO account identity/type/server and provider-health.
- Exact XAUUSD/BTCUSDnames/specs and each livefeed (oneaccountmustofferboth).
- Providerframecontract, resumereplay/fullsync, candlehistory+tickbarcomparison and observedusageheaders.
- Runtimehost support/restarts/secrets/permissions and persistentenginecostapproval.

## How to complete this checkpoint

Owner selects an existing approved Python host or explicitly approves a new always-on service's costs. Enter the read-only key and binding directly in hostenvironment as documented in workers/tickwire/environment.example, never in chat/commandargs/Git. Run isolated observer default600seconds. Confirm both symbols, identity, timestamps/candles and requestcounts from sanitized logs, then test controlleddisconnect/resync. Missingmarket/permission/history is a BLOCKED evidence row, not invented data. Keep old Windows/RDPsetup intact; no new Windows install required. Do not stop existing protection on an open trade without a separate management plan.

Only AFTER authentic read-only acceptance, report results and request checkpointB approval before implementing/enabling trade-capable Tickwire execution. Account-bound server mapping, durableledger/lease, trade limiter, SLTP/close/reconcile/persistentstrategyadaptation, adminmetrics and retirement remain open tasks in MIGRATION.md. No automatic shadow-to-livepromotion.
