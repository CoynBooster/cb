export function trustedWorkerOrigin(raw: string): URL {
  const url = new URL(raw);
  const loopback = url.protocol === "http:" && url.hostname === "127.0.0.1";
  if ((!loopback && url.protocol !== "https:") || url.username || url.password || url.pathname !== "/" || url.search || url.hash) {
    throw new Error("Use an HTTPS worker origin or same-host http://127.0.0.1 loopback origin.");
  }
  return url;
}
