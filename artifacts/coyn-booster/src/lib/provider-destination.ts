/** Bind ambient/stored credentials to built-in destinations. No browser host overrides. */
export function providerDestination(id: string, builtIn: string, override?: string, region = "us-east-1"): string | null {
  if (id === "bedrock") {
    if (!/^[a-z]{2}(?:-[a-z]+)+-[0-9]+$/.test(region)) return null;
    builtIn = builtIn.replace("{region}", region);
    // Bedrock settings historically carry a region, not a free-form host.
    if (override && override !== region) return null;
  } else if (override && override.replace(/\/+$/, "") !== builtIn.replace(/\/+$/, "")) {
    return null;
  }
  if (!builtIn) return null; // Custom endpoints need independently provisioned origin-bound credentials.
  try {
    const url = new URL(builtIn);
    if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) return null;
    return url.toString().replace(/\/+$/, "");
  } catch { return null; }
}

/** Never follow a redirect while carrying provider credentials, even on same host. */
export function providerBoundFetch(baseURL: string, transport: typeof fetch = fetch): typeof fetch {
  const base = new URL(baseURL);
  return async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.protocol !== "https:" || url.username || url.password || url.origin !== base.origin ||
        !(url.pathname === base.pathname || url.pathname.startsWith(`${base.pathname.replace(/\/$/, "")}/`))) {
      throw new Error("Provider destination is not authorized.");
    }
    return transport(input, { ...init, redirect: "error" });
  };
}
