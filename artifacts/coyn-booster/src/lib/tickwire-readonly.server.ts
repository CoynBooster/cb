export type TickwireReadOnlyStatus =
  | {
      state: "not_configured";
      checkedAt: null;
      missing: string[];
      message: string;
    }
  | {
      state: "connected" | "blocked";
      checkedAt: string;
      errorCode?: string;
      message: string;
      accountVerified: boolean;
      symbols: Array<{ symbol: string; available: boolean; specificationVerified: boolean }>;
    };

type TickwireConfig = {
  key: string;
  accountId: string;
  expectedLogin: string;
  expectedServer: string;
  symbols: string[];
};

type Env = Record<string, string | undefined>;

function readConfig(env: Env):
  | { config: TickwireConfig; missing: []; errorCode?: undefined }
  | { config: null; missing: string[]; errorCode?: string } {
  const names = [
    "TICKWIRE_API_KEY",
    "TICKWIRE_ACCOUNT_ID",
    "CB_TICKWIRE_EXPECTED_LOGIN",
    "CB_TICKWIRE_EXPECTED_SERVER",
    "CB_TICKWIRE_SYMBOLS",
  ];
  const missing = names.filter((name) => !env[name]?.trim());
  if (missing.length) return { config: null, missing };

  const key = env.TICKWIRE_API_KEY!.trim();
  const accountId = env.TICKWIRE_ACCOUNT_ID!.trim();
  const expectedLogin = env.CB_TICKWIRE_EXPECTED_LOGIN!.trim();
  const expectedServer = env.CB_TICKWIRE_EXPECTED_SERVER!.trim();
  const symbols = env.CB_TICKWIRE_SYMBOLS!.split(",").map((value) => value.trim());

  if (!/^tw_ro_[A-Za-z0-9_-]+$/.test(key))
    return { config: null, missing: [], errorCode: "READ_ONLY_KEY_REQUIRED" };
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(accountId) || !/^[0-9]{1,20}$/.test(expectedLogin))
    return { config: null, missing: [], errorCode: "ACCOUNT_BINDING_INVALID" };
  if (!expectedServer || expectedServer.length > 128 || /[\u0000-\u001f]/.test(expectedServer))
    return { config: null, missing: [], errorCode: "SERVER_BINDING_INVALID" };
  if (
    symbols.length < 1 ||
    symbols.length > 2 ||
    new Set(symbols).size !== symbols.length ||
    !/^[A-Za-z0-9._#!+-]{1,32}$/.test(symbols[0] ?? "") ||
    (symbols[1] !== undefined && !/^[A-Za-z0-9._#!+-]{1,32}$/.test(symbols[1])) ||
    !symbols[0].startsWith("XAUUSD") ||
    (symbols[1] !== undefined && !symbols[1].startsWith("BTCUSD"))
  ) {
    return { config: null, missing: [], errorCode: "INVALID_SYMBOLS" };
  }

  return {
    config: { key, accountId, expectedLogin, expectedServer, symbols },
    missing: [],
  };
}

function safeFailure(
  errorCode: string,
  message: string,
  symbols: string[] = [],
  accountVerified = false,
): TickwireReadOnlyStatus {
  return {
    state: "blocked",
    checkedAt: new Date().toISOString(),
    errorCode,
    message,
    accountVerified,
    symbols: symbols.map((symbol) => ({
      symbol,
      available: false,
      specificationVerified: false,
    })),
  };
}

async function readJson(
  url: string,
  key: string,
  fetcher: typeof fetch,
): Promise<{ ok: true; value: unknown } | { ok: false; errorCode: string }> {
  let response: Response;
  try {
    response = await fetcher(url, {
      method: "GET",
      headers: { "auth-token": key, accept: "application/json" },
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    return { ok: false, errorCode: "TICKWIRE_UNREACHABLE" };
  }
  if (response.status === 401 || response.status === 403 || response.status === 404)
    return { ok: false, errorCode: "PROVIDER_AUTH_OR_ACCOUNT_UNAVAILABLE" };
  if (response.status === 429) return { ok: false, errorCode: "PROVIDER_RATE_LIMITED" };
  if (!response.ok) return { ok: false, errorCode: "PROVIDER_READ_REJECTED" };
  try {
    return { ok: true, value: await response.json() };
  } catch {
    return { ok: false, errorCode: "INVALID_PROVIDER_RESPONSE" };
  }
}

function expectedSymbolSpec(value: unknown, symbol: string): boolean {
  if (!value || typeof value !== "object") return false;
  const spec = value as Record<string, unknown>;
  return (
    spec.symbol === symbol &&
    ["minVolume", "maxVolume", "volumeStep"].every(
      (key) => typeof spec[key] === "number" && Number.isFinite(spec[key]) && (spec[key] as number) > 0,
    ) &&
    (spec.minVolume as number) <= (spec.maxVolume as number)
  );
}

/**
 * One manually-triggered, fixed-origin read-only check.
 * The configured account is pinned server-side; no user input can select an account or URL.
 */
export async function checkTickwireReadOnly(
  env: Env,
  fetcher: typeof fetch = fetch,
): Promise<TickwireReadOnlyStatus> {
  const { config, missing, errorCode } = readConfig(env);
  if (!config) {
    if (errorCode)
      return safeFailure(
        errorCode,
        errorCode === "READ_ONLY_KEY_REQUIRED"
          ? "Configure a Tickwire read-only key. Trading keys are not accepted."
          : "Tickwire account and symbol settings need correction.",
      );
    return {
      state: "not_configured",
      checkedAt: null,
      missing,
      message: "Add the Tickwire settings to this website's server environment.",
    };
  }

  const base = `https://api.tickwire.io/users/current/accounts/${encodeURIComponent(config.accountId)}`;
  const account = await readJson(`${base}/account-information`, config.key, fetcher);
  if (!account.ok)
    return safeFailure(
      account.errorCode,
      account.errorCode === "TICKWIRE_UNREACHABLE"
        ? "Tickwire could not be reached."
        : "Tickwire did not confirm the configured account.",
      config.symbols,
    );

  const info = account.value as Record<string, unknown> | null;
  const accountVerified =
    !!info &&
    typeof info === "object" &&
    info.platform === "mt5" &&
    info.type === "ACCOUNT_TRADE_MODE_DEMO" &&
    String(info.login) === config.expectedLogin &&
    info.server === config.expectedServer &&
    typeof info.broker === "string" &&
    info.broker.toLowerCase().includes("exness");
  if (!accountVerified)
    return safeFailure(
      "ACCOUNT_BINDING_MISMATCH",
      "The returned account did not match the configured Exness demo account.",
      config.symbols,
    );

  const available = await readJson(`${base}/symbols`, config.key, fetcher);
  if (!available.ok)
    return safeFailure(
      available.errorCode,
      "Tickwire could not verify the configured symbols.",
      config.symbols,
      true,
    );
  if (!Array.isArray(available.value))
    return safeFailure("INVALID_SYMBOL_LIST", "Tickwire returned an invalid symbol list.", config.symbols, true);

  const results: Array<{
    symbol: string;
    available: boolean;
    specificationVerified: boolean;
  }> = [];
  for (const symbol of config.symbols) {
    const present = available.value.includes(symbol);
    if (!present) {
      results.push({ symbol, available: false, specificationVerified: false });
      continue;
    }
    const spec = await readJson(
      `${base}/symbols/${encodeURIComponent(symbol)}/specification`,
      config.key,
      fetcher,
    );
    results.push({
      symbol,
      available: true,
      specificationVerified: spec.ok && expectedSymbolSpec(spec.value, symbol),
    });
  }

  const allVerified = results.every((item) => item.available && item.specificationVerified);
  return {
    state: allVerified ? "connected" : "blocked",
    checkedAt: new Date().toISOString(),
    ...(allVerified ? {} : { errorCode: "SYMBOL_VERIFICATION_INCOMPLETE" }),
    message: allVerified
      ? "Read-only Tickwire account and configured symbol specifications verified. This check does not stream prices or place trades."
      : "The account is verified, but one or more configured symbols or specifications are unavailable.",
    accountVerified: true,
    symbols: results,
  };
}
