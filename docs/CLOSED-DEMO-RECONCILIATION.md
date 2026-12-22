# Connected account UX and explicit closed-demo reconciliation

## Scope: what this changes and what it does not

Owner wants saved account summary, Switch account, Start/Stop instead of toggle, automatic sizing, and old closed demo test no longer blocking forever. This update implements **read-only broker-history reconciliation of KNOWN acknowledged full demo fills**, retaining audit records and requiring a NEW manual Start after successful closure verification. It is NOT unbounded repeated automation, HFT, universal broker provisioning, a password service installation, profitable strategy selection or a guarantee of entry within60s.

Existing scan session still runs up to10min and stops after first entry/rejection/disconnect/Stop. After broker closure+explicit reconciliation, user can start a fresh session. UNKNOWN/PARTIAL/PENDING or unmatched/missing records remain locked; no deletion/reset/force unlock. Real account execution remains rejected. Existing website Supabase users/keys, saved worker settings/commission/journals and exact MQ5 monitor unchanged. Requires matching website AND updated Python source; old workers remain monitoring-capable but cannot accept RECONCILE.

## Connected member page

- Saved account (fresh worker or persistent account binding) gets a compact masked account/server and balance/equity summary. Broker/password form hidden behind Switch account. Cancelling switch clears password and keeps original binding; UI does not switch terminal silently.
- Explicit Start bot / Stop bot buttons replace toggle. Stop stays available with saved worker, even if stale. Stop is future dispatch only, not flatten/cancel already-delivered instruction. Labels remain truthful.
- Automatic risk-based sizing ON by default: website sends maximum ceiling1lot; existing worker planner chooses DOWN under its0.25% equity-risk default, modeled SL distance/confirmed commission/min-step/margin budget. 1lot is an upper cap, not requested market size. Manual lot ceiling remains optional. No user key/model predicts guaranteed growth. Cost/margin/exposure/stop validation remains server/worker controlled; UI checkbox cannot override it.
- Same-page Verify closed test in MT5 history appears only for previously acknowledged blocker; requires a fresh worker capability `closed-trade-v1`. Latest result stays in logs, not extra page. Duplicate repeated blocker notice not shown twice.
- Admin already contains Standard Scalping/HFT preference controls from earlier changes; copy now correctly says HFT is NOT implemented or activated by selecting preference. No pretend engine/AI support added; worker does not consume that preference. Current closed-M1 candidate remains unchanged/unprofitable in recorded sample. "Faster polling" is not HFT and doesn't guarantee an entry within a minute.

## Protocol / transaction

1. Authenticated existing personal-demo administrator POST `/api/cb/owner/vps/reconcile` with **targetCommandId only**. Browser cannot choose broker ticket/account/profit or assert CLOSED. Owner-scoped target must be an unreconciled ACK, no other queued/delivered/UNKNOWN commands, fresh bound worker advertising new capability. Quota10/hour includes checks. Target metadata saved in queued RECONCILE command. Scan stopped and worker dispatch-stop true. No order from this route.
2. Dedicated token poll may deliver RECONCILE while stopped (only this new command, not BUY/SELL/DEMO_ENTRY). Worker only executes unexpired bound instructions; result idempotence remains. No local order authorization needed for read-only check. New boot still doesn't auto-arm.
3. Worker locates original local command ACK/result and matching adapter intent by broker order+deal. Requires exact connected demo identity and zero current positions/pending orders. Any UNKNOWN/SUBMITTING/PARTIAL/PENDING intent blocks. No browser-supplied credential involved.
4. Read **`history_deals_get(ticket=ORDER)`** (MetaQuotes filters DEAL_ORDER, not deal ticket); require single matching original IN deal, exact symbol/order/deal/magic/type/position ID. Then `history_deals_get(position=position_id)` complete history: unique tickets, same position/symbol, IN/OUT only, valid direction/time/finite fees/profit. No reversal/close-by/scale-in guessed. Sum exact Decimal entry volume==exit volume==original ACK volume; all must be closed. Manual exits can have magic0; opening must match tracked magic. Recheck demo identity and zero positions/orders before marking local.
5. Local adapter ACK -> CLOSED, original command ACK retained. Separate `reconciled` SQLite table stores immutable receipt, including position ID, closed time/volume, total net realized P&L with IN+OUT commission/swap/fees. New reconciliation command has RECONCILED result. If process dies between separate journal commits, original target ACK+broker history allow conservative repeat check; unrelated unknown command still blocks. It is not an exactly-once distributed proof or unknown-fill resolver.
6. Server receives receipt ONLY via authenticated worker poll. Matches previously issued/delivered RECONCILE id/owner/generation/target and original ACK order/deal/volume. Partial/mismatched/wrong-account receipts fail transaction. Adds original result lifecycle=CLOSED and closure evidence atomically with reconciliation result; never deletes original ACK. Retry after lost reply accepted only when receipt fields match prior finished receipt. Worker token attests local agent, NOT independent cryptographic broker proof.
7. Start/one-shot blocker queries ignore ONLY ACK whose lifecycle=CLOSED; unknown/delivered/queued/unreconciled ACK retain block. Local one-entry cap ignores adapter CLOSED naturally, but exposure/SQLite risk/duplicate/cooldown checks persist. Reconciled realized losses supply consecutive-loss streak for subsequent strategy entries, including across sessions/restarts; three losses trigger existing planner gate. Original daily/weekly/peak risk anchors remain. Global externally manual/other-system history isn't fully reconstructed; no full portfolio strategy engine claim.
8. Successful reconciliation does NOT start trading, unstop dispatch or authorize live funds. Owner explicitly starts a new bounded session. When new position closes, another explicit history check is required in this initial implementation. Automated repeated lifecycle/reconciliation/BE/trailing remains future work.

Source authority: https://www.mql5.com/en/docs/python_metatrader5/mt5historydealsget_py . Order, deal and position IDs are DIFFERENT. Do not reconcile simply from empty positions, time passed, screenshot, comment string or chart token. Netting reversal/partial/ambiguous history needs dedicated review, not fabricated CLOSED. Broker-side data may be unavailable/stale; fail conservatively.

## Windows package / preserve existing installation

`python scripts/package-scan-update.py OUTPUT.zip` packages updated runtime files and existing staged updater. It preserves installed config.json, encrypted key, Render URL, commission, account binding and all durable state; backs up old app and checks package hashes/Python syntax. Additive local reconciled table initialized at worker start; no database dump/state reset. Original app is backed up; actual Windows updater not tested by agent. No administrator/broker password or new token required.

After matching code is MERGED and Render deployed:
1. Stop old worker with Ctrl+C, keep MT5 open, extract ALL update files on VPS.
2. Double-click UPDATE-AND-START. Confirm old process stopped; local typed YES permits demo instructions, but website Start still separate. No order from updater.
3. Verify fresh worker+MT5 status. Use Verify closed test in MT5 history ONCE; expect RECONCILED / CLOSED_BROKER_HISTORY, else inspect reason (no blind retry/reset).
4. Compare returned IDs/volume/netP&L to actual MT5 history; Start stays stopped until explicit new action. Old known test screenshot alone cannot complete this check.

Deployment/publication separated: no Render tools/RDP access; publisher can create PR, not merge. No account logins/provider calls/broker order actually executed during code tests. No live changes made. Do not say owner's lock cleared or robot active until actual receipt observed on their version-matched installation.

## Testing / remaining work

Fake MT5 tests cover exact order-vs-deal semantics, full close matching IN/OUT+fees, duplicate/replay, missing history, partial volume, wrong account/symbol/order/magic/position, reversal, open/pending exposure, future timestamps, unknown original. Server mocks cover issued receipt vs wrong target, no SQL deletion, stop remains true, blocked browser UNKNOWN, strict schema and stopped read-only dispatch. These are mocks, not Windows broker acceptance or hosted SQL transaction validation.

Need actual demo history receipt/another accepted protected strategy order, sustained deployment/worker/terminal uptime, explicit news/session input (existing backend receives review flag from UI; not a reliable calendar), partial/unconfirmed fills, global risk/exposure history, independent member terminal/auth, real password verifier provisioning, full multi-year BTC/gold strategy selection, AI optional-context only/noAPI decisions, new HFT strategy and validated performance. No guarantee of profitable account growth.


### Local evidence for this increment

128 TypeScript tests PASS;79 worker/fake-broker Python tests PASS (including actual PDF extraction with optional dependency); full workspace typecheck/build and built-server auth/routing/assets + isolated-preview SSR/API-boundary checks PASS. New signed-in controls and Windows history/upgrade have NOT been exercised against owner database/terminal. No seeded legitimate owner session in repository (AGENTS/handoff/setup reviewed); no authentication bypass/impersonation created. Render not accessible to deployment/browser tools and current Vercel Git deployments previously account-blocked. A passing SSR fixture is not deployed desktop/mobile private browser acceptance. No live/broker success claimed. Package hashes/Python syntax and ASCII launcher checked locally; actual Windows upgrade still requires owner test after matching deployment.


## Review repair — interrupted read-only checks

PR13 code review found that restart during RECONCILE could create a permanent UNKNOWN lock despite no order attempt. Fixed by additive nullable `kind` column in local commands journal. Only positively recorded RECONCILE/PROCESSING rows become auditable BLOCKED/RECONCILIATION_REQUIRED replies on restart, acknowledged by server before a separate fresh read-only check. Original ACK intent/command and all evidence retained; no automatic replay or clearing. Legacy untyped PROCESSING and all potential order kinds STILL become UNKNOWN. New regression actually closes/reopens journals mid-check and verifies a subsequent explicit history check can succeed without another order; order/untyped crash locks remain. No release claim or change to HFT/strategy capabilities.
