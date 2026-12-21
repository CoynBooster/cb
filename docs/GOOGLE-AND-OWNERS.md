# Google, signup and owners — implementation status

Authorized top-owner addresses: coynbooster@gmail.com and karabojosephmaledu@gmail.com.

## Implemented

- Continue with Google uses Supabase signInWithOAuth and the current site's /home redirect.
- Public auth-settings endpoint reads only provider availability and email confirmation policy from Supabase. No client secret is returned. The Google button is disabled with an honest setup message until Supabase reports it enabled.
- Simplified signup copy and homepage CTAs. Email signup navigates directly to the dashboard whenever the provider returns a session; it does not create an artificial frontend verification gate.
- Owner bootstrap checks the server-returned user and a matching Google identity with email_verified=true. Plain user email, editable user_metadata, app role labels, or Supabase implicit auto-confirmation do not grant owner access.
- New website owner APIs list and update support tickets; ordinary users are rejected server-side. Owner controls appear in Support only after server access verification. Legacy website admin checks now require the same proven owner identity rather than a profile email allowlist. Separate old Clerk backend's permanent admin email list narrowed to the two requested addresses.

## Not complete / cannot be claimed

- Google OAuth still needs a Google Auth Platform Web application Client ID and Client Secret configured in this Supabase project's Google provider, plus the exact callback URL supplied there. No Google credentials were supplied or provisioned by this session. An implemented button is not a successful Google login.
- Supabase provider settings cannot be changed with the project's ordinary anon/service-role API keys. A Supabase management authorization or provider-console access is required. Do not expose or paste replacement secrets in chat.
- The requested immediate signup WITH later independently tracked optional verification is not implemented. Supabase documentation states disabling Confirm Email implicitly confirms email in its database. Merely disabling it and reading email_confirmed_at would be misleading and unsafe for role grants.
- Existing hosted confirmation policy is preserved. The frontend uses a returned session immediately; if none is returned it explains that confirmation is currently required. No fake session, hidden admin password, confirmation bypass endpoint or unverified privileged account was introduced.
- Owner privileges cover implemented website authorization/support operations, not a claim of a complete legacy administration suite or broker/trading authority. No owner account was created, impersonated or granted access through unverified email.

## Provider setup required (grouped)

Official Google setup: https://supabase.com/docs/guides/auth/social-sign-in/auth-google
1. Use a Google Cloud project controlled by the site owner. Create a Web application OAuth client.
2. Set the authorized website origin to https://www.coynbooster.site.
3. Copy the EXACT callback URL from this Supabase resource's Google provider page into Google's authorized redirect URIs. Do not use /home as Google's provider callback.
4. Enter the Client ID/Secret directly in Supabase's Google provider and enable it. Add the site's /home and recovery destinations to the Supabase allowed redirects as required. No secret values belong in this document/chat/source.
5. Test both owner's Google accounts and an unrelated member account. Owner address alone is not ownership proof.

To support the exact non-blocking email-verification UX later, define an independent verification challenge/state and email-delivery service, or use a provider with a supported separate state. Rate limit challenges, bind them to the verified authenticated user and current email, expire/consume them atomically, and never derive privileged authorization from user-editable metadata. Do not label an implicitly confirmed Supabase email as independently verified.

Supabase confirmation semantics: https://supabase.com/docs/guides/auth/general-configuration

Team resource dashboard:
https://vercel.com/d/dashboard/integrations/supabase/icfg_xBAsiRLwIaJaWzHLsPhtfMF8/resources/store_jl6l7UlgK1A6FJbN

No paid services or real trading were activated in this iteration.
