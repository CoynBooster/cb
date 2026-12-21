import { test } from "node:test";
import assert from "node:assert/strict";
import { connectionFeedback } from "../artifacts/coyn-booster/src/lib/connection-status";

test("connection check distinguishes online reports, saved stale binding and no setup", () => {
  assert.match(connectionFeedback({ connected: true, bridgeLive: true, lastReportAt: "2026-12-21T14:50:00Z" }), /Monitoring connected.*Last report:.*Trading is not enabled/);
  assert.match(connectionFeedback({ connected: true, bridgeLive: false, monitoringConfigured: true }), /no fresh MT5 report.*token has not been changed/);
  assert.match(connectionFeedback({ connected: false, bridgeLive: false }), /No account reports yet.*No password or token was changed/);
});

test("malformed report timestamp is not rendered as a successful date", () => {
  const value = connectionFeedback({ connected: true, bridgeLive: true, lastReportAt: "bad-date" });
  assert.ok(!value.includes("Invalid Date"));
  assert.ok(!value.includes("Last report:"));
});
