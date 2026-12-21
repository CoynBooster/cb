# Simple member experience

Members now see a compact EA Connect form: MT5 login, password and exact server. Broker is Exness and current testing remains Demo-only. No numbered onboarding, disabled catalog search, symbol entry, broker developer instructions or risk configuration is presented in that form. The actual website connection endpoint remains unavailable; reducing fields does not create a broker integration.

The member bot screen shows requested lot size and inactive Start/Stop controls, plus one honest sentence explaining execution is not available. Requested lot is NOT an instruction to bypass account risk/margin limits. No automatic sizing enforcement, account balance validation or real trade execution is claimed by this UI change.

Technical bridge instructions and simulation/risk drafts require server-verified owner/admin role before rendering. They remain non-executing drafts. Only top owners verified by Google may grant/remove delegated administrators. Role storage is a server-only RLS-protected table; browser-editable profile metadata cannot grant roles. Existing admins can manage currently implemented member/support/maintenance operations but cannot grant further admins. No real member role is changed by this release. Signed-in owner/delegated-admin acceptance remains untested without their controlled session.

Readable environment inventory is delivered separately, with full names and targets and no credential values. The Vercel dashboard's truncation cannot be changed from app code. The exact Needs Attention warning reasons are not exposed by installed CLI metadata. Integration-managed Config credentials require provider-aware review, not blind disconnection/rotation. No credential settings changed in this iteration.

The user requested a fully automatic strategy with account-aware sizing. That requirement remains implementation/integration work beyond this UI simplification: the active website still has no live MT5 market/command channel. A coloured Connected label or Start toggle must never be used as proof of actual trades.

Branch: replit-backup/2026-12-21-coyn-booster-latest. Preserve old account/trading records. No real-money activation, VPS mutation, external provider credential change or member invitation/suspension performed.
