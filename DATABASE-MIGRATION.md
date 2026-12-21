# Database architecture, authentication and migration

## Current versus legacy — do not mix identities

The active website uses a team-owned Supabase project (reference `znsbbzdcitbbuwblnpci`) for Auth and Postgres. Website server entry `artifacts/coyn-booster/src/server.ts` sends `/api/cb/*` to `site-api.server.ts`. It verifies bearer sessions using Supabase `auth.getUser`, not browser role metadata. Direct SQL uses `POSTGRES_URL` (or `DATABASE_URL` fallback), pool size 3, and verified TLS with the published Supabase CA. Service/secret keys are server-only.

Separate `artifacts/api-server` still uses Clerk and Drizzle. Its text user IDs, old broker records, certificates and support schema are **not automatically mapped** to current Supabase UUIDs. Legacy scanner/billing schemas and existing Replit data were not migrated. Do not globally rename IDs, run all old SQL files blindly or drop records to make the fresh website work.

## Active website tables

Schema authority remains `ensureWebsiteSchema()` in `artifacts/coyn-booster/src/lib/site-api.server.ts`. Reviewed generated baseline: `lib/db/migrations/20261221_website_schema.sql`. `tests/repository-integrity.test.ts` checks parity. No migration has been applied to hosted databases during consolidation.

| Table | Key / important columns | Relationship / access |
|---|---|---|
| auth.users (Supabase-managed) | UUID id; identities/email/confirmation/ban metadata | Provider owns auth lifecycle; do not reconstruct manually |
| cb_site_support | UUID id; UUID user_id; subject/message/status, created_at | Logical member reference to auth.users; no declared FK in current DDL. API scopes by user UUID; admin management checked server-side |
| cb_site_settings | integer id constrained to 1; maintenance boolean | Global setting; only authorized admin mutation |
| cb_site_admins | UUID user_id primary key | Delegated roles; logical auth.users reference without FK. Top owners verified independently via matching Google identity/email_verified |
| cb_site_chart_monitors | UUID user_id primary key; account_number/server/symbol; unique token_hash; snapshot JSONB; received_at/created_at | One per website user. Incoming heartbeat joins auth.users to reject missing/banned users. No broker password or raw token stored |

All four original public website tables enable RLS and revoke ALL from `anon` and `authenticated`; **no direct-client policies/grants** are added. Access occurs through the privileged server DB role AFTER session/owner checks. RLS alone does not protect a privileged server connection; API authorization and parameterized UUID scoping are essential. No automatic foreign-key cascade deletes current records. Orphan cleanup needs separate reviewed migration.

Top-owner addresses are configured in `site-owners.ts`; simply submitting an address or turning off mandatory confirmation must not grant privilege. Delegation requires a verified top owner. Maintenance gates website membership, not an external MT5 kill switch. Keep provider recovery/redirect settings and Google identity verification intact.

## Other source schemas and SQL

- `lib/db/src/schema/mt5-bridges.ts`: legacy `cb_mt5_bridges`, text user_id, token hash, snapshot/session/Deriv fields, pending_command etc. Its presence does not make it the current chart connection table or a working order queue.
- `certificates.ts`: `cb_certificate_publications`, UUID id, text user_id/session_id, JSON public record, consent timestamp and unique member/session key.
- `support-tickets.ts`: legacy `cb_support_tickets`, text user_id, status/timestamps.
- Older dated migrations create certificate/support tables, but the certificate migration also ALTERs `cb_mt5_bridges`. It assumes that legacy table already exists. **It is not a clean Supabase website bootstrap.**
- Drizzle configuration reads `DATABASE_URL`; schema sync must be reviewed before use. Do not `push` the legacy schema over active Auth/website tables.
- Preserved `.migration-backup/docs/sql/EAZYXPRO-FULL-SCHEMA.sql` describes an older application; dependencies/roles must be audited, not assumed present.
- Documented scanner `strategies/strategy_documents`, subscription/payment, testimonial and AI-provider settings are legacy service needs, not all provisioned on the new website database.

## Migration choice A — change frontend host only

Keep the same Supabase project and users. Privately set appropriate environment values on the new host, test DB TLS/API/session, update Site URL/allowed redirects/Google origins if hostname changes, then switch DNS. Existing member accounts do not need recreation solely because hosting changes. Never export service keys/user data into this source repo.

## Migration choice B — transfer this same project out of Vercel management

Use an owner-controlled Supabase account/target organization with the required membership. Follow the provider's project-transfer procedure; verify resulting resource/billing/access and refresh deployment credentials privately as required. **Transfer before uninstalling the Vercel Marketplace integration. Uninstalling first deletes projects still in its managed organization.** Do not delete the store as a shortcut. Owner Vercel SSO access is not an agent-owned account.

Official: https://supabase.com/docs/guides/platform/project-transfer/vercel-marketplace

## Migration choice C — new Supabase project

1. Inventory/privately back up current database, auth schemas, storage objects/buckets, policies, grants/functions/extensions and provider/redirect/email configuration. Use provider-supported dump/restore tooling with a dedicated secure operator environment. No secret DB commands in chat logs/Git.
2. Test a restore to staging. Preserve UUIDs, ownership and user/password-hash auth data with Supabase-supported migration instructions; copying only public website tables loses login identities. Moving password hashes between Supabase projects can avoid password recreation, but changed signing keys normally require fresh sign-in. Do not weaken signing-key protection to preserve sessions.
3. For a truly empty new website database, review/apply only the website baseline with owner migration role; its IF NOT EXISTS does NOT reconcile mismatched preexisting columns. Runtime currently also initializes this schema lazily; do not run destructive resets.
4. Configure Google client callback for the NEW project's exact `/auth/v1/callback`, website origin, Site URL, recovery/confirmation redirects, email delivery, rate limits and storage policies. OAuth settings/objects do not migrate merely because SQL did.
5. Verify row counts privately, auth IDs, ordinary-member isolation, owner/delegation checks, password and Google login, reset/confirmation, support persistence and live monitoring binding. Do not impersonate owner sessions. Token-hash records are sensitive authentication material; copy privately or deliberately rotate/rebind with an explicit plan, never publish them.
6. Switch server and VITE_ build-time public configuration atomically with a rebuilt application, test deployed flow, keep old service/backups for rollback, and only retire after acceptance. Define data-write freeze/delta handling to avoid split writes and lost new accounts/tickets.

Official auth migration: https://supabase.com/kb/troubleshooting/migrating-auth-users-between-projects

## Verification SQL (run privately by authorized operator)

These schema-only checks reveal no secrets/users and do not change data:

```sql
SELECT tablename, rowsecurity FROM pg_tables
WHERE schemaname='public' AND tablename LIKE 'cb_site_%';
SELECT tablename, policyname, roles FROM pg_policies
WHERE schemaname='public' AND tablename LIKE 'cb_site_%';
SELECT table_name, grantee, privilege_type FROM information_schema.role_table_grants
WHERE table_schema='public' AND table_name LIKE 'cb_site_%'
  AND grantee IN ('anon','authenticated');
```

Expected current design: RLS true for four tables, no client policies/grants. Also test API isolation with two controlled accounts; schema checks alone cannot prove authorization. Database migration/restore and end-to-end signup/recovery remain unverified in this consolidation. This Git backup contains no database export.

## Legacy testimonial privacy follow-up

Review-only migration `lib/db/migrations/20261221_legacy_testimonial_privacy.sql` revokes table/client and existing column SELECT grants before granting only safe public testimonial display columns; reaction identities remain server-only. It skips absent tables and deletes no data. Historical full-schema SQL is also corrected. This migration was NOT applied to hosted Supabase; a source repair is not a claim of external grant revocation. Check actual schema first. Current four website tables/bindings are unchanged.

## New contextual AI request ledger

`cb_site_ai_requests`: UUID id, user_id UUID logical auth owner, created_at, status, JSON result. RLS enabled, anon/authenticated grants revoked, index on user/time. Owner-only contextual-analysis endpoint reserves under transaction/advisory lock before provider call, ten/hour including failures/unknowns; optional fallback can spend a second provider call. No operator-supplied candles/keys/passwords persisted. This is not a broker/complete provider-billing ledger. SQL baseline/runtime updated together and parity-tested; no manual hosted migration was run. A deployed call can lazily initialize schema. Schema-only verification now expects this fifth table in addition to the original four.

## Outbound worker follow-up

New `VPS_DDL` in vps-api.server.ts (separate parity-tested baseline lib/db/migrations/20261221_outbound_vps.sql) creates cb_vps_workers (UUID owner, exact terminal binding, hashed dedicated credential, generation, disarm/status/report) and cb_vps_commands (UUID id, owner FK, generation, expiring kind/state/review/result). Both enable RLS/revoke client grants. Current chart token table is unchanged. Server lazily initializes these after deployment; no hosted credentials/rows migrated or deleted by this source change. Queued/delivered/unknown results require conservative reconciliation; no user-editable broker instructions or external database access. Worker credential cannot access website owner endpoints.
