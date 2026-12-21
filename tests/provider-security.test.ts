import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { providerDestination, providerBoundFetch } from "../artifacts/coyn-booster/src/lib/provider-destination";
import { activateSubscriptionFromReference } from "../artifacts/coyn-booster/src/lib/subscription-activation.server";

const read = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
test("ambient provider keys cannot be resolved to altered or custom endpoints", () => {
  assert.equal(providerDestination("openai", "https://api.openai.com/v1", "https://attacker.invalid/v1"), null);
  assert.equal(providerDestination("openai", "https://api.openai.com/v1", "https://api.openai.com/other"), null);
  assert.equal(providerDestination("custom", "", "https://custom.invalid"), null);
  assert.equal(providerDestination("openai", "https://api.openai.com/v1", "https://api.openai.com/v1/"), "https://api.openai.com/v1");
  assert.equal(providerDestination("bedrock", "https://bedrock-runtime.{region}.amazonaws.com", "https://attacker.invalid", "https://attacker.invalid"), null);
  assert.equal(providerDestination("bedrock", "https://bedrock-runtime.{region}.amazonaws.com", "us-east-1", "us-east-1"), "https://bedrock-runtime.us-east-1.amazonaws.com");
});

test("credential transport rejects origin/path changes before invoking fetch, and forbids redirects", async () => {
  const calls: { url: string; redirect?: RequestRedirect }[] = [];
  const transport: typeof fetch = async (input, init) => { calls.push({ url: String(input), redirect: init?.redirect }); return new Response("{}"); };
  const bound = providerBoundFetch("https://api.openai.com/v1", transport);
  await assert.rejects(bound("https://attacker.invalid/models"));
  await assert.rejects(bound("https://api.openai.com/other/models"));
  await assert.rejects(bound("https://name:password@api.openai.com/v1/models"));
  assert.equal(calls.length, 0);
  await bound("https://api.openai.com/v1/models", { redirect: "follow" });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].redirect, "error");
});

test("Coming soon payment activation cannot contact a provider or duplicate entitlements", async () => {
  const result = await activateSubscriptionFromReference("non-secret-test-reference");
  assert.equal(result.ok, false);
  assert.match(result.message, /atomic fulfillment/);
  const source = read("artifacts/coyn-booster/src/lib/subscription-activation.server.ts");
  assert.ok(!source.includes('.from("payments")'));
  assert.ok(!source.includes('.from("scan_entitlements")'));
});

test("legacy scanner fails closed rather than charging without atomic allowance", () => {
  const source = read("artifacts/coyn-booster/src/routes/api/analyze.ts");
  assert.ok(source.includes("await authenticate(request)"));
  assert.ok(!source.includes("x-rfg-pin"));
  assert.ok(!source.includes("runChartScan"));
  assert.ok(!source.includes("checkAndConsumeScanAllowance"));
  assert.match(source, /status: 503/);
});

test("legacy authentication enforces suspension/profile approval and testimonial schema limits columns", () => {
  const auth = read("artifacts/coyn-booster/src/lib/server-auth.server.ts");
  assert.ok(auth.includes("data.user.banned_until"));
  assert.ok(auth.includes('profile.status !== "approved"'));
  const sql = read(".migration-backup/docs/sql/EAZYXPRO-FULL-SCHEMA.sql");
  assert.ok(!sql.includes("GRANT SELECT ON public.testimonials TO anon"));
  assert.ok(!sql.includes("GRANT SELECT ON public.testimonial_reactions TO anon"));
  assert.ok(sql.includes("REVOKE ALL ON public.testimonials FROM anon, authenticated"));
  const columns = sql.match(/GRANT SELECT \(([^)]+)\) ON public.testimonials/)![1];
  assert.ok(!/\b(email|user_id|reviewed_by)\b/.test(columns));
});
