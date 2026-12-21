import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";

const root = new URL("../", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), "utf8");
const sha = (path: string) => createHash("sha256").update(readFileSync(new URL(path, root))).digest("hex");

test("root handoff, source boundaries and exact approved brand asset are present", () => {
  for (const path of ["START-HERE.md", "AGENTS.md", "AI-TRADING-ENGINE.md", "HFT-STRATEGY-REQUIREMENTS.md", "MT5-SETUP.md", "DATABASE-MIGRATION.md", "ENVIRONMENT-SETUP.md", "NEXT-STEPS.md"]) {
    assert.ok(read(path).length > 1000, `${path} must contain useful in-repository instructions`);
  }
  for (const path of ["artifacts/coyn-booster/src/server.ts", "artifacts/api-server/src/lib/exness.ts", "workers/mt5-monitor/demo_scalper.py", "workers/mt5-monitor/demo_order_adapter.py", "mt5/CB_MT5_Monitor.mq5"]) {
    assert.ok(existsSync(new URL(path, root)), path);
  }
  assert.equal(sha("artifacts/coyn-booster/public/coyn-booster-mark.svg"), "f24b96278b6a3d2502c2b9ad9eeed4378a9ee094b51885368baac116a3f44a02", "approved branding must not be replaced by consolidation");
  assert.equal(sha("mt5/CB_MT5_Monitor.mq5"), "abba82e1e4a3c927c78af786af575f9d3d6c92945da2b0ff689a6fe9102fabd1", "preserve previously exported MQ5 exactly");
});

test("archive deduplication is auditable and surviving authoritative files match", () => {
  const records = JSON.parse(read("docs/ARCHIVE-DEDUPLICATION.json"));
  const retired = new Set(JSON.parse(read("docs/UNUSED-ASSETS.json")).map((row: { removed: string }) => row.removed));
  assert.equal(records.length, 153);
  for (const row of records) {
    assert.ok(row.removed.startsWith(".migration-backup/"));
    assert.ok(!existsSync(new URL(row.removed, root)), row.removed);
    if (row.retiredUnusedAsset) assert.ok(retired.has(row.authoritative));
    else assert.equal(sha(row.authoritative), row.authoritativeSha256 ?? row.sha256, row.authoritative);
  }
});

test("website SQL baseline preserves the runtime schema exactly", () => {
  const source = read("artifacts/coyn-booster/src/lib/site-api.server.ts");
  const prefix = "await database().query(`CREATE TABLE IF NOT EXISTS public.cb_site_support (";
  const runtime = "CREATE TABLE IF NOT EXISTS public.cb_site_support (" + source.split(prefix)[1].split("`);")[0];
  const baseline = read("lib/db/migrations/20261221_website_schema.sql").split("BEGIN;\n")[1].split("\nCOMMIT;")[0];
  assert.equal(baseline, runtime);
  for (const table of ["cb_site_support", "cb_site_settings", "cb_site_admins", "cb_site_chart_monitors", "cb_site_ai_requests"]) {
    assert.ok(baseline.includes(`ALTER TABLE public.${table} ENABLE ROW LEVEL SECURITY`));
    assert.match(baseline, new RegExp(`REVOKE ALL ON public\\.${table} FROM anon,\\s*authenticated`));
  }
});

test("approved logo references and local README guide links resolve", () => {
  const docs = ["README.md", "START-HERE.md", "AGENTS.md", "NEXT-STEPS.md", "MT5-SETUP.md"];
  for (const doc of docs) {
    for (const match of read(doc).matchAll(/\]\(([^)]+)\)/g)) {
      const path = match[1].split("#")[0];
      if (path && !/^https?:/.test(path)) assert.ok(existsSync(new URL(path, new URL(doc, root))), `${doc}: ${path}`);
    }
  }
  const manifest = JSON.parse(read("artifacts/coyn-booster/public/site.webmanifest"));
  for (const icon of manifest.icons) assert.ok(existsSync(new URL(`artifacts/coyn-booster/public${icon.src}`, root)));
});
