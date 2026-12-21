# Account/bot navigation repair — before main merge

Owner requested restored bot access, password option without removing chart token, visible identity/profile/sign-out, meaningful Check connection feedback and admin management separation.

## Changes

- Shared Profile dropdown in both member and private admin headers shows current website display name/email, Settings & profile and explicit Sign out. Signout calls Supabase, checks error, then returns home; failed signout shows a message rather than assuming success. Preview does not sign out a real session.
- Private console separates Administration menu (users/roles/support/settings/AI/payments) from member shortcuts: My dashboard, Trading bot · Start / Stop, Settings & profile. Trading shortcut goes to /ea, not just /home. Removed the member-route redirect effect that could bounce explicit member/profile navigation back into admin; login's email role-based destination still exists. Google returns to /home, which now remains an accessible member page with Administration link for server-verified roles.
- Member Support no longer embeds all-member owner ticket controls. Those remain in Administration -> Support tickets, under existing server authorization. No auth roles/permissions removed.
- Broker connection has Existing MT5 connection and Password login · unavailable options. The first checks authenticated read-only state and displays online/stale/unconfigured/error/timeout feedback on the SAME page, optionally updating workspace values; it does not navigate or mutate tokens. The second displays clearly disabled account/password/server fields and does not collect/send/store a password because password-based broker authentication is unimplemented. A working-looking fake password submit is not restored.
- Bot screen shows requested lot size, explicit Start bot / Stop bot controls, account-connection navigation and Why can't I start? explanation. Start/Stop remain disabled: active installed chart EA cannot execute or remotely stop orders. The isolated research tester does not enable website execution.
- Admin Check connection now has visible Checking MT5 state, 10-second timeout and result/no-new-data feedback. Background polling no longer overwrites explicit success feedback with generic transient errors. Checking is GET-only and never generates/replaces/revokes a token. Existing explicit token rotation/revocation remains deliberate and confirmation-protected.
- Header account popup, mobile wrapping and navigation scrolling styled using existing black/emerald theme. No branding replacement, server API, database schema, installed monitor, secret, broker account, PDF strategy or execution change.

## Local evidence

64 TypeScript safety/integrity tests pass (two new connection feedback tests), full workspace typechecks/build pass, actual built-server route/auth smoke and isolated-showcase SSR/API-blocking smoke pass. No credential required or private account data used. Existing compiler chunk/directive warnings remain.

## Browser acceptance plan/limits

Use an isolated Preview with deployment-only CB_PREVIEW_SHOWCASE=true at /preview, as documented in tests/interactive-preview.mjs and root preview route. It blocks real auth/admin/account APIs; no owner impersonation or actual member data. Verify member navigation/bot controls/password unavailable toggle/check feedback, profile menu/signout preview message, admin layout and direct member shortcuts at desktop/mobile. Actual signed-in owner/profile/session termination and account check against current private telemetry still require the owner's authenticated session. Do not call an isolated layout check that external acceptance. Browser results and exact deployment SHA are recorded in PR.

All changes are in existing PR #1 for main. Merge is still an owner action; production remains unchanged in this task. No additional permanent branch. Tokens and the monitoring MQ5 are preserved, not reset to fix a UI problem.
