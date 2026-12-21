import { test } from "node:test";
import assert from "node:assert/strict";
import { isVerifiedSiteOwner } from "../artifacts/coyn-booster/src/lib/site-owners";
const email = "coynbooster@gmail.com";
test("unverified or auto-confirmed email and editable role metadata never grants owner", () => {
  assert.equal(isVerifiedSiteOwner({ email }), false);
  assert.equal(isVerifiedSiteOwner({ email, app_metadata: { role: "owner" } }), false);
  assert.equal(isVerifiedSiteOwner({ email, identities: [{ provider: "email", identity_data: { email_verified: true, email } }] }), false);
});
test("matching Google-verified mailbox grants only the two requested owners", () => {
  const identity = (e: string, verified = true) => [{ provider: "google", identity_data: { email: e, email_verified: verified } }];
  assert.equal(isVerifiedSiteOwner({ email, identities: identity(email) }), true);
  const second = "karabojosephmaledu@gmail.com";
  assert.equal(isVerifiedSiteOwner({ email: second, identities: identity(second) }), true);
  assert.equal(isVerifiedSiteOwner({ email, identities: identity(email, false) }), false);
  assert.equal(isVerifiedSiteOwner({ email, identities: identity("other@gmail.com") }), false);
  assert.equal(isVerifiedSiteOwner({ email: "other@gmail.com", identities: identity("other@gmail.com") }), false);
});
