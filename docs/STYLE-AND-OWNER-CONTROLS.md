# Styling, connection UX and owner controls

## Styling issue

User screenshots show global Tailwind styles missing while the separately loaded workspace CSS applies. Recent request evidence includes an asset 404 as well as successful global CSS requests; the exact cached-client failure is not fully reproduced. The fix embeds the processed global CSS in the HTML shell, avoiding the versioned global CSS fetch dependency. It also sets a black, zero-margin body fallback. Workspace styles remain bundled normally. This is a website delivery fix, not evidence of an account/IP restriction.

Google button now includes a four-colour Google mark; provider-disabled status remains clearly labelled and does not imply OAuth is configured. No Google credentials were invented or changed.

Broker form is branded EA Connect / Powered by COYN BOOSTER 1.0. Long WebRequest instructions are collapsed behind Setup help. Search is disabled when no verified server catalog exists rather than pretending a backend search is running. Exact custom server entry remains. No server names were invented or promoted from an old screenshot to a current verified catalog. Connection/execution still are not implemented by the active website API; no token/credential submission is reported as a successful broker connection.

## Owner operations

Server-owned Supabase verification still authorizes only the two requested Google-verified mailboxes. Merely entering an owner email, editable metadata or an implicitly confirmed email does not grant privileges. The owner portal now includes:

- Member list and total, paginated 50 at a time.
- Email invitation through Supabase admin API; email delivery/provider limits can fail and are reported.
- Reversible member suspension and restore. No hard-delete operation. Both designated owner mailboxes and the current owner are protected against suspension here.
- Persistent maintenance setting in a new owner-only database table, with RLS enabled and direct anon/authenticated grants revoked.
- Current member workspace APIs independently enforce maintenance on the server, not just via a hidden page. The frontend polls status every 15 seconds. Auth/recovery/owner entry pages stay reachable so owners are not locked out.

Suspension is checked against the server-returned user on current API requests; Supabase also manages sign-in banning. No mass logout, IP ban, actual invitation, suspension or maintenance toggle was performed during this iteration. Those require an authenticated owner acceptance test. Owner Google login itself is dependent on provider setup and is not tested here.

Maintenance is NOT a trading emergency stop, does not close positions and cannot stop an independently running terminal. Legacy scanner/billing routes outside the current /api/cb website integration are not a fully migrated application and must not be represented as a complete admin suite. This is a scoped website control, not control over every external service. Broker execution remains disabled.

## Verification

Run full type checks and safety tests. Validate the actual-app Preview on desktop and mobile; test homepage, login button, collapsed setup help, disconnected form and signed-out owner denial. Signed-in owner changes cannot be tested without a controlled verified owner session; do not impersonate an owner or generate credentials in chat. Browser evidence and release identity are reported in the delivery response. No private user data should be returned to an anonymous request.

Source remains on replit-backup/2026-12-21-coyn-booster-latest. Existing data is preserved. New settings table defaults maintenance to false; no existing member suspension state is rewritten.
