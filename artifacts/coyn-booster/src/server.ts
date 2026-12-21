import { siteApi } from "./lib/site-api.server";
import { isBackendPath, proxyBackend } from "./lib/backend-proxy.server";
import WebSocket from "ws";
if (typeof globalThis.WebSocket === "undefined") {
  (globalThis as any).WebSocket = WebSocket;
}

import "./lib/error-capture";

import { consumeLastCapturedError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";

type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};

let serverEntryPromise: Promise<ServerEntry> | undefined;

async function getServerEntry(): Promise<ServerEntry> {
  if (!serverEntryPromise) {
    serverEntryPromise = import("@tanstack/react-start/server-entry").then(
      (m) => (m.default ?? m) as ServerEntry,
    );
  }
  return serverEntryPromise;
}

// h3 swallows in-handler throws into a normal 500 Response with body
// {"unhandled":true,"message":"HTTPError"} — try/catch alone never fires for those.
async function normalizeCatastrophicSsrResponse(response: Response): Promise<Response> {
  if (response.status < 500) return response;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return response;

  const body = await response.clone().text();
  if (!isH3SwallowedErrorBody(body)) return response;

  console.error(consumeLastCapturedError() ?? new Error(`h3 swallowed SSR error: ${body}`));
  return new Response(renderErrorPage(), {
    status: 500,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

function isH3SwallowedErrorBody(body: string): boolean {
  try {
    const payload = JSON.parse(body) as { unhandled?: unknown; message?: unknown };
    return payload.unhandled === true && payload.message === "HTTPError";
  } catch {
    return false;
  }
}

export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    try {
      const pathname = new URL(request.url).pathname;
      if (pathname === "/admin" || pathname.startsWith("/admin/")) return new Response("Not found", { status: 404, headers: { "cache-control": "no-store" } });
      const showcase = process.env.VERCEL_ENV === "preview" && process.env.CB_PREVIEW_SHOWCASE === "true";
      if (showcase) {
        if (pathname === "/") return Response.redirect(new URL("/preview", request.url), 302);
        if (pathname !== "/preview") return Response.json({ error: "Interactive preview only. Authentication, account data and trading endpoints are disabled." }, { status: 503 });
      } else if (pathname === "/preview") {
        return new Response("Not found", { status: 404 });
      }
      if (pathname === "/health") {
        const result = await siteApi(new Request(new URL("/api/cb/site/status", request.url)));
        const status = await result.json();
        return new Response(`<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Coyn Booster status</title><body style="font-family:system-ui;background:#050505;color:#fff;padding:32px"><h1>Website status</h1><h2>Authentication ${status.authConfigured ? "configured" : "unavailable"}</h2><h2>Database ${status.databaseReachable ? "connected" : "unavailable"}</h2><p>Trading disabled</p><a href="/" style="color:#34d399">Home</a></body></html>`, { status: result.status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
      }
      if (pathname.startsWith("/api/cb/")) return await siteApi(request);
      if (isBackendPath(new URL(request.url).pathname)) return await proxyBackend(request);
      const handler = await getServerEntry();
      const response = await handler.fetch(request, env, ctx);
      return await normalizeCatastrophicSsrResponse(response);
    } catch (error) {
      console.error(error);
      return new Response(renderErrorPage(), {
        status: 500,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }
  },
};
