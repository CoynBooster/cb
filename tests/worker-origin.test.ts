import { test } from "node:test";
import assert from "node:assert/strict";
import { trustedWorkerOrigin } from "../artifacts/api-server/src/lib/worker-origin";
test("same-host private worker can use loopback HTTP", () => assert.equal(trustedWorkerOrigin("http://127.0.0.1:8090").hostname, "127.0.0.1"));
test("external worker must use HTTPS without URL credentials or paths", () => {
  assert.equal(trustedWorkerOrigin("https://worker.invalid").protocol, "https:");
  for (const raw of ["http://worker.invalid", "http://102.130.126.36:8090", "http://127.0.0.1.evil.invalid:8090", "https://user:password@worker.invalid", "https://worker.invalid/connect", "https://worker.invalid?x=1"]) assert.throws(() => trustedWorkerOrigin(raw));
});
