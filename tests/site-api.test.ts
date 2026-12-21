import { test } from "node:test";
import assert from "node:assert/strict";
import { siteApi } from "../artifacts/coyn-booster/src/lib/site-api.server";
for (const path of ["/api/cb/client/state", "/api/cb/support/tickets", "/api/cb/client/bot", "/api/cb/client/connect", "/api/cb/owner/members", "/api/cb/owner/invite", "/api/cb/owner/maintenance", "/api/cb/client/connection-options", "/api/cb/owner/trading-ai", "/api/cb/owner/trading-ai/context", "/api/cb/owner/vps", "/api/cb/owner/vps/credential", "/api/cb/owner/vps/command"]) {
  test(`new website API does not expose ${path} without authentication`, async () => {
    const response = await siteApi(new Request(`https://app.invalid${path}`, { method: path.endsWith("bot") || path.endsWith("connect") ? "POST" : "GET" }));
    assert.equal(response.status, 401);
    assert.equal(response.headers.get("cache-control"), "no-store");
  });
}
test("website API rejects non-bearer credentials without touching broker services", async () => {
  const response = await siteApi(new Request("https://app.invalid/api/cb/client/bot", { headers: { authorization: "Basic ignored" } }));
  assert.equal(response.status, 401);
});
