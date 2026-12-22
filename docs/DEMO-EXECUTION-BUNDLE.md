# Demo execution bundle — opt-in repeat cycles and transparent sizing

## Scope and exact delivery boundary

Latest owner asked all discussed demo improvements in one bundle. This delivers configurable **local DEMO risk/fixed-lot settings**, automatic sequential trade lifecycle and closure reporting, and readable estimates in ADMIN. It does NOT finish the entire original platform. No false profitable/HFT/90%accuracy/guaranteed-sub60s entry assertion. No arbitrary trades just to demonstrate activity. Existing deterministic EMA/RSI M1 candidate is unchanged and lost money in recorded sample; PDF Pulse helper is not connected by this bundle. Multi-PDF exact feature rules, HFT, multi-broker/account provisioning, prop rules and hosted password verifier remain incomplete.

Website and worker source plus one source-only Windows ZIP: owner must merge, deploy matching website FIRST (new strict-schema worker fields), then update existing VPS. No direct Render/RDP access, provider/DB secrets or private owner session available here. No actual broker order or Windows updater execution performed by agent. Synthetic mocks of complete cycles aren't broker acceptance.

## Demo risk/fixed lot

Local `demo_policy(config)` owns policy; browser cannot pass arbitrary riskbudget or remove stops. New config names:
- DEMO_RISK_PERCENT default0.25; accepted0.05–2percent on DEMO only. Above0.5 ALSO requires DEMO_HIGH_RISK_ACCEPTED=true entered via explicit local consent. Existing default unchanged unless chosen. Not personal financial advice or recommended risk.
- DEMO_FIXED_LOTS null(defaultautomatic) or0.01–1 explicitfixed. A fixed size is NOT silently shrunk or increased: volume step/max and modeled SL+fee must fit selected budget or BLOCKED. Automatic can round down under budget+manualceiling; broker minimum not forced. A user-requested local fixedlot takes priority over browser auto checkbox; UI reports authoritative fixed value instead of pretending automatic.
- DEMO_REPEAT_ENABLED defaultfalse. Only literalJSONBoolean accepted. Website Start separately sends repeatUntilStop only when fresh worker explicitly advertises local repeat permission+demo-repeat-v1.
- Prior SPREAD_FILTER_ENABLED/commission/APP_URL/account/key/state preserved; the standard bundle does NOT change spread setting. Actual bid/ask costs, cost-target ratio, account permissions/binding/demo, SLTP, tick freshness, volume, margin, equity/daily/weekly/drawdown/loss streak, cooldown and uncertainty protections remain. Connectivity-test path keeps original0.5percent cap; configurable risk applies strategy entries only.

Planner and broker adapter both enforce selected risk, adapter separately caps absolute2percent and actual order_calc_profit+commission. No real accounts permitted even with high-risk settings. Backend cannot authorize a greater local risk by browser payload. Diagnostic result fields show `riskBudget`, `minimumLotRisk`, `requestedLotRisk`, `riskPercent`, `sizingMode`; admin displays amounts in account currency, not unexplained BLOCKED. Risk amount is a model: broker gaps/slippage can exceed estimated SL loss. No guaranteed per-trade maximum.

Choosing e.g.1percent does NOT ensure a trade; minimum size/distance/fee/cost/margin and qualifying setup still matter. Existing daily2percent,weekly5percent,DD5percent limits intentionally retained; higher single-trade budget can consume daily budget quickly. User can choose safer settings; no default high-risk increase silently shipped.

## Repeat lifecycle

1. Local worker starts read-only unless explicitly armed. Configure local repeat first; then website explicitStart consent must enable repeat. New capability prevents old worker silently acquiring repeatauthority. Prior single-entry sessions remain unchanged (`repeat_enabled=false`default).
2. Session stores `repeat_enabled`, `active_entry`, `last_watch` via additive server-only/RLS scan-session columns and matching baseline SQL. No old records dropped. Existing untilStop sessions survive closing browser; worker poll still controller, not web UI timer.
3. Entry only on a NEW completedM1 candle after existing signal+policy+broker gates; one queued/delivered command, one openposition max. ACK->track activecommand; NOT 'send next order'. Existing local ACK cap blocks further entries until verifiedCLOSED.
4. While protected matching trackedposition remains open, server sends read-only RECONCILE watch at most once/10seconds. Worker verifies demo identity, original localACK and single protected matching ticket/symbol/magic, no pendingorders; returns WAIT/POSITION_OPEN. It does NOT submit/modify/close any order. Unmatched/unprotected/unknown exposure causes review/stop, not inferredownership.
5. When no position exists, reuse full broker-history matching: original order/deal→positionID, complete IN/OUTvolume+costs, no reversal/partial/duplicates/missing/future/wrongidentity. Exact CLOSED receipt sets adapter CLOSED+local immutable receipt; server matches issued own command/generation/target/order/deal/volume and stores lifecycle evidence atomically. No empty-position shortcut or screenshot unlock.
6. After actualCLOSED recorded, server clears activeentry only (preserves trade and command audit), marks lastbar=current so samecandle cannot reenter, and waits NEXT newM1 signal. Loss streak derives from persisted reconciled outcomes, and daily/weekly/peak anchors survive sessions/restarts. Negative results retained; three consecutive reconciled losses stop original planner. Profits never assumed.
7. Stop,maintenance,missing heartbeat,worker reboot/generationchange,local repeat disarm,expired delivered/noACK,uncertain/result rejection end session. No auto-rearm after restart and no blind orderretry. Worker no longer mislabels interrupted read-only check as an unknownorder (prior repair retained). Old orders/UNKNOWN unresolved remainlocked even if repeat requested.
8. Stop means stop NEW dispatch, NOT close currentposition or cancel alreadydelivered brokerinstruction. Position remains under SLTP, or owner manually manages MT5. Existing broker fills still require confirmation, protected ACK not assumed closure. Read-only reconciliation receipts can still be delivered stopped if already issued, but do not restart a run.

## Exits included / not included

Included now: SL and TP ON ENTRY through existing broker-checked adapter, brokerposition monitoring, actual closed-history/commission/swap/netP&L reconciliation and next eligible entry. Exits are broker-side SLTP or manual closures; not new server-driven exitorders. NOT implemented: broker close/modify/partial-close, break-even,trailingstop,automatic-time/reversal-exit or remote flatten. Do not claim those 'work' because labels/code snippets exist. Those add risk of closing wrongposition/duplicate exits and require a separately reviewed durable manager and MT5 acceptance. Full-newsfeed/sessionhours still rely on explicit humanreview; not a reliable automated economic-calendar service. Multi-model/AI/PDF strategies not secretly enabled. Full original goals remain unfinished.

## One updater / no keys or reinstall

`python scripts/package-scan-update.py OUTPUT.zip --configure-demo` includes Configure-Demo.ps1 and existing hash-checked runtime/updater. Standard generator no extra flag leaves settings unchanged. The explicit configuredemo bundle:
- Requires oldworker stopped,MT5open. Copies/stages new source with unique directory, checks hashes/syntax, backs up oldapp, preserves encryptedkey/account/server/symbol/RenderURL/fee/journals.
- Optional local nonsecret prompts: riskpercent(blankkeeps current),fixedlots(blankautomatic),repeatYES(defaultoff),then EXACT **ACCEPT DEMO SETTINGS**. No secrets requested. Backs up config privately then writes selectedvalues atomically. Actual script not Windows-runhere; invalid/cancelled settings do not get saved, but app update may already be installed. Don't erase backup/journals to troubleshoot.
- Then existing separate **YES** launch confirmation. Website Start still separate; merely configuring/installing doesn't place a trade. Default oldread-only launcher remains available. No actual paidprovider/credential needed.
- Website must merge/deploy first, then matching worker update. New reportfields against oldbackend may400; do not diagnose wrongtoken or rotatekeys. Config/charts are independent. User using a phone should get oneZIP and short steps, not many long pasted commands. Filehash/packageversion retained.

## Verification and what owner still must do

Source checks include pure risk/fixed-lot calculations, explicithighriskconsent, brokeradapter riskparameter, no affordable minimum forcing, defaults/realaccountchecks, fakeMT5 openWAIT→completeclose→secondentry withoutduplicate, stateful fakeDB server lifecycle with samebar/no reentry then nextbar, oldworker repeat refusal, schema/RLSparity and existing restart/exposure/unknown/account/costguards. These fakes are NOT Postgres transactions/Windows APIs/livebroker tests. Source/UI/sourcehash checks aren't actual signed-in private browserverification (AGENTS/handoff/setup have no legitimate seedowner; no impersonation/authbypass). Render/RDP not connected; VercelGit newbuilds historically accountblocked.

Operator acceptance: matching Render commit live; stopworker,extractupdate,choose explicit demosettings,localYES,verify fresh capability/risk/fixed/repeat in ADMIN. Ensure previous trade truly reconciled. Start once, observe qualifying realstrategy signal, actual MT5 ticket and brokerSLTP, actual closure receipt/loss/profit, then nextsignal second actualticket without duplicate; stopwhileflat/open,disconnect/restart and unknown paths. No guaranteed opportunity/time. Until observed, say 'implemented and fake-tested', not 'robot complete'. Current candidate can still produce WAIT/losses. No real-money authorization.


### Recorded local verification

139 TypeScript tests PASS;115 Python fake-terminal tests PASS; full workspace typechecks/build, built-server auth/routing/branding assets and isolated-preview SSR/API-boundary smoke PASS. Stateful server protocol test drives entry ACK→open WAIT→new watch→full RECONCILED→samebar noentry→nextbar secondentry. Fake terminal independently tests entry→protectedposition→closedhistory→newsignal secondsubmission, duplicate request noresubmit and explicit risk/fixed-lot policy/consent. A successful simulated ticket is not a real MT5 order. Source-package explicit manifest/hash/AST/ASCII launcher and no-private-files checks PASS. Actual PowerShell/hosted Postgres/browser/private owner session/Windows broker cycle remains unverified. No more capability claims implied by package filename.


### Review correction: read-only watch quotas

Automatic position-watch instructions (up to1/10s) are excluded from MANUAL instruction quotas; their server-issued watchOpen metadata is retained when storing finished WAIT/RECONCILED replies. Otherwise about2min of monitoring could block the operator's manual reconciliation after Stop. Preserve metadata with JSONB merge, never from free-form browser field. Manual quotas/pending/unknown/order caps still apply. Regression simulates360automaticwatches+0manualchecks and confirms manual read-only reconciliation can queue; stateful cycle confirms watchOpen survives completion. Original target/receipt immutable replay checks remain. No general removal of rate limits.
