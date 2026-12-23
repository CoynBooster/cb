import { createHash } from "node:crypto";
import type pg from "pg";

// Account-scoped, not one independent executor per administrator.
// Additive only: no legacy journal, credential or user table is changed.
export const TICKWIRE_LEDGER_DDL = `CREATE TABLE IF NOT EXISTS public.cb_tickwire_account_sessions (
  account_ref text PRIMARY KEY,
  state jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE public.cb_tickwire_account_sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cb_tickwire_account_sessions FROM anon, authenticated;
CREATE TABLE IF NOT EXISTS public.cb_tickwire_account_intents (
  account_ref text NOT NULL,
  idempotency_key text NOT NULL,
  request_hash text NOT NULL,
  status text NOT NULL CHECK (status IN ('PENDING','ACKNOWLEDGED','PARTIAL','REJECTED','UNKNOWN','CONFIRMED')),
  broker_order_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(account_ref,idempotency_key));
ALTER TABLE public.cb_tickwire_account_intents ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cb_tickwire_account_intents FROM anon, authenticated;
CREATE TABLE IF NOT EXISTS public.cb_tickwire_account_events (
  account_ref text NOT NULL,
  event_id text NOT NULL,
  event_type text NOT NULL,
  source text NOT NULL,
  message text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(account_ref,event_id));
ALTER TABLE public.cb_tickwire_account_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cb_tickwire_account_events FROM anon, authenticated;`;

export function tickwireAccountRef(env: Record<string, string | undefined> = process.env): string {
  const values = [env.TICKWIRE_ACCOUNT_ID, env.CB_TICKWIRE_EXPECTED_LOGIN, env.CB_TICKWIRE_EXPECTED_SERVER];
  if (values.some(v => !v?.trim())) throw new Error("Tickwire account binding is not configured.");
  return createHash("sha256").update(JSON.stringify(values.map(v => v!.trim()))).digest("hex");
}

export type TickwireSessionRow = {
  running: false;
  killSwitchActive: boolean;
  unknownReconcileRequired: boolean;
  riskMode: "LOW_RISK" | "HIGH_RISK_BASKET";
  symbol: string;
  profitLockRatio: number;
  dailyMaxDrawdownPct: number;
  startingBalance: number;
  highWaterMark: number;
  protectedProfitFloor: number;
  dailyLockedUntilUtcDay: string | null;
  lastReconciledAt: string | null;
  lastReason: string | null;
};

const initialSession = (): TickwireSessionRow => ({
  running: false, killSwitchActive: false, unknownReconcileRequired: false,
  riskMode: "LOW_RISK", symbol: "XAUUSD", profitLockRatio: 0.6, dailyMaxDrawdownPct: 0.03,
  startingBalance: 0, highWaterMark: 0, protectedProfitFloor: 0,
  dailyLockedUntilUtcDay: null, lastReconciledAt: null, lastReason: null,
});

type Queryable = Pick<pg.Pool, "query">;

export async function getTickwireSession(db: Queryable, _actor: string): Promise<TickwireSessionRow> {
  const res = await db.query("SELECT state FROM public.cb_tickwire_account_sessions WHERE account_ref=$1", [tickwireAccountRef()]);
  return { ...initialSession(), ...(res.rows[0]?.state ?? {}), running: false };
}

/**
 * Serialize concurrent co-owner actions. This setup API can stop/disarm but
 * cannot arm an executor that has not been implemented and accepted.
 * Uncertainty may be set here; ONLY independently verified intent evidence may
 * clear it in a future reconciler. A zero-position snapshot is insufficient.
 */
export async function updateTickwireSession(
  pool: pg.Pool,
  actor: string,
  update: (current: TickwireSessionRow) => Partial<TickwireSessionRow>,
): Promise<TickwireSessionRow> {
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    const ref = tickwireAccountRef();
    await db.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [`tickwire:${ref}`]);
    const current = await getTickwireSession(db, actor);
    const next = {
      ...current, ...update(current), running: false as const,
    };
    next.unknownReconcileRequired ||= current.unknownReconcileRequired;
    next.protectedProfitFloor = Math.max(current.protectedProfitFloor, next.protectedProfitFloor);
    next.highWaterMark = Math.max(current.highWaterMark, next.highWaterMark);
    await db.query(`INSERT INTO public.cb_tickwire_account_sessions(account_ref,state)
      VALUES($1,$2::jsonb) ON CONFLICT(account_ref) DO UPDATE
      SET state=excluded.state,updated_at=now()`, [ref, JSON.stringify(next)]);
    await db.query("COMMIT");
    return next;
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  } finally {
    db.release();
  }
}

export async function recordTickwireEvent(
  pool: Queryable, _actor: string | null, source: string, eventType: string, message: string,
  eventId = crypto.randomUUID(),
): Promise<boolean> {
  const result = await pool.query(`INSERT INTO public.cb_tickwire_account_events
    (account_ref,event_id,event_type,source,message) VALUES($1,$2,$3,$4,$5)
    ON CONFLICT(account_ref,event_id) DO NOTHING RETURNING event_id`,
    [tickwireAccountRef(), eventId, eventType.slice(0, 64), source.slice(0, 40), message.slice(0, 400)]);
  return Boolean(result.rows.length);
}

export async function listTickwireIntents(pool: Queryable, _actor: string, limit = 15) {
  const result = await pool.query(`SELECT idempotency_key AS "idempotencyKey",
    status,broker_order_id AS "brokerOrderId",created_at AS "createdAt"
    FROM public.cb_tickwire_account_intents WHERE account_ref=$1 ORDER BY created_at DESC LIMIT $2`,
    [tickwireAccountRef(), Math.max(1, Math.min(50, limit))]);
  return result.rows;
}

export async function listTickwireEvents(pool: Queryable, _actor: string, limit = 20) {
  const result = await pool.query(`SELECT event_id AS id,source,event_type AS "eventType",
    message,created_at AS "createdAt" FROM public.cb_tickwire_account_events
    WHERE account_ref=$1 ORDER BY created_at DESC LIMIT $2`,
    [tickwireAccountRef(), Math.max(1, Math.min(50, limit))]);
  return result.rows;
}

/** Pure replay decision, shared by the durable reservation and regression tests. */
export function reserveDecision(
  existing: { request_hash: string; status: string } | undefined,
  hash: string,
  unresolved: boolean,
): "RESERVED" | "REPLAY" | "CONFLICT" | "BLOCKED" {
  if (existing) return existing.request_hash === hash ? "REPLAY" : "CONFLICT";
  return unresolved ? "BLOCKED" : "RESERVED";
}

/**
 * Reserve BEFORE any provider mutation. A crash leaves PENDING permanently
 * blocking new exposure, even when a provider's idempotency TTL has expired.
 * This is infrastructure only, not an autonomous trading worker.
 */
export async function reserveTickwireIntent(pool: pg.Pool, key: string, requestHash: string) {
  if (!/^[\x20-\x7e]{1,255}$/.test(key) || !/^[a-f0-9]{64}$/.test(requestHash))
    throw new Error("Invalid intent key or request hash.");
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    const ref = tickwireAccountRef();
    await db.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [`tickwire:${ref}`]);
    const existing = await db.query(`SELECT request_hash,status FROM public.cb_tickwire_account_intents
      WHERE account_ref=$1 AND idempotency_key=$2`, [ref, key]);
    const pending = await db.query(`SELECT 1 FROM public.cb_tickwire_account_intents WHERE account_ref=$1
      AND status IN ('PENDING','ACKNOWLEDGED','PARTIAL','UNKNOWN') LIMIT 1`, [ref]);
    const session = await getTickwireSession(db, "");
    const decision = reserveDecision(existing.rows[0], requestHash,
      Boolean(pending.rows.length) || session.killSwitchActive || session.unknownReconcileRequired);
    if (decision === "RESERVED") await db.query(`INSERT INTO public.cb_tickwire_account_intents
      (account_ref,idempotency_key,request_hash,status) VALUES($1,$2,$3,'PENDING')`, [ref, key, requestHash]);
    await db.query("COMMIT");
    return decision;
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  } finally {
    db.release();
  }
}
