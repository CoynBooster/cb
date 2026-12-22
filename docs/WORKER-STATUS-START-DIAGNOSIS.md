# Worker offline / Start blocked: focused diagnostic repair

Based on main6b8a672 (merged single-page UI). Owner reported CONNECTED/STOPPED header plus offline worker/feed and `Existing execution requires reconciliation, or maintenance is active.` No direct access to Render private DB/session or Windows desktop was available; the ACTUAL current worker error, records and maintenance setting were NOT observed. Do not state which blocker exists until the owner sees the explicit result.

## Causes found in code

1. Member page treats either chart monitor or execution worker as connected, conflating account-view telemetry with order authority. Labels now explicitly distinguish MONITOR ONLY, WORKER CONNECTED, CHECKING, STATUS UNAVAILABLE, WORKER OFFLINE and MT5 DISCONNECTED. Saved account stays intact. A failed fetch no longer clears the saved worker record or silently reports a terminal offline. The header doesn't promise the worker can trade from a chart snapshot.
2. Browser uses phone wall-clock for worker freshness; clock skew can falsely report offline. GET now returns serverTimeMs. Browser uses that plus elapsed monotonic performance time from request start (conservatively including roundtrip); stale reports still expire. Overlapping refresh calls prevented; later successful refresh recovers status without resetting anything. This corrects a possible false-offline source, NOT evidence the owner's clock was wrong or server/MT5 is currently online.
3. Generic session Start blocker conflates queued/delivered instructions, UNKNOWN outcome, prior ACKNOWLEDGED order and maintenance. Existing server gate now uses the SAME owner-scoped full-history query, with stable error code/reason and safe command/order/deal references. GET returns this blocker too (including orders older than latest20 rows), so user can see it before trying Start. No records/caps are removed; UI shows details on SAME page.
4. Connect/Refresh uses its newly returned worker snapshot rather than the old React closure. It no longer claims both MT5 worker and account monitor are online when only chart data is available. Bot copy describes bounded scanning, not unsupported continuous autonomous execution.

## Status meanings / owner recovery

- STATUS UNAVAILABLE / HTTP403: website request/auth/role problem. This personal rollout uses owner API, not every-member execution. Do not grant privileges or request passwords to hide a failed call.
- WORKER OFFLINE: server has no fresh report. Check existing installed worker window and its last error; keep MT5/worker running in the existing Windows user's session. Website refresh cannot start a process or keep Windows/Render/network alive. Don't promise always-online from this UI fix. No forced trades or auto-rearm on reconnect.
- MT5 DISCONNECTED: recent worker heartbeat but terminal/account not connected. Need actual local terminal result, not a token replacement.
- MAINTENANCE: administrator must review global setting. We do NOT turn it off automatically.
- PENDING_INSTRUCTION: queued/delivered work. Wait for worker result. Existing Stop cancels only not-yet-delivered queued work; never claim it cancels delivered/in-flight order or flattens positions.
- UNCERTAIN_EXECUTION: compare returned reference/order/deal with actual MT5 positions AND history, local intents/commands and server command under controlled operator review. Do not retry, delete journal, reset key or clear UNKNOWN automatically.
- ONE_SHOT_COMPLETE: prior broker acknowledgement. Current version deliberately caps initial demo execution at one confirmed entry, even if position later closed. A complete repeated-trading/reconciliation engine is still needed. Closing MT5 trade/restarting/signing out does NOT erase this. This repair does not lift limit or mark old record reconciled.

No new download/install/token/key, SQL migration, Windows command or DB write is needed for this diagnostic patch. Owner must merge/deploy the website on Render before new messages appear. Installed worker9's NameError fix still needs to be installed if absent; this repair does not inspect installed code or claim its previous failures resolved.

## Implementation and evidence

New shared `vps-start-status.ts` computes a fixed safe message from stored state; `vps-health.ts` adds browser monotonic freshness. Both member and standalone scalping panels use these diagnostics. Auth/identity/expiry/risk/order caps stay enforced. GET uses scoped queries, does not expose worker key/hash, and cannot clear anything. Start returns409 on each blocked scenario without SQL mutation.

Tests cover opposite two-hour phone clock offsets, elapsed stale-data expiry, offline vs MT5 disconnected vs HTTP failure, distinct blockers, no writes on rejected Start, full-history GET and safe owner scoping. Existing scan scheduling tests still exercise Stop/restart/unknown/order caps. Actual signed-in UI/private Render DB and Windows availability require external acceptance; repo docs have no seeded legitimate owner session. No auth bypass/impersonation created. Browser verification blocked by that role requirement and Vercel account-blocked deployment (if returned for this head); Render tools unavailable. Build/smoke not a substitute.

No worker/adapter/strategy/MQ5/state/credentials/payment/model changes or demo orders. No claim of final robot, profitability, all-member trading or remote installation. No direct production release. 118 TypeScript tests PASS, full workspace typechecks/build PASS, built-server auth/routing/assets and isolated-preview SSR smoke PASS; 68 fake-terminal/worker Python tests PASS, not broker evidence. The existing showcase smoke had stale pre-redesign headings (Development preview / Your trading at a glance) already absent from current main; assertions now check actual Layout preview / COYN BOOSTER BOT / CHECKING WORKER labels. All showcase authentication/trading endpoint503 assertions remain unchanged. See PR for exact source head.
