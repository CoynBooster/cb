# Saved account persistence and return-to-workspace repair

## Reproduced from source

Current member `/api/cb/client/state` queried only cb_site_chart_monitors. The actually connected Python VPS worker writes cb_vps_workers, so member view could show disconnected despite fresh worker data in administration. The old offline response retained account_number but discarded server/last-four/mode; offline looked like lost setup. VPS credential form initialized blank on every mount and never hydrated its saved binding, encouraging accidental regeneration. Async password-verification form initial values did not update when saved data loaded. No evidence from these symptoms that a database row was deleted after five seconds.

## Repair

- Server reads BOTH current owner's chart and outbound worker binding. Pure savedAccountState selects fresh matching demo snapshot, preferring fresh worker, then fresh chart. If neither is current, retain saved account/server/symbol and last report but mark offline and withhold stale balances/positions as current data. No cross-account snapshot/identity mixing. Owner scope remains SQL WHERE user_id=$1 using verified session UUID. No token hash/raw credential in response.
- Saved binding restores after remount without a new broker password/token. VPS setup form hydrates once from saved server data, never overwrites in-progress manual edits during polling. Existing worker credential remains unchanged. Button explicitly says Replace when already configured.
- Password-verification form restores nonsecret saved identity after async load, clears password. Broker password is NOT stored in browser/localStorage and no encrypted broker credential vault is silently promised.
- Member connection screen distinguishes Saved account/offline from never configured. Existing financial figures are not fabricated or reported as live if heartbeat old/disconnected/wrong identity.
- Current member/admin section is remembered in browser sessionStorage per signed-in user (section name only, no keys/passwords/financial snapshots). Explicit /ea and /settings routes remain explicit. This is navigation convenience, not proof of a new session or authorization; server checks remain authoritative. New browser/device/private session may start default view; account binding still comes from server.

## What leaving/stopping/signing out means

Leaving/refreshing website must NOT delete saved server account bindings or rotate secrets. Worker may continue heartbeat while its Windows process/MT5 are running; site going offline is not an instruction to delete account. Stop/revoke/password changes remain explicit distinct operations. Stop does NOT erase account details or close positions; local/server execution disarm remains intact. Never persist/replay execution commands or automatically re-enable orders merely because navigation/session resumes. This change does not implement remote signout-to-terminal revocation, continuous automatic trading, new multi-account password storage, broker OTP persistence or external-provider reauthentication policy. Broker revocation/expiry/disconnect still may require real owner action; never claim OTP can be bypassed.

Commission/risk remains independently enforced. No fabricated commission/zero-cost assumption and no fee gate removed to produce activity. User's real Raw Spread commission needs provider records or a reviewed cost-data integration; this source change does not derive it from a spread label.

## Verification and rollout

Focused tests: offline/reload identity survival, working Python-worker member state, wrong/disconnected account withholding, separate fresh transport fallback, honest empty state and no execution activation. 98 TypeScript tests PASS; full workspace typechecks/build, built-server auth/route/asset and isolated-showcase SSR/API-blocking smoke PASS. Signed-in UI restore and actual Render DB reload remain externally unverified; there are no seeded owner/member test sessions in this repo. Source tests cannot prove persistence against the user's private deployed account. No new isolated UI preview is presented as a signed-in test. No DB migration needed; existing records/tokens untouched. No new Windows installer/worker download required.

Render is outside connected deployment tools. This code can be published to GitHub PR but agent cannot merge it or operate user's Render account directly. Merge/redeploy is a separate owner/provider action. Real signed-in return-after-navigation tests need the owner's controlled account; do not impersonate top owners or claim signed-in browser checks from a layout preview. Source fix is not live until deployed. No unrelated Vercel production rebuild requested/performed.
