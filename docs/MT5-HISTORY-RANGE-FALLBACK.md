# MT5 history query failure: supported date-range fallback

## Actual evidence / not a root-cause guess

Owner's installed current checker reports **MT5 could not read opening-order history** twice, while bound worker/MT5 heartbeat is fresh and normal30day snapshot history is available. That means filtered `history_deals_get(ticket=ORDER)` returned None (or previously generic code hid distinctions); it is NOT proof of invalid credentials, absence of the past closed trade or a multiple-fill cause. Prior multi-deal repair remains correct but did not resolve this owner case. Do not tell owner to repeatedly click, reinstall, rotate keys or delete journals. Actual terminal last_error wasn't captured in previous build, so don't claim known root cause or guaranteed fix.

## Focused worker-only repair

MetaQuotes supports `history_deals_get(from_utc,to_utc)` and filtered `ticket=ORDER` / `position=POSITION_ID`. For a locally ACKNOWLEDGED known intent, if filtered opening query returns None/empty or raises a normal exception, use one bounded date range from LOCAL intent.started_ms minus5min to current UTC time. Reject absent/invalid/future or older31day intent timestamps rather than scan arbitrary full history. Request timezone-aware UTC datetimes, no provider-secret/date timezone guesses. Filter returned records by exact recorded order+deal, verify opening identity/magic/type/symbol. If filtered position query fails/returns<2deals, reuse same date-range result filtered by exact position ID. Every existing complete-entry/exit/volume/fees/time/account/exposure/UNKNOWN/reversal/dedup guard still runs. Missing/partial/wrong/malformed evidence remains BLOCKED and original local ACK unchanged. No API order call, automatic submission, closed flag guess or broker write added.

When query returns None capture `last_error()` IMMEDIATELY. Only allowlisted numeric codes are placed in fixed analysisReason; NEVER raw description/exception, config, password or token. Example of failure: `order code -2; UTC-range code -2`; other values return unavailable. Capture exceptions as fixed 'exception', not raw text. If successful, receipt/protocol remains identical to current backend and keeps trading stopped. Extra query is a read-only operation, not a retry of an order. Time-range result cached once per check, not repeated in loop.

Official sources:
- https://www.mql5.com/en/docs/python_metatrader5/mt5historydealsget_py (ticket selects DEAL_ORDER, date-range & position forms, None means error)
- https://www.mql5.com/en/docs/python_metatrader5/mt5lasterror_py (numeric codes, -2invalid params,-4nohistory,-7unsupported,IPC codes)

Do not falsely claim All History UI selection guarantees Python API success. It was suggested once and owner still reports None. This repair provides another SUPPORTED query path and useful diagnostic if actual broker/connector still cannot return history.

## Verification

91 fake-terminal Python worker tests PASS: successful UTC fallback after both filters None; exact original order/deal/position/time/volume/P&L, single-range reuse, no extra order; all methods None safe error codes; unsupported/exception no echo; missing order/close, wrong ids, partial volumes and future/older31day intent refused; original ACK retained. Existing restart/dedup/exposure/account/risk tests remain. 131 TypeScript regression tests PASS. No actual Windows/API/DB/provider credential used. Tests not proof this corrects owner's connector/environment, no broker execution/live order result claimed.

No website UI/backend/schema/deployment change required: current backend already accepts analysisReason and RECONCILED receipt. Current main789c346 (merged PR16) used as base. Apply matching source to existing installed worker using preserved-settings ZIP updater, old worker stopped/MT5open. Host/key/config/commission/state retained. Updater itself unchanged and not Windows-executed here. Next owner acceptance: fresh accepted heartbeat, one read-only history check after no pending commands, report RECONCILED OR fixed numeric error reason. Do not repeat blindly if fails.
