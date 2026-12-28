import { createHmac, timingSafeEqual } from "node:crypto";

import { getSessionSecret } from "./supabase-admin.server";

// Same protected session cookie as the rest of the Coyn Booster site.
const SESSION_COOKIE = "cbf_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30;

export interface TickwireAccountConnection {
  accountId: string;
  brokerLabel: string;
  login: string;
  server: string;
  currency: string;
  leverage: number | null;
  balance: number | null;
  equity: number | null;
  freeMargin: number | null;
  margin: number | null;
  platform: string;
  type: string;
  name: string;
  verifiedAt: string;
  active: boolean;
  connectionStatus: "CONNECTED" | "RECONNECT_REQUIRED" | "DISCONNECTED";
  allowLive: false;
}

export interface TickwireAccountSnapshot {
  account: {
    id: string;
    login: string | number;
    server: string;
    name?: string;
    broker?: string;
    currency?: string;
    leverage?: number;
    balance?: number;
    equity?: number;
    margin?: number;
    freeMargin?: number;
    platform?: string;
    type?: string;
    tradeMode?: string;
    connectionStatus?: string;
  } | null;
  positions: Array<Record<string, unknown>>;
  positionsComplete?: boolean;
  orders?: Array<Record<string, unknown>>;
  deals?: Array<Record<string, unknown>>;
  checkedAt: string;
}

interface TickwireEnvelope<T> {
  ok?: boolean;
  data?: T;
  error?: string | { message?: string; code?: string };
  message?: string;
}

function config() {
  const baseUrl = (process.env.TICKWIRE_API_URL || "https://api.tickwire.io").replace(/\/+$/, "");
  const apiKey = process.env.TICKWIRE_API_KEY || "";
  const masterAccountId = process.env.TICKWIRE_MASTER_ACCOUNT_ID || "";
  return { baseUrl, apiKey, masterAccountId };
}

export function tickwireConfigured(): boolean {
  const { apiKey, masterAccountId } = config();
  return Boolean(apiKey && masterAccountId);
}

async function tickwireRequest<T>(
  path: string,
  init: RequestInit = {},
  opts: { authToken?: string; masterManage?: boolean } = {},
): Promise<T> {
  const { baseUrl, apiKey } = config();
  const headers = new Headers(init.headers);
  headers.set("Accept", "application/json");
  if (init.body) headers.set("Content-Type", "application/json");
  if (opts.authToken) {
    headers.set("auth-token", opts.authToken);
    headers.delete("X-API-Key");
  } else {
    headers.set("X-API-Key", apiKey);
    if (opts.masterManage) headers.set("auth-token", apiKey);
  }
  const response = await fetch(`${baseUrl}${path}`, {
    ...init,
    headers,
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  });
  const text = await response.text();
  let body: TickwireEnvelope<T> | T | null = null;
  try {
    body = text ? (JSON.parse(text) as TickwireEnvelope<T> | T) : null;
  } catch {
    body = null;
  }
  if (!response.ok) {
    const env = body as TickwireEnvelope<T> | null;
    const detail =
      typeof env?.error === "string"
        ? env.error
        : env?.error?.message || env?.message || `Tickwire HTTP ${response.status}`;
    throw new Error(detail.slice(0, 220));
  }
  if (body && typeof body === "object" && "data" in body && (body as TickwireEnvelope<T>).data !== undefined) {
    return (body as TickwireEnvelope<T>).data as T;
  }
  return body as T;
}

function base64url(input: string | Buffer): string {
  return Buffer.from(input).toString("base64url");
}

function sign(payload: string): string {
  return createHmac("sha256", getSessionSecret()).update(payload).digest("base64url");
}

export interface TickwireSessionPayload {
  userId: string;
  accountId: string;
  exp: number;
}

export function createTickwireSessionToken(userId: string, accountId: string): string {
  const payload = base64url(JSON.stringify({ userId, accountId, exp: Date.now() + SESSION_TTL_SECONDS * 1000 }));
  return `${payload}.${sign(payload)}`;
}

export function verifyTickwireSessionToken(token: string | undefined | null): TickwireSessionPayload | null {
  if (!token) return null;
  const [payload, signature] = token.split(".");
  if (!payload || !signature) return null;
  const expected = sign(payload);
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as TickwireSessionPayload;
    if (!parsed?.userId || !parsed?.accountId || typeof parsed.exp !== "number" || parsed.exp < Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function readSessionCookie(cookieHeader: string | null, name = SESSION_COOKIE): string | undefined {
  if (!cookieHeader) return undefined;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx < 0) continue;
    if (part.slice(0, idx).trim() === name) return decodeURIComponent(part.slice(idx + 1).trim());
  }
  return undefined;
}

export function readTickwireTokenFromCookieHeader(cookieHeader: string | null): string | undefined {
  const raw = readSessionCookie(cookieHeader, "cb_tw_token");
  return raw ? verifyTickwireSessionToken(raw) ? raw : undefined : undefined;
}

export async function getTickwireCurrentAccount(authToken: string): Promise<TickwireAccountSnapshot> {
  const { masterAccountId } = config();
  const raw = await tickwireRequest<Record<string, unknown>>(
    `/users/current/accounts/${encodeURIComponent(masterAccountId)}`,
    {},
    { authToken },
  );
  const source = (raw && typeof raw === "object" && "account" in raw && raw.account && typeof raw.account === "object"
    ? (raw.account as Record<string, unknown>)
    : raw) || {};
  const num = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
  const str = (v: unknown): string | undefined => (typeof v === "string" && v ? v : undefined);
  const positionsRaw = Array.isArray(source.positions)
    ? source.positions
    : Array.isArray((raw as Record<string, unknown>)?.positions)
      ? ((raw as Record<string, unknown>).positions as unknown[])
      : [];
  const account: TickwireAccountSnapshot["account"] = source.id || source.login
    ? {
        id: String(source.id || masterAccountId),
        login: (source.login as string | number) ?? "",
        server: String(source.server || source.serverName || ""),
        name: str(source.name),
        broker: str(source.broker) || str(source.company),
        currency: str(source.currency) || "USD",
        leverage: num(source.leverage),
        balance: num(source.balance),
        equity: num(source.equity),
        margin: num(source.margin),
        freeMargin: num(source.freeMargin) ?? num(source.marginFree),
        platform: str(source.platform) || "mt5",
        type: str(source.type) || str(source.tradeMode) || "ACCOUNT_TRADE_MODE_DEMO",
        tradeMode: str(source.tradeMode) || str(source.type),
        connectionStatus: str(source.connectionStatus) || str(source.state),
      }
    : null;
  return {
    account,
    positions: positionsRaw.filter((p): p is Record<string, unknown> => Boolean(p && typeof p === "object")),
    positionsComplete: source.positionsComplete !== false,
    checkedAt: new Date().toISOString(),
  };
}

export function isPinnedMt5Demo(
  snapshot: TickwireAccountSnapshot,
  expected: { login: string | number; server: string },
): { ok: boolean; reason?: string } {
  const acct = snapshot.account;
  if (!acct) return { ok: false, reason: "MT5 account details are not available yet." };
  const platform = String(acct.platform || "mt5").toLowerCase();
  const mode = String(acct.type || acct.tradeMode || "").toUpperCase();
  const loginOk = String(acct.login) === String(expected.login);
  const serverOk = String(acct.server) === String(expected.server);
  if (platform !== "mt5") return { ok: false, reason: `Platform ${platform} is not MT5.` };
  if (mode !== "ACCOUNT_TRADE_MODE_DEMO") {
    return { ok: false, reason: `Only MT5 demo accounts are allowed (reported mode: ${mode || "unknown"}).` };
  }
  if (!loginOk || !serverOk) {
    return { ok: false, reason: "Account login/server does not match the pinned demo account." };
  }
  return { ok: true };
}

export function toTickwireConnection(
  userId: string,
  snapshot: TickwireAccountSnapshot,
  brokerLabel: string,
): TickwireAccountConnection | null {
  const a = snapshot.account;
  if (!a) return null;
  const pin = isPinnedMt5Demo(snapshot, { login: a.login, server: a.server });
  return {
    accountId: String(a.id),
    brokerLabel: brokerLabel || a.broker || "MT5 Demo",
    login: String(a.login),
    server: a.server,
    currency: a.currency || "USD",
    leverage: a.leverage ?? null,
    balance: a.balance ?? null,
    equity: a.equity ?? null,
    freeMargin: a.freeMargin ?? null,
    margin: a.margin ?? null,
    platform: a.platform || "mt5",
    type: a.type || "",
    name: a.name || "",
    verifiedAt: snapshot.checkedAt,
    active: pin.ok,
    connectionStatus: pin.ok ? "CONNECTED" : "RECONNECT_REQUIRED",
    allowLive: false,
  };
}

export async function connectTickwireAccount(input: {
  userId: string;
  login: string;
  password: string;
  server: string;
  brokerLabel: string;
  brokerCode?: string;
}): Promise<{ token: string; connection: TickwireAccountConnection; snapshot: TickwireAccountSnapshot }> {
  const { baseUrl, masterAccountId } = config();
  if (!masterAccountId) throw new Error("Tickwire master account is not configured on the server.");
  const response = await fetch(`${baseUrl}/users/current/accounts/${encodeURIComponent(masterAccountId)}/connect`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      "X-API-Key": config().apiKey,
      "auth-token": config().apiKey,
    },
    body: JSON.stringify({
      login: input.login,
      password: input.password,
      server: input.server,
      platform: "mt5",
    }),
    signal: AbortSignal.timeout(45_000),
  });
  const body = (await response.json().catch(() => null)) as Record<string, unknown> | null;
  if (!response.ok) {
    const msg =
      (body && typeof body.message === "string" && body.message) ||
      (body && typeof body.error === "string" && body.error) ||
      `Broker connection failed (HTTP ${response.status}).`;
    throw new Error(msg.slice(0, 240));
  }
  const tokenCandidate =
    (typeof body?.token === "string" && body.token) ||
    (typeof (body?.data as Record<string, unknown> | undefined)?.token === "string"
      ? String((body?.data as Record<string, unknown>).token)
      : "") ||
    (typeof (body?.auth as Record<string, unknown> | undefined)?.token === "string"
      ? String((body?.auth as Record<string, unknown>).token)
      : "");
  if (!tokenCandidate) {
    throw new Error("Broker did not return a session token for this login.");
  }
  const snapshot = await getTickwireCurrentAccount(tokenCandidate);
  const pin = isPinnedMt5Demo(snapshot, { login: input.login, server: input.server });
  if (!pin.ok) {
    throw new Error(pin.reason || "Account is not an approved MT5 demo account.");
  }
  const connection = toTickwireConnection(input.userId, snapshot, input.brokerLabel);
  if (!connection) throw new Error("Could not read MT5 account details.");
  const sessionToken = createTickwireSessionToken(input.userId, connection.accountId);
  return { token: sessionToken, connection, snapshot };
}

export async function fetchTickwirePositions(token: string): Promise<Record<string, unknown>[]> {
  const snap = await getTickwireCurrentAccount(token);
  return snap.positions;
}

export type FetchLike = typeof fetch;
