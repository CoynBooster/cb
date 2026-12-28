type Env = Record<string, string | undefined>;

const ACCOUNT_ID = "4b1071a9-2f4c-47b4-a4b7-7f9284efe5a5";
const LOGIN = "486547667";
const SERVER = "Exness-MT5Trial10";
const SYMBOL = "XAUUSDm";
const ACCOUNT_STATES = new Set([
  "created", "standby", "starting", "ready", "executing", "degraded", "offline", "error",
  "invalid_credentials", "needs_2fa", "needs_certificate", "trading_disabled",
]);

function currencyBlocker(currency: string | null): string | null {
  return currency === "USD" ? null : currency
    ? `USD break-even is unsupported for ${currency} account currency. New entries must remain paused.`
    : "Account currency has not been verified; USD break-even cannot be assessed.";
}

export function tickwireSelected(env: Env): boolean {
  return !env.CB_TRADING_PROVIDER?.trim() || env.CB_TRADING_PROVIDER.trim() === "tickwire";
}

export async function checkFxapisReadiness(env: Env, fetcher: typeof fetch = fetch) {
  const blocked = (message: string) => ({
    ok: false, state: "blocked", demoVerified: false, executionReady: false, message,
    currency: null, currencyBlocker: currencyBlocker(null),
  });
  if (env.CB_TRADING_PROVIDER !== "fxapis") return blocked("FXAPIS is not selected.");
  if (env.FXAPIS_ACCOUNT_ID !== ACCOUNT_ID || env.FXAPIS_EXPECTED_LOGIN !== LOGIN ||
      env.FXAPIS_EXPECTED_SERVER !== SERVER || env.FXAPIS_SYMBOL !== SYMBOL) {
    return blocked("FXAPIS account, login, server, or symbol does not match the pinned demo configuration.");
  }
  const key = env.FXAPIS_KEY?.trim();
  if (!key || /[\r\n]/.test(key)) return blocked("FXAPIS_KEY is missing or invalid.");

  const base = `https://api.fxapis.com/v1/accounts/${ACCOUNT_ID}`;
  const get = async (url: string): Promise<Record<string, unknown> | null> => {
    try {
      const response = await fetcher(url, {
        method: "GET",
        headers: { Authorization: `Bearer ${key}`, Accept: "application/json" },
        redirect: "error",
        cache: "no-store",
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) return null;
      const body: unknown = await response.json();
      if (!body || typeof body !== "object" || Array.isArray(body)) return null;
      const data = (body as Record<string, unknown>).data;
      return data && typeof data === "object" && !Array.isArray(data) ? data as Record<string, unknown> : null;
    } catch {
      return null;
    }
  };
  const account = await get(base);
  if (!account || account.id !== ACCOUNT_ID || account.login !== LOGIN ||
      account.server !== SERVER || account.environment !== "demo") {
    return blocked("FXAPIS account identity and demo environment could not be verified.");
  }
  const currency = typeof account.currency === "string" && /^[A-Z]{3}$/.test(account.currency)
    ? account.currency
    : null;
  const status = await get(`${base}/status`);
  if (!status || typeof status.state !== "string") {
    return { ...blocked("FXAPIS account status could not be verified."), demoVerified: true, currency, currencyBlocker: currencyBlocker(currency) };
  }
  return {
    ok: true,
    state: ACCOUNT_STATES.has(status.state) ? status.state : "other",
    demoVerified: true,
    executionReady: false,
    currency,
    currencyBlocker: currencyBlocker(currency),
    message: "FXAPIS reports the pinned demo identity. Trading remains disabled; order, risk and reconciliation integration is not verified.",
  };
}
