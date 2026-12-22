# Tickwire read-only checkpoint — NOT the trading engine

This separate Linux/Windows-compatible observer verifies ONE already connected Exness MT5 DEMO account and TWO exact symbols, gold then bitcoin. No MT5/Python Windows connector, no custom MQ5, no database credentials, no mutation routes. Existing Windows app/key/config/journals/site remain untouched.

**It cannot Start, place, modify or close any trade. Do not replace your old worker with it.** This increment does not resolve legacy UNKNOWN exposure. No broker or trial was accessed in development. Owner approval is needed after authentic read-only acceptance before order-capable work.

## Prerequisites (one grouped action, no secret in chat)

1. Account already connected in the owner's Tickwire dashboard; confirm exact demo login/server and both symbols. Trial includes ONEaccount; never create another/upgrade automatically. Use a **read-only API key `tw_ro_`**, not `tw_live_`/agent/MCP/existing cbvps_ key. The observer intentionally refuses trade-capable keys. Creation source: https://tickwire.io/docs/authentication/
2. Decide an existing approved execution host for the observation process. Recommended migration target is always-on Linux Python3.11+, not a Windows desktop. No hosting purchased here. Free Render isn't assumed reliable unattended hosting.
3. On chosen host, enter `environment.example` names through its private secret settings. API key secret; accountID is Tickwire's ID, expectedlogin is MT5 number. Never send values in chat. No `VITE_` token; no .env inGit; no databasecredentials required. Do not move the website/domain/Supabase or change active worker variables.

## Start commands (operator/developer, not a required VPS reinstall)

From repository root in an isolated environment:

```sh
python -m pip install -r workers/tickwire/requirements.txt
python workers/tickwire/observer.py
```

The default run is ten minutes OF OBSERVATION, not a delay or trading session. Optional30..86400seconds `CB_TICKWIRE_OBSERVE_SECONDS`. Reports every15seconds. Keyboardinterrupt stops observer; no old process or account changes. Don't auto-deploy a paid service. Dependencies isolated from original Windows worker. Credentials must come from hostenvironment, not commandline/pasted literal or Git files.

## Report meaning

- `ordersEnabled:false`, `mode:READ_ONLY`: hardcoded capability, not a dashboard toggle.
- `websocketConnected`: upgrade succeeded; not proof of account sync.
- `synchronized`/`accountVerifiedDemo`: identitychecked streammirror; not an executiontest.
- `brokerConnected`: streaming broker status; absence remains false/unknown.
- Per-symbol lasttickage, `liveBidAsk` (<=2s), closedM1/M5counts, lastclosedUTCepoch, M1gaps. A symbol can be stale while other one moves; goldweekend isn't labelledlive because BTCticksarrive.
- Providerclosedcandles are canonical. Diagnostic tick-built BID candles omit first partialbucket, reset across disconnects, use UTCboundaries and never invent gaps. Nullbid/ask ticks aren't an actionable quote. No chart prices or broker-local strings treated as UTC. Need actual providerbar comparison before strategyuse. Periodstart timestamps are open times.
- Position/pendingorder counts from streamed mirror; stalecounts are null after disconnect. No records/financial identifiers printed.
- Requests/weightedattempts/reconnects/ratelimitresponses are actualprocessmetrics. LastRateLimit headers are actual numericresponseheaders, not creditsremaining. No orderlatency available; null is intentional.
- `lastError`: fixed safe code only. No providerrawerrors, requestrepr, credentials or accountname. Diagnostic data may still be private—redact before sharing.

Authentication/accountdenial halts; don't rotate blindly or change demo validation. Gap/drop warning invalidates partial state and forcesfullsync; normaldisconnect resumes with sessionId+lastSeq, rewarmscandles once. No frame60s triggers reconnect. Upstream429 respects Retry-After plusjitter. No steadyRESTpoll while sockethealthy. SDK-shaped mockframes are only tests, not authenticproviderresponses.

All state/cursors are IN MEMORY for this checkpoint. Coldrestart FULLSYNCS. No permanentjournal, ownerUUIDmapping, distributedlease or dashboardintegration yet. Never use it as an executionowner or route publicrequests to its key.

## Developer checks

```sh
python -m unittest discover -s workers/tickwire -v
```

Tests use fixtures/mockHTTP/WS; no accountcredentials or brokerorders. Detailed plan/results/remaining tasks: `docs/tickwire/MIGRATION.md`.

## Rollback

Stop this independent observer. It changes nothing in current Windows worker/website/database. Before any later trading cutover, explicitly stop old order/trailingcontrollers, preserve original journals and reconcile all exposure. Never twoorderengines/account; no autounlock or blindfailover.
