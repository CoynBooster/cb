import { spawn } from "node:child_process";
import assert from "node:assert/strict";
import { once } from "node:events";
import net from "node:net";

// Run from repository root after the Node-preset frontend build. This catches
// the legacy index.html shadowing SSR/API routes, which a build alone missed.
// Check the current Supabase handler, with the old Clerk route still guarded.
const socket = net.createServer();
socket.listen(0, "127.0.0.1");
await once(socket, "listening");
const port = socket.address().port;
await new Promise((resolve) => socket.close(resolve));
const env = { ...process.env, PORT: String(port), HOST: "127.0.0.1" };
delete env.BACKEND_API_URL;
const child = spawn(process.execPath, ["artifacts/coyn-booster/.output/server/index.mjs"], { env, stdio: ["ignore", "ignore", "ignore"] });
const origin = `http://127.0.0.1:${port}`;
try {
  let ready = false;
  for (let i = 0; i < 60; i++) {
    try { await fetch(`${origin}/coyn-booster-mark.svg`); ready = true; break; }
    catch { await new Promise((resolve) => setTimeout(resolve, 100)); }
  }
  assert.ok(ready, "Built frontend did not start");
  // Active /api/cb routes are now Supabase-authenticated website handlers,
  // not the legacy separate backend proxy. Anonymous calls must be JSON 401.
  for (const path of ["/api/cb/brokers", "/api/cb/client/state", "/api/cb/client/bot"]) {
    const response = await fetch(`${origin}${path}`);
    assert.equal(response.status, 401, `${path} must reach website auth, not an SPA or 404`);
    assert.match((await response.json()).error, /sign in/i);
    console.log(`PASS ${path}: authenticated JSON boundary`);
  }
  const ownerTickwire = await fetch(`${origin}/api/cb/owner/tickwire-status`);
  assert.equal(ownerTickwire.status, 401, "Owner Tickwire account status must require website authentication");
  assert.match((await ownerTickwire.json()).error, /sign in/i);
  const ownerFxapis = await fetch(`${origin}/api/cb/owner/fxapis-readiness`);
  assert.equal(ownerFxapis.status, 401, "FXAPIS readiness must require website authentication");
  assert.match((await ownerFxapis.json()).error, /sign in/i);
  const ownerTickwireEngine = await fetch(`${origin}/api/cb/owner/tickwire-engine`);
  assert.equal(ownerTickwireEngine.status, 401, "Owner Tickwire engine status must require website authentication");
  assert.match((await ownerTickwireEngine.json()).error, /sign in/i);
  const tickwireWebhook = await fetch(`${origin}/api/tickwire-webhook`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ id: "evt_1", type: "webhook.test" }),
  });
  assert.ok([401, 503].includes(tickwireWebhook.status), "Unsigned Tickwire webhook must fail closed");
  const tickwire = await fetch(`${origin}/api/tickwire-status`);
  assert.equal(tickwire.status, 401, "Tickwire account status must require owner authentication");
  assert.match(tickwire.headers.get("content-type") ?? "", /application\/json/);
  const tickwireBody = await tickwire.json();
  assert.equal(tickwireBody.state, "blocked");
  assert.equal(tickwireBody.errorCode, "SIGN_IN_REQUIRED");
  console.log("PASS Tickwire status requires authentication");
  const legacy = await fetch(`${origin}/api/__clerk/v1/environment`);
  assert.equal(legacy.status, 503);
  assert.match((await legacy.json()).error, /backend/i);
  const heartbeat = await fetch(`${origin}/api/cb/bridge/heartbeat`, { method: "POST" });
  assert.equal(heartbeat.status, 401);
  assert.match((await heartbeat.json()).error, /token/i);
  const oldAdmin = await fetch(`${origin}/admin`);
  assert.equal(oldAdmin.status, 404);
  const preview = await fetch(`${origin}/preview`);
  assert.equal(preview.status, 404, "showcase must not be exposed in actual app mode");
  for (const headers of [{}, { "x-rfg-pin": "ignored-legacy-pin" }]) {
    const response = await fetch(`${origin}/api/analyze`, { method: "POST", headers });
    assert.equal(response.status, 401, "legacy scan must not accept a guest/PIN bypass");
  }
  const checkout = await fetch(`${origin}/api/paystack-checkout`, { method: "POST" });
  assert.equal(checkout.status, 503, "Coming soon payments must not charge");
  console.log("PASS legacy scans require authentication and checkout stays unavailable");
  const vps = await fetch(`${origin}/api/cb/vps/poll`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
  assert.equal(vps.status, 401);
  assert.match((await vps.json()).error, /credential/i);
  console.log("PASS outbound VPS endpoint rejects missing credentials before storage");
  const home = await fetch(origin);
  const html = await home.text();
  assert.equal(home.status, 200);
  assert.match(html, /property="og:image"[^>]*content="https:\/\/www\.coynbooster\.site\/coyn-booster-social-v1\.png"/);
  const social = await fetch(`${origin}/coyn-booster-social-v1.png`);
  assert.equal(social.status, 200);
  assert.match(social.headers.get("content-type") ?? "", /image\/png/);
  console.log("PASS SSR social metadata and served Coyn Booster image");
  const logo = await fetch(`${origin}/coyn-booster-mark.svg`);
  assert.equal(logo.status, 200);
  assert.match(await logo.text(), /<svg/);
  console.log("PASS built brand asset: 200 SVG");
} finally {
  child.kill();
  await once(child, "exit");
}
