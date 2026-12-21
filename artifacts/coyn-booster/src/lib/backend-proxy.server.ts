const PREFIXES = ["/api/cb/", "/api/__clerk/"];
export function isBackendPath(path: string): boolean {
  return path === "/api/__clerk" || PREFIXES.some((prefix) => path.startsWith(prefix));
}

// The browser keeps same-origin cookies. Only the fixed, operator-configured
// backend receives them; never accept a target URL from a request or follow a
// redirect carrying a member's credentials.
export async function proxyBackend(request: Request): Promise<Response> {
  const unavailable = () => Response.json({ error: "Trading backend is not configured or unavailable." }, { status: 503 });
  const base = process.env.BACKEND_API_URL;
  if (!base) return unavailable();
  const target = new URL(base);
  if (target.username || target.password || target.search || target.hash || target.pathname !== "/" ||
      (target.protocol !== "https:" && !(process.env.NODE_ENV !== "production" && target.hostname === "localhost" && target.protocol === "http:"))) return unavailable();
  const incoming = new URL(request.url);
  target.pathname = incoming.pathname;
  target.search = incoming.search;
  const headers = new Headers();
  for (const key of ["cookie", "authorization", "content-type", "accept", "origin", "x-cb-bridge-token"]) {
    const value = request.headers.get(key);
    if (value) headers.set(key, value);
  }
  headers.set("x-forwarded-host", incoming.host);
  headers.set("x-forwarded-proto", incoming.protocol.slice(0, -1));
  const body = ["GET", "HEAD"].includes(request.method) ? undefined : await request.arrayBuffer();
  if (body && body.byteLength > 1024 * 1024) return Response.json({ error: "Request too large." }, { status: 413 });
  try {
    const upstream = await fetch(target, { method: request.method, headers, body, redirect: "manual", signal: AbortSignal.timeout(120_000) });
    // Do not forward an unexpected redirect to another origin or return a cached
    // member snapshot from an intermediary.
    if (upstream.status >= 300 && upstream.status < 400) return unavailable();
    const responseHeaders = new Headers(upstream.headers);
    for (const key of ["connection", "transfer-encoding", "content-length", "content-encoding"]) responseHeaders.delete(key);
    responseHeaders.set("cache-control", "no-store");
    return new Response(upstream.body, { status: upstream.status, headers: responseHeaders });
  } catch { return unavailable(); }
}
