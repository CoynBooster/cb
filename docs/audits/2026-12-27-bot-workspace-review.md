# Bot workspace and unresolved execution review

## Baseline and observed problem

Baseline: `main` at `95f0288` (PRs #75 and #76 are already merged).

The owner's screenshot shows an internal error in the member footer:

> Cannot reset kill switch while 1 unresolved intent(s) exist in the ledger.

This is evidence of an execution-review blocker, not evidence of a bad password or disconnected account. We have not accessed the owner's private Render database or broker history. The exact request and its outcome remain unverified.

## Confirmed source problems

1. Start attempts to clear the stop state, but `clearTickwireKillSwitch` refuses any `PENDING`, `PARTIAL` or `UNKNOWN` intent. That is intentional protection against duplicate exposure; deleting the switch does not establish what happened to the order.
2. The existing reset checks exposure, not order history. It is not a complete unknown-order reconciliation workflow.
3. The recent-intent list shows only 25 newest records. An older unresolved request can remain invisible while blocking Start.
4. The member workspace forwarded raw internal errors for an owner viewing the member screen.
5. Start optimistically displayed Running before receiving server confirmation.
6. Close All displayed a success-looking message even for HTTP errors.
7. Reset eligibility checked positions but omitted broker pending orders.

## Changes

### Member workspace

- One compact trading header, actual floating P&L / open trades / closed win-rate tiles, clear Start/Stop, market scan and scrollable positions.
- Missing data and absent settled results display a dash, not invented results.
- Connected account balance/equity remain visible. Account management and position actions are expandable.
- Original CB colours and optional blue theme remain. No third-party logos, pricing or proprietary trading calculations copied.
- An owner-only configured-model strip reads the existing private AI-status endpoint once per mount. It makes no provider request, displays only reported IDs, and does not claim those models are verified. Nonowners and layout preview do not request owner configuration.
- Short member messages replace raw ledger errors. Technical records belong in Administration.
- Start stays stopped until the server confirms `session.running`; Close All reports failures honestly.

### Backend and private administration

- Existing owner-protected status now includes the oldest 50 unresolved intents and the total count across all unresolved history, independent of display-stat resets.
- The admin panel shows status, request key, recorded broker ID and UTC creation/update times.
- Start rejects outstanding intents with `EXECUTION_REVIEW_REQUIRED` before entering an optimistic state. Existing reservation locks still protect concurrent submissions.
- Reset eligibility also checks pending orders and rejects invalid exposure counts. Eligible reset leaves trading stopped.
- No intent is deleted, resolved, replayed or mutated by this diagnostic path. No provider trading request is added.

## What is NOT fixed by this PR

The actual private unknown order has not been resolved. The ledger stores a request hash, key, status and optional broker ID, not enough original request detail to invent a reliable no-order conclusion. Zero open positions cannot prove no fill occurred.

A complete reviewed recovery workflow must correlate the exact request with broker order/deal history, preserve original evidence and append an auditable conclusion. Missing or ambiguous evidence must keep the lock. Never reset journals, rotate keys or create a new account binding to evade it.

No changes to strategy rules, risk thresholds, AI-only migration, account permissions, database schema, Supabase users, broker credentials, Windows/MQ5 files, domains or hosting. No production mutation or broker order was performed.

## Rollout and acceptance

After review and merge, deploy the existing Render application. No VPS update, database migration or new key is required.

Verify the member card and private administration in a real authorized session. Inspect the unresolved record against complete broker history before authorizing any recovery mutation. This release does not authorize automatic restart or clear the owner's actual blocker.

Vercel automatic previews were account-blocked on prior commits. Check the exact PR-head statuses before claiming hosted browser verification. Local layout checks are not signed-in provider acceptance.

## Local verification evidence

- 276 TypeScript safety/regression tests passed, including account-scoped unresolved review, old unresolved records outside the latest 25, pending-order-only exposure, invalid counts, stopped-only reset and member error translation.
- Full workspace type checks and build passed.
- Built-server anonymous API boundaries, routing, branding and isolated layout preview checks passed.
- Actual local Chromium at 320, 390 and 1280 pixels: metric and control bounds, Original/Blue themes, collapsed settings/position actions, disabled layout-preview Start/Stop, no raw lock error, no page errors and no horizontal overflow. Private API remains 503 in showcase mode. Screenshots delivered separately as LOCAL layout evidence, not a fake hosted or broker-connected preview.
- No authenticated owner, live model, broker fill, database mutation or actual private-incident resolution was tested.
