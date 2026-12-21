export const siteOwnerEmails = ["coynbooster@gmail.com", "karabojosephmaledu@gmail.com"] as const;

// Never use editable user_metadata or an implicitly auto-confirmed email as an
// owner grant. Owner bootstrap requires Google to attest the matching mailbox.
export function isVerifiedSiteOwner(user: { email?: string; identities?: { provider: string; identity_data?: Record<string, unknown> }[]; app_metadata?: Record<string, unknown> }): boolean {
  const email = user.email?.trim().toLowerCase();
  if (!email || !(siteOwnerEmails as readonly string[]).includes(email)) return false;
  return Boolean(user.identities?.some((identity) => identity.provider === "google" &&
    identity.identity_data?.email_verified === true &&
    String(identity.identity_data?.email ?? "").toLowerCase() === email));
}
