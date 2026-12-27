import { spawn } from "node:child_process";
import assert from "node:assert/strict";
import { once } from "node:events";
import net from "node:net";

const socket = net.createServer(); socket.listen(0, "127.0.0.1"); await once(socket, "listening");
const port = socket.address().port; await new Promise((resolve) => socket.close(resolve));
const env = { ...process.env, PORT: String(port), HOST: "127.0.0.1", VERCEL_ENV: "preview", CB_PREVIEW_SHOWCASE: "true" };
for (const key of ["CLERK_SECRET_KEY", "CLERK_PUBLISHABLE_KEY", "VITE_CLERK_PUBLISHABLE_KEY", "BACKEND_API_URL"]) delete env[key];
const child = spawn(process.execPath, ["artifacts/coyn-booster/.output/server/index.mjs"], { env, stdio: ["ignore", "ignore", "ignore"] });
const origin = `http://127.0.0.1:${port}`;
try {
  let ready = false;
  for (let i = 0; i < 80; i++) {
    try { await fetch(`${origin}/coyn-booster-mark.svg`); ready = true; break; } catch { await new Promise((resolve) => setTimeout(resolve, 100)); }
  }
  assert.ok(ready);
  const preview = await fetch(`${origin}/preview`);
  assert.equal(preview.status, 200);
  const html = await preview.text();
  assert.match(html, /Layout preview/);
  assert.match(html, />OFFLINE<\/span>/);
  assert.match(html, /CONNECTION UNAVAILABLE/);
  assert.ok(!html.includes("Execution worker:"));
  assert.ok(!html.includes("Verify closed test in MT5 history"));
  assert.ok(!html.includes("Start requests bounded scanning"));
  assert.ok(!html.includes("Windows worker needs"));
  assert.ok(!html.includes("Last heartbeat:"));
  assert.ok(!html.includes("This page didn&#x27;t load"));
  console.log("PASS preview SSR renders without Clerk credentials");
  const root = await fetch(origin, { redirect: "manual" });
  assert.equal(root.status, 302); assert.equal(root.headers.get("location"), `${origin}/preview`);
  for (const path of ["/api/cb/client/state", "/api/cb/client/connect", "/api/cb/client/bot", "/api/admin-users", "/sign-in", "/home"]) {
    const response = await fetch(`${origin}${path}`);
    assert.equal(response.status, 503, `${path} must be blocked in showcase mode`);
    assert.match((await response.json()).error, /disabled/);
  }
  console.log("PASS preview blocks member, authentication and backend/trading endpoints");
} finally {
  if (child.exitCode === null && child.signalCode === null) {
    const exited = once(child, "exit");
    child.kill();
    await exited;
  }
}
