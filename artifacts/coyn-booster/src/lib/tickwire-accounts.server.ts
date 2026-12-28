import { createHash, randomUUID } from "node:crypto";
import type pg from "pg";
import { z } from "zod";
import {
  getTickwireSession,
  recordTickwireEvent,
  tickwireAccountRef,
  TICKWIRE_LEDGER_DDL,
  updateTickwireSession,
} from "./tickwire-ledger.server";
import type { SanitizedTickwireWebhookEvent } from "./tickwire-webhook.server";

type Env = Record<string, string | undefined>;
type Queryable = Pick<pg.Pool, "query">;
const BASE = "https://api.tickwire.io";

export const TICKWIRE_ACCOUNTS_DDL = `CREATE TABLE IF NOT EXISTS public.cb_tickwire_selected_account (
  id integer PRIMARY KEY CHECK (id=1),
  account_id text NOT NULL,
  login text NOT NULL,
  server text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE public.cb_tickwire_selected_account ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cb_tickwire_selected_account FROM anon, authenticated;
CREATE TABLE IF NOT EXISTS public.cb_tickwire_webhook_events (
  event_id text PRIMARY KEY,
  event_type text NOT NULL,
  account_id text,
  summary text NOT NULL,
  processed boolean NOT NULL DEFAULT false,
  deliveries integer NOT NULL DEFAULT 1,
  received_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE public.cb_tickwire_webhook_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cb_tickwire_webhook_events FROM anon, authenticated;`;

/**
 * Environment for the SELECTED account. Every ledger table is keyed by account id + login + server,
 * so each account gets its own session, orders, settings, certificates and lease.
 * Database errors are thrown: never fall back to a different account.
 */
export async function resolveTickwireEnv(pool: Queryable, env: Env = process.env): Promise<Env> {
  const result = await pool.query(
    "SELECT account_id, login, server FROM public.cb_tickwire_selected_account WHERE id=1",
  );
  const row = result.rows[0];
  if (!row?.account_id) return { ...env };
  return {
    ...env,
    TICKWIRE_ACCOUNT_ID: row.account_id,
    CB_TICKWIRE_EXPECTED_LOGIN: row.login,
    CB_TICKWIRE_EXPECTED_SERVER: row.server,
  };
}

export function tickwireAccountBindingConflict(
  configuredEnv: Env,
  resolvedEnv: Env,
): { configuredAccountId: string; selectedAccountId: string } | null {
  const configured = configuredEnv.TICKWIRE_ACCOUNT_ID?.trim() || "";
  const selected = resolvedEnv.TICKWIRE_ACCOUNT_ID?.trim() || "";
  if (!configured || !selected || configured === selected) return null;
  return { configuredAccountId: configured, selectedAccountId: selected };
}

export class AccountError extends Error {
  constructor(
    message: string,
    readonly status = 409,
    readonly details: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

async function call(
  env: Env,
  keyMode: "read" | "manage",
  path: string,
  fetcher: typeof fetch,
  init: { method?: string; body?: unknown; idempotencyKey?: string } = {},
): Promise<{ status: number; body: any }> {
  const key = (keyMode === "manage" ? env.TICKWIRE_TRADING_API_KEY : env.TICKWIRE_API_KEY || env.TICKWIRE_TRADING_API_KEY)?.trim();
  if (!key) {
    throw new AccountError(
      keyMode === "manage"
        ? "Add TICKWIRE_TRADING_API_KEY (a full tw_live_ key) in Render to manage accounts."
        : "Add TICKWIRE_API_KEY (tw_ro_) in Render to read accounts.",
      503,
    );
  }
  try {
    const response = await fetcher(`${BASE}${path}`, {
      method: init.method || "GET",
      headers: {
        ...(keyMode === "manage" ? { "X-API-Key": key } : { "auth-token": key }),
        accept: "application/json",
        ...(init.body ? { "content-type": "application/json" } : {}),
        ...(init.idempotencyKey ? { "Idempotency-Key": init.idempotencyKey } : {}),
      },
      ...(init.body ? { body: JSON.stringify(init.body) } : {}),
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
    return { status: response.status, body: await response.json().catch(() => null) };
  } catch {
    throw new AccountError("Tickwire could not be reached. Nothing was changed here; check the account list before retrying.", 502);
  }
}

const ok = (status: number) => status >= 200 && status < 300;
const accountPath = (id: string) => `/users/current/accounts/${encodeURIComponent(id)}`;
export const accountIdSchema = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);

export type TickwireAccountSummary = {
  id: string;
  name: string;
  holderName: string | null;
  login: string;
  server: string;
  platform: string;
  state: string;
  connectionStatus: string;
  selected: boolean;
  kind: "demo" | "live" | "unknown";
  currency: string | null;
  balance: number | null;
  equity: number | null;
  freeMargin: number | null;
};

async function listRaw(env: Env, fetcher: typeof fetch): Promise<any[]> {
  const res = await call(env, "read", "/users/current/accounts?limit=100", fetcher);
  const items = Array.isArray(res.body) ? res.body : res.body?.items;
  if (!ok(res.status) || !Array.isArray(items)) {
    throw new AccountError(`Tickwire did not return the account list (HTTP ${res.status}).`, 502);
  }
  return items;
}

export async function listAccounts(pool: Queryable, env: Env, fetcher: typeof fetch = fetch): Promise<TickwireAccountSummary[]> {
  const [items, selected] = await Promise.all([listRaw(env, fetcher), resolveTickwireEnv(pool, env)]);
  return Promise.all(
    items.map(async (item) => {
      const id = String(item._id ?? item.id);
      const summary: TickwireAccountSummary = {
        id,
        name: String(item.name || item.login || id),
        holderName: null,
        login: String(item.login ?? ""),
        server: String(item.server ?? ""),
        platform: String(item.platform ?? ""),
        state: String(item.state ?? "UNKNOWN"),
        connectionStatus: String(item.connectionStatus ?? "UNKNOWN"),
        selected: id === selected.TICKWIRE_ACCOUNT_ID,
        kind: "unknown",
        currency: null,
        balance: null,
        equity: null,
        freeMargin: null,
      };
      if (summary.connectionStatus !== "CONNECTED") return summary;
      const info = await call(env, "read", `${accountPath(id)}/account-information`, fetcher).catch(() => null);
      if (info && ok(info.status) && info.body) {
        const type = String(info.body.type || "");
        summary.kind = type === "ACCOUNT_TRADE_MODE_DEMO" ? "demo" : type === "ACCOUNT_TRADE_MODE_REAL" ? "live" : "unknown";
        summary.holderName = typeof info.body.name === "string" && info.body.name.trim() ? info.body.name.trim() : null;
        summary.currency = typeof info.body.currency === "string" ? info.body.currency : null;
        summary.balance = typeof info.body.balance === "number" ? info.body.balance : null;
        summary.equity = typeof info.body.equity === "number" ? info.body.equity : null;
        summary.freeMargin = typeof info.body.freeMargin === "number" ? info.body.freeMargin : null;
      }
      return summary;
    }),
  );
}

export const newAccountSchema = z
  .object({
    name: z.string().trim().min(1).max(60).optional(),
    login: z.string().trim().regex(/^[0-9]{3,20}$/),
    password: z.string().min(1).max(128),
    server: z.string().trim().regex(/^[A-Za-z0-9 ._()-]{3,128}$/),
  })
  .strict();

/** The password goes straight to Tickwire. It is never stored, logged or returned by Coyn Booster. */
export async function addAccount(env: Env, input: z.infer<typeof newAccountSchema>, fetcher: typeof fetch = fetch) {
  const existing = (await listRaw(env, fetcher)).find(
    (item) => String(item.login) === input.login && item.server === input.server,
  );
  if (existing) throw new AccountError("That login and server is already in your Tickwire list. Select it instead.");
  const res = await call(env, "manage", "/users/current/accounts", fetcher, {
    method: "POST",
    idempotencyKey: `cb-add-${createHash("sha256").update(`${input.login}|${input.server}|${Math.floor(Date.now() / 600_000)}`).digest("hex").slice(0, 32)}`,
    body: {
      name: input.name || `MT5 ${input.login}`,
      login: input.login,
      password: input.password,
      server: input.server,
      platform: "mt5",
    },
  });
  if (!ok(res.status)) {
    const reason = String(res.body?.message || "").split(input.password).join("•••").slice(0, 200);
    throw new AccountError(`Tickwire did not add the account (HTTP ${res.status}). ${reason}`, res.status >= 500 ? 502 : 409);
  }
  return { id: String(res.body?.id ?? ""), state: String(res.body?.state ?? "") };
}

/** Read-only exposure check that also works on live accounts. Null when it cannot be read. */
export async function readExposure(env: Env, id: string, fetcher: typeof fetch = fetch) {
  try {
    const [positions, orders] = await Promise.all([
      call(env, "read", `${accountPath(id)}/positions`, fetcher),
      call(env, "read", `${accountPath(id)}/orders`, fetcher),
    ]);
    if (!ok(positions.status) || !ok(orders.status) || !Array.isArray(positions.body) || !Array.isArray(orders.body)) return null;
    return { positions: positions.body.length, pendingOrders: orders.body.length };
  } catch {
    return null;
  }
}

async function assertSafeToLeave(pool: pg.Pool, env: Env, confirmOpenPositions: boolean, fetcher: typeof fetch) {
  const id = env.TICKWIRE_ACCOUNT_ID?.trim();
  if (!id || !env.CB_TICKWIRE_EXPECTED_LOGIN || !env.CB_TICKWIRE_EXPECTED_SERVER) return;
  await pool.query(TICKWIRE_LEDGER_DDL);
  if ((await getTickwireSession(pool, "owner", env)).running) {
    throw new AccountError("Press Stop Bot first. The bot is still running on the selected account.");
  }
  if (confirmOpenPositions) return;
  const exposure = await readExposure(env, id, fetcher);
  if (exposure && exposure.positions === 0 && exposure.pendingOrders === 0) return;
  const what = exposure
    ? `The current account has ${exposure.positions} open trade(s) and ${exposure.pendingOrders} pending order(s).`
    : "Open trades on the current account could not be checked.";
  throw new AccountError(
    `${what} Nothing will be closed. They stay with your broker, the bot stops managing them (no trailing stop or target), and pending orders can still fill.`,
    409,
    { needsConfirmation: true, previousAccountRef: tickwireAccountRef(env) },
  );
}

export async function selectAccount(
  pool: pg.Pool,
  env: Env,
  id: string,
  confirmOpenPositions = false,
  fetcher: typeof fetch = fetch,
  expectedPreviousAccountRef?: string,
) {
  const item = (await listRaw(env, fetcher)).find((entry) => String(entry._id ?? entry.id) === id);
  if (!item) throw new AccountError("That account is not in your Tickwire list.", 404);
  if (!item.login || !item.server) throw new AccountError("Tickwire has no login and server for that account yet.");
  // Fail closed on demo-only account identity BEFORE switching the active bot account.
  const info = await call(env, "read", `${accountPath(id)}/account-information`, fetcher);
  if (!ok(info.status) || !info.body || info.body.platform !== "mt5" || info.body.type !== "ACCOUNT_TRADE_MODE_DEMO") {
    throw new AccountError("Demo accounts only. Real-money MT5 accounts or unverified account types cannot be selected for the bot.", 403);
  }
  const current = await resolveTickwireEnv(pool, env);
  if (expectedPreviousAccountRef && tickwireAccountRef(current) !== expectedPreviousAccountRef) {
    throw new AccountError("The account binding changed. Review the accounts and try again.");
  }
  if (current.TICKWIRE_ACCOUNT_ID !== id) await assertSafeToLeave(pool, current, confirmOpenPositions, fetcher);
  const next = {
    ...env,
    TICKWIRE_ACCOUNT_ID: id,
    CB_TICKWIRE_EXPECTED_LOGIN: String(item.login),
    CB_TICKWIRE_EXPECTED_SERVER: String(item.server),
  };
  // Switching never starts a bot: the new account always begins stopped.
  if (current.TICKWIRE_ACCOUNT_ID !== id) {
    await pool.query(TICKWIRE_LEDGER_DDL);
    await updateTickwireSession(pool, "owner", () => ({ running: false }), next);
  }
  await pool.query(
    `INSERT INTO public.cb_tickwire_selected_account(id, account_id, login, server) VALUES(1,$1,$2,$3)
     ON CONFLICT(id) DO UPDATE SET account_id=excluded.account_id, login=excluded.login, server=excluded.server, updated_at=now()`,
    [id, String(item.login), String(item.server)],
  );
  return next;
}

export async function synchronizeConfiguredAccount(
  pool: pg.Pool,
  env: Env,
  confirmation: { previousAccountRef: string; configuredAccountId: string } | null = null,
  fetcher: typeof fetch = fetch,
) {
  const configuredAccountId = env.TICKWIRE_ACCOUNT_ID?.trim() || "";
  if (!configuredAccountId) throw new AccountError("TICKWIRE_ACCOUNT_ID is not configured on the server.", 503);
  if (confirmation) {
    const current = await resolveTickwireEnv(pool, env);
    if (confirmation.configuredAccountId !== configuredAccountId || confirmation.previousAccountRef !== tickwireAccountRef(current)) {
      throw new AccountError("The account binding changed. Review the accounts and try again.");
    }
  }
  try {
    return await selectAccount(pool, env, configuredAccountId, confirmation !== null, fetcher, confirmation?.previousAccountRef);
  } catch (error) {
    if (error instanceof AccountError && error.details.needsConfirmation === true) {
      throw new AccountError(error.message, error.status, { ...error.details, configuredAccountId });
    }
    throw error;
  }
}

/** "Disconnect" stops the hosted terminal (undeploy). It never closes trades or deletes the account. */
export async function setAccountDeployment(
  pool: pg.Pool,
  env: Env,
  id: string,
  action: "deploy" | "undeploy",
  confirmOpenPositions = false,
  fetcher: typeof fetch = fetch,
) {
  const info = await call(env, "read", `${accountPath(id)}/account-information`, fetcher);
  if (!ok(info.status) || !info.body || info.body.platform !== "mt5" || info.body.type !== "ACCOUNT_TRADE_MODE_DEMO") {
    throw new AccountError("Demo accounts only. Real-money MT5 accounts or unverified account types cannot be deployed or disconnected.", 403);
  }
  if (action === "undeploy") {
    const current = await resolveTickwireEnv(pool, env);
    if (current.TICKWIRE_ACCOUNT_ID === id) {
      await assertSafeToLeave(pool, current, confirmOpenPositions, fetcher);
    } else if (!confirmOpenPositions) {
      const exposure = await readExposure(env, id, fetcher);
      if (!exposure || exposure.positions > 0 || exposure.pendingOrders > 0) {
        throw new AccountError("That account may have open trades or pending orders. Disconnecting does not close them.", 409, { needsConfirmation: true });
      }
    }
  }
  const res = await call(env, "manage", `${accountPath(id)}/${action}`, fetcher, {
    method: "POST",
    idempotencyKey: `cb-${action}-${randomUUID()}`,
  });
  if (!ok(res.status)) throw new AccountError(`Tickwire did not ${action === "deploy" ? "connect" : "disconnect"} the account (HTTP ${res.status}).`, 502);
}

export function publicWebhookUrl(env: Env): string | null {
  const base = (env.RENDER_EXTERNAL_URL || env.APP_URL || "").trim();
  if (!/^https:\/\/[A-Za-z0-9.-]+(:\d+)?(\/.*)?$/.test(base) || /replit\.dev|localhost/.test(base)) return null;
  return `${new URL(base).origin}/api/tickwire-webhook`;
}

/** Registers (or re-keys) this site's webhook with the secret already stored on the server. */
export async function activateWebhook(env: Env, fetcher: typeof fetch = fetch) {
  const url = publicWebhookUrl(env);
  const secret = env.TICKWIRE_WEBHOOK_SECRET?.trim() || "";
  if (!url) throw new AccountError("Run this from your live Render website (APP_URL must be its https address).");
  if (secret.length < 16) throw new AccountError("Add TICKWIRE_WEBHOOK_SECRET (16 or more random characters) in Render first.");
  const existing = await call(env, "manage", "/v1/webhooks", fetcher);
  const hooks: any[] = Array.isArray(existing.body)
    ? existing.body
    : existing.body?.data ?? existing.body?.webhooks ?? existing.body?.items;
  if (!ok(existing.status) || !Array.isArray(hooks)) throw new AccountError(`Tickwire did not list webhooks (HTTP ${existing.status}).`, 502);
  const matches = hooks.filter((hook) => hook.url === url);
  const step = (path: string, body?: unknown, method = "POST") =>
    call(env, "manage", path, fetcher, {
      method,
      body,
      ...(method === "POST" ? { idempotencyKey: `cb-hook-${randomUUID()}` } : {}),
    });
  // The provider's error text, never our secret.
  const fail = (res: { status: number; body: any }, what: string) => {
    const reason = [res.body?.code, res.body?.message].filter((v) => typeof v === "string").join(": ").split(secret).join("•••").slice(0, 200);
    return new AccountError(`Tickwire did not ${what} (HTTP ${res.status}). ${reason}`, 502);
  };
  if (matches.length === 0) {
    const created = await step("/v1/webhooks", { url, secret });
    if (!ok(created.status)) throw fail(created, "accept the webhook");
    return { url, updated: false };
  }
  // An endpoint made in the Tickwire dashboard may already use this secret: then nothing needs changing.
  for (const hook of matches) {
    const revealed = await step(`/v1/webhooks/${encodeURIComponent(hook.id)}/reveal-secret`, undefined, "GET");
    if (ok(revealed.status) && [revealed.body?.secret, revealed.body?.standardSecret].includes(secret)) {
      if (hook.active === false) {
        const enabled = await step(`/v1/webhooks/${encodeURIComponent(hook.id)}/enable`);
        if (!ok(enabled.status)) throw fail(enabled, "re-enable the webhook");
      }
      return { url, updated: false };
    }
  }
  const first = encodeURIComponent(matches[0].id);
  const rotated = await step(`/v1/webhooks/${first}/rotate-secret`, { secret, overlapHours: 0 });
  if (!ok(rotated.status)) {
    throw fail(rotated, "change the secret. In Render, set TICKWIRE_WEBHOOK_SECRET to the secret Tickwire shows for this endpoint");
  }
  await step(`/v1/webhooks/${first}/enable`);
  // The provider responses contain the secret, so only the URL is returned.
  return { url, updated: true };
}

/** Safe to repeat: the event id de-duplicates retries, and a failed run is processed again. */
export async function processWebhookEvent(
  pool: pg.Pool,
  env: Env,
  event: SanitizedTickwireWebhookEvent,
): Promise<{ duplicate: boolean }> {
  const summary = [event.eventType, event.status].filter(Boolean).join(" · ").slice(0, 300);
  const inserted = await pool.query(
    `INSERT INTO public.cb_tickwire_webhook_events(event_id, event_type, account_id, summary) VALUES($1,$2,$3,$4)
     ON CONFLICT(event_id) DO UPDATE SET deliveries=public.cb_tickwire_webhook_events.deliveries+1
     RETURNING processed`,
    [event.eventId, event.eventType, event.accountId, summary],
  );
  if (inserted.rows[0]?.processed) return { duplicate: true };
  const selected = await resolveTickwireEnv(pool, env);
  if (event.accountId && event.accountId === selected.TICKWIRE_ACCOUNT_ID && selected.CB_TICKWIRE_EXPECTED_LOGIN) {
    await pool.query(TICKWIRE_LEDGER_DDL);
    if (event.eventType === "trade.outcome_unknown") {
      const reason = "Tickwire could not confirm an order. Bot stopped: check MT5, then reconcile.";
      await updateTickwireSession(pool, "webhook", () => ({ running: false, unknownReconcileRequired: true, lastReason: reason, lastSignalSummary: reason }), selected);
    }
    await recordTickwireEvent(pool, null, "webhook", event.eventType, summary, `hook-${event.eventId}` as ReturnType<typeof randomUUID>, selected);
  }
  await pool.query("UPDATE public.cb_tickwire_webhook_events SET processed=true WHERE event_id=$1", [event.eventId]);
  return { duplicate: false };
}

export async function listWebhookEvents(pool: Queryable) {
  const result = await pool.query(
    `SELECT event_type AS "type", summary, deliveries, processed, received_at AS "receivedAt"
     FROM public.cb_tickwire_webhook_events ORDER BY received_at DESC LIMIT 10`,
  );
  return result.rows;
}
