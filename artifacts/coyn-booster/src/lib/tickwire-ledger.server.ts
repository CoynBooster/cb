import { createHash } from "node:crypto";
import type pg from "pg";
import type { BabyPipsSessionId } from "./babypips-timezones";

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
REVOKE ALL ON public.cb_tickwire_account_events FROM anon, authenticated;
CREATE TABLE IF NOT EXISTS public.cb_tickwire_worker_leases (
  account_ref text PRIMARY KEY,
  worker_id text NOT NULL,
  lease_expires_at timestamptz NOT NULL,
  heartbeat_at timestamptz NOT NULL DEFAULT now(),
  last_cycle_summary text);
ALTER TABLE public.cb_tickwire_worker_leases ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cb_tickwire_worker_leases FROM anon, authenticated;
CREATE TABLE IF NOT EXISTS public.cb_tickwire_ai_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_ref text NOT NULL,
  candidate_id text NOT NULL,
  status text NOT NULL CHECK (status IN ('reserved','completed','unavailable')),
  result jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(account_ref,candidate_id));
CREATE INDEX IF NOT EXISTS cb_tickwire_ai_reviews_recent
  ON public.cb_tickwire_ai_reviews(created_at DESC);
ALTER TABLE public.cb_tickwire_ai_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cb_tickwire_ai_reviews FROM anon, authenticated;
CREATE TABLE IF NOT EXISTS public.cb_target_certificates (
  id bigserial PRIMARY KEY,
  account_ref text NOT NULL,
  trader_name text NOT NULL DEFAULT 'Coyn Booster Trader',
  symbol text NOT NULL DEFAULT 'XAUUSD',
  currency text NOT NULL DEFAULT 'USD',
  starting_balance numeric NOT NULL DEFAULT 0,
  ending_balance numeric NOT NULL DEFAULT 0,
  target_amount numeric NOT NULL DEFAULT 0,
  profit_made numeric NOT NULL DEFAULT 0,
  wins integer NOT NULL DEFAULT 0,
  losses integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_cb_target_certs_ref_time
  ON public.cb_target_certificates(account_ref, created_at DESC);
ALTER TABLE public.cb_target_certificates ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cb_target_certificates FROM anon, authenticated;`;

export function tickwireAccountRef(env: Record<string, string | undefined> = process.env): string {
  const values = [env.TICKWIRE_ACCOUNT_ID, env.CB_TICKWIRE_EXPECTED_LOGIN, env.CB_TICKWIRE_EXPECTED_SERVER];
  if (values.some((v) => !v?.trim())) throw new Error("Tickwire account binding is not configured.");
  return createHash("sha256").update(JSON.stringify(values.map((v) => v!.trim()))).digest("hex");
}

export type PairTradeConfig = {
  lot: number;
  orders: number;
  enabled: boolean;
  /** Size each order from balance, equity and free margin instead of the fixed lot. */
  auto?: boolean;
};

export type TickwireSessionRow = {
  running: boolean;
  killSwitchActive: boolean;
  unknownReconcileRequired: boolean;
  riskMode: "LOW_RISK" | "HIGH_RISK_BASKET";
  /** Force local per-trade/basket risk caps on even when optional admin override is off. */
  restrictRiskCaps?: boolean;
  symbol: string;
  watchlist: string[];
  pairLots?: Record<string, number>;
  pairConfig?: Record<string, PairTradeConfig>;
  maxLotSize: number;
  maxTotalOpenOrders?: number;
  maxTotalRiskUsd?: number;
  cooldownMinutes?: number;
  cooldownUntil?: string | null;
  cooldownReason?: string | null;
  dailyLossLimitUsd?: number;
  dailyRealizedLossUsd?: number;
  dailyLossUtcDay?: string | null;
  /** UTC day the daily loss pause measures from, and the closed balance at its first cycle. */
  dayStartUtcDay?: string | null;
  dayStartBalance?: number;
  /** New entries stay paused until this UTC day after the daily loss limit was reached. */
  dailyLossPausedUntilUtcDay?: string | null;
  aiAutoManage?: boolean;
  trailTrigger1R?: number;
  trailTrigger2R?: number;
  profitTargetUsd: number;
  timezone: string;
  trade24Hours: boolean;
  enabledSessions: BabyPipsSessionId[];
  profitLockRatio: number;
  dailyMaxDrawdownPct: number;
  startingBalance: number;
  highWaterMark: number;
  protectedProfitFloor: number;
  dailyLockedUntilUtcDay: string | null;
  /** When the current run was started; closed-trade results are counted from here. */
  sessionStartedAt?: string | null;
  /** Reset Stats hides older logs and certificates from view. Nothing is deleted. */
  statsResetAt?: string | null;
  brokerDemoAcceptedAt: string | null;
  brokerDemoAcceptanceSummary: string | null;
  lastReconciledAt: string | null;
  lastCycleAt: string | null;
  lastSignalSummary: string | null;
  lastReason: string | null;
};

export type TickwireLeaseStatus = {
  workerId: string | null;
  active: boolean;
  leaseExpiresAt: string | null;
  heartbeatAt: string | null;
  lastCycleSummary: string | null;
};

const initialSession = (): TickwireSessionRow => ({
  running: false,
  killSwitchActive: false,
  unknownReconcileRequired: false,
  riskMode: "LOW_RISK",
  restrictRiskCaps: false,
  symbol: "XAUUSD",
  watchlist: [],
  pairLots: { XAUUSD: 0.01 },
  pairConfig: { XAUUSD: { lot: 0.01, orders: 1, enabled: true } },
  maxLotSize: 0.01,
  maxTotalOpenOrders: 6,
  maxTotalRiskUsd: 0,
  cooldownMinutes: 5,
  cooldownUntil: null,
  cooldownReason: null,
  dailyLossLimitUsd: 0,
  dailyRealizedLossUsd: 0,
  dailyLossUtcDay: null,
  dayStartUtcDay: null,
  dayStartBalance: 0,
  dailyLossPausedUntilUtcDay: null,
  aiAutoManage: true,
  trailTrigger1R: 1.0,
  trailTrigger2R: 2.0,
  profitTargetUsd: 0,
  timezone: "Africa/Johannesburg",
  trade24Hours: false,
  enabledSessions: ["LONDON", "NEW_YORK"],
  profitLockRatio: 0.6,
  dailyMaxDrawdownPct: 0.2,
  startingBalance: 0,
  highWaterMark: 0,
  protectedProfitFloor: 0,
  dailyLockedUntilUtcDay: null,
  sessionStartedAt: null,
  statsResetAt: null,
  brokerDemoAcceptedAt: null,
  brokerDemoAcceptanceSummary: null,
  lastReconciledAt: null,
  lastCycleAt: null,
  lastSignalSummary: null,
  lastReason: null,
});

type Queryable = Pick<pg.Pool, "query">;

export async function getTickwireSession(
  db: Queryable,
  _actor: string,
  env: Record<string, string | undefined> = process.env,
): Promise<TickwireSessionRow> {
  const res = await db.query(
    "SELECT state FROM public.cb_tickwire_account_sessions WHERE account_ref=$1",
    [tickwireAccountRef(env)],
  );
  const merged = { ...initialSession(), ...(res.rows[0]?.state ?? {}) };
  if (merged.killSwitchActive || merged.unknownReconcileRequired || !merged.brokerDemoAcceptedAt) {
    merged.running = false;
  }
  return merged;
}

/**
 * Serialize concurrent co-owner & worker mutations using an account-scoped Postgres advisory lock.
 * Uncertainty (`unknownReconcileRequired`) can only be cleared via `clearTickwireKillSwitch`
 * after verifying zero unresolved intents.
 */
export async function updateTickwireSession(
  pool: pg.Pool,
  actor: string,
  update: (current: TickwireSessionRow) => Partial<TickwireSessionRow>,
  env: Record<string, string | undefined> = process.env,
): Promise<TickwireSessionRow> {
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    const ref = tickwireAccountRef(env);
    await db.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [`tickwire:${ref}`]);
    const current = await getTickwireSession(db, actor, env);
    const patch = update(current);
    const next: TickwireSessionRow = { ...current, ...patch };
    next.unknownReconcileRequired ||= current.unknownReconcileRequired;
    next.protectedProfitFloor = Math.max(current.protectedProfitFloor, next.protectedProfitFloor);
    next.highWaterMark = Math.max(current.highWaterMark, next.highWaterMark);
    if (
      next.killSwitchActive ||
      next.unknownReconcileRequired ||
      !next.brokerDemoAcceptedAt
    ) {
      next.running = false;
    }
    await db.query(
      `INSERT INTO public.cb_tickwire_account_sessions(account_ref,state)
       VALUES($1,$2::jsonb) ON CONFLICT(account_ref) DO UPDATE
       SET state=excluded.state,updated_at=now()`,
      [ref, JSON.stringify(next)],
    );
    await db.query("COMMIT");
    return next;
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  } finally {
    db.release();
  }
}

export async function clearTickwireKillSwitch(
  pool: pg.Pool,
  actor: string,
  openPositionCount: number,
  env: Record<string, string | undefined> = process.env,
  pendingOrderCount = 0,
): Promise<{ ok: boolean; session: TickwireSessionRow; message: string; errorCode?: string }> {
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    const ref = tickwireAccountRef(env);
    await db.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [`tickwire:${ref}`]);
    const current = await getTickwireSession(db, actor, env);
    const unresolved = await db.query(
      `SELECT COUNT(*)::int AS cnt FROM public.cb_tickwire_account_intents
       WHERE account_ref=$1 AND status IN ('PENDING','PARTIAL','UNKNOWN')`,
      [ref],
    );
    const unresolvedCount = Number(unresolved.rows[0]?.cnt ?? 0);
    if (unresolvedCount > 0) {
      await db.query("COMMIT");
      return {
        ok: false,
        session: current,
        errorCode: "EXECUTION_REVIEW_REQUIRED",
        message: `${unresolvedCount} previous execution request(s) require broker reconciliation. Review the unresolved execution records in Administration; zero open positions alone cannot resolve them.`,
      };
    }
    if (!Number.isSafeInteger(openPositionCount) || openPositionCount < 0 || !Number.isSafeInteger(pendingOrderCount) || pendingOrderCount < 0 || openPositionCount > 0 || pendingOrderCount > 0) {
      await db.query("COMMIT");
      return {
        ok: false,
        session: current,
        errorCode: "EXPOSURE_OPEN",
        message: "Existing positions or pending orders must be reviewed before resuming. No order was closed, cancelled or submitted.",
      };
    }
    const next: TickwireSessionRow = {
      ...current,
      running: false,
      killSwitchActive: false,
      unknownReconcileRequired: false,
      dailyLockedUntilUtcDay: null,
      startingBalance: 0,
      highWaterMark: 0,
      protectedProfitFloor: 0,
      lastReason: "Kill switch and daily lock cleared after verified 0 open positions and 0 unresolved intents.",
    };
    await db.query(
      `INSERT INTO public.cb_tickwire_account_sessions(account_ref,state)
       VALUES($1,$2::jsonb) ON CONFLICT(account_ref) DO UPDATE
       SET state=excluded.state,updated_at=now()`,
      [ref, JSON.stringify(next)],
    );
    await db.query("COMMIT");
    return { ok: true, session: next, message: next.lastReason! };
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  } finally {
    db.release();
  }
}

export async function recordTickwireEvent(
  pool: Queryable,
  _actor: string | null,
  source: string,
  eventType: string,
  message: string,
  eventId = crypto.randomUUID(),
  env: Record<string, string | undefined> = process.env,
): Promise<boolean> {
  const result = await pool.query(
    `INSERT INTO public.cb_tickwire_account_events
     (account_ref,event_id,event_type,source,message) VALUES($1,$2,$3,$4,$5)
     ON CONFLICT(account_ref,event_id) DO NOTHING RETURNING event_id`,
    [tickwireAccountRef(env), eventId, eventType.slice(0, 64), source.slice(0, 40), message.slice(0, 400)],
  );
  return Boolean(result.rows.length);
}

export async function listTickwireIntents(
  pool: Queryable,
  _actor: string,
  limit = 15,
  env: Record<string, string | undefined> = process.env,
) {
  const result = await pool.query(
    `SELECT idempotency_key AS "idempotencyKey",
            status,broker_order_id AS "brokerOrderId",created_at AS "createdAt"
     FROM public.cb_tickwire_account_intents
     WHERE account_ref=$1 ORDER BY created_at DESC LIMIT $2`,
    [tickwireAccountRef(env), Math.max(1, Math.min(50, limit))],
  );
  return result.rows;
}

export interface TargetCertificateRow {
  id: number;
  traderName: string;
  symbol: string;
  currency: string;
  startingBalance: number;
  endingBalance: number;
  targetAmount: number;
  profitMade: number;
  wins: number;
  losses: number;
  createdAt: string;
}

export async function recordTargetCertificate(
  pool: Queryable,
  cert: Omit<TargetCertificateRow, "id" | "createdAt">,
  env: Record<string, string | undefined> = process.env,
): Promise<void> {
  const ref = tickwireAccountRef(env);
  await pool.query(
    `INSERT INTO public.cb_target_certificates
      (account_ref, trader_name, symbol, currency, starting_balance, ending_balance, target_amount, profit_made, wins, losses)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [
      ref,
      cert.traderName || "Coyn Booster Trader",
      cert.symbol || "XAUUSD",
      cert.currency || "USD",
      cert.startingBalance,
      cert.endingBalance,
      cert.targetAmount,
      cert.profitMade,
      cert.wins,
      cert.losses,
    ],
  );
}

export async function listTargetCertificates(
  pool: Queryable,
  isAdmin: boolean,
  env: Record<string, string | undefined> = process.env,
  since: string | null = null,
): Promise<TargetCertificateRow[]> {
  const ref = tickwireAccountRef(env);
  const query = isAdmin
    ? `SELECT id, trader_name, symbol, currency, starting_balance, ending_balance, target_amount, profit_made, wins, losses, created_at
       FROM public.cb_target_certificates
       WHERE account_ref=$1 AND ($2::timestamptz IS NULL OR created_at > $2::timestamptz)
       ORDER BY created_at DESC LIMIT 50`
    : `SELECT id, trader_name, symbol, currency, starting_balance, ending_balance, target_amount, profit_made, wins, losses, created_at
       FROM public.cb_target_certificates
       WHERE account_ref=$1 AND created_at >= now() - interval '5 days'
         AND ($2::timestamptz IS NULL OR created_at > $2::timestamptz)
       ORDER BY created_at DESC LIMIT 30`;
  const r = await pool.query(query, [ref, since]);
  return r.rows.map((row) => ({
    id: Number(row.id),
    traderName: String(row.trader_name || "Coyn Booster Trader"),
    symbol: String(row.symbol || "XAUUSD"),
    currency: String(row.currency || "USD"),
    startingBalance: Number(row.starting_balance || 0),
    endingBalance: Number(row.ending_balance || 0),
    targetAmount: Number(row.target_amount || 0),
    profitMade: Number(row.profit_made || 0),
    wins: Number(row.wins || 0),
    losses: Number(row.losses || 0),
    createdAt: new Date(row.created_at).toISOString(),
  }));
}

/**
 * Clears what is SHOWN only. Order intents, safety locks, profit floors and records are kept.
 * Refused while the bot is running.
 */
export async function resetTickwireStats(
  pool: pg.Pool,
  actor: string,
  env: Record<string, string | undefined> = process.env,
): Promise<{ ok: boolean; session: TickwireSessionRow }> {
  let running = false;
  const session = await updateTickwireSession(
    pool,
    actor,
    (current) => {
      running = current.running;
      if (running) return {};
      return {
        statsResetAt: new Date().toISOString(),
        sessionStartedAt: null,
        lastSignalSummary: "Stats reset. Ready for a fresh session.",
        lastReason: "Displayed stats and logs cleared.",
      };
    },
    env,
  );
  return { ok: !running, session };
}

export async function listTickwireEvents(
  pool: Queryable,
  _actor: string,
  limit = 20,
  env: Record<string, string | undefined> = process.env,
  since: string | null = null,
) {
  const result = await pool.query(
    `SELECT event_id AS id,source,event_type AS "eventType",
            message,created_at AS "createdAt"
     FROM public.cb_tickwire_account_events
     WHERE account_ref=$1 AND ($3::timestamptz IS NULL OR created_at > $3::timestamptz)
     ORDER BY created_at DESC LIMIT $2`,
    [tickwireAccountRef(env), Math.max(1, Math.min(50, limit)), since],
  );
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
 */
export async function reserveTickwireIntent(
  pool: pg.Pool,
  key: string,
  requestHash: string,
  options: { allowDuringKillSwitch?: boolean; env?: Record<string, string | undefined> } = {},
) {
  if (!/^[\x20-\x7e]{1,255}$/.test(key) || !/^[a-f0-9]{64}$/.test(requestHash)) {
    throw new Error("Invalid intent key or request hash.");
  }
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    const ref = tickwireAccountRef(options.env);
    await db.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [`tickwire:${ref}`]);
    const existing = await db.query(
      `SELECT request_hash,status FROM public.cb_tickwire_account_intents
       WHERE account_ref=$1 AND idempotency_key=$2`,
      [ref, key],
    );
    const pending = await db.query(
      `SELECT 1 FROM public.cb_tickwire_account_intents WHERE account_ref=$1
       AND status IN ('PENDING','PARTIAL','UNKNOWN') LIMIT 1`,
      [ref],
    );
    const session = await getTickwireSession(db, "", options.env);
    const blocked = options.allowDuringKillSwitch
      ? false
      : Boolean(pending.rows.length) || session.killSwitchActive || session.unknownReconcileRequired;
    const decision = reserveDecision(existing.rows[0], requestHash, blocked);
    if (decision === "RESERVED") {
      await db.query(
        `INSERT INTO public.cb_tickwire_account_intents
         (account_ref,idempotency_key,request_hash,status) VALUES($1,$2,$3,'PENDING')`,
        [ref, key, requestHash],
      );
    }
    await db.query("COMMIT");
    return decision;
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  } finally {
    db.release();
  }
}

export async function finalizeTickwireIntent(
  pool: Queryable,
  key: string,
  status: "ACKNOWLEDGED" | "PARTIAL" | "REJECTED" | "UNKNOWN" | "CONFIRMED",
  brokerOrderId?: string | null,
  env: Record<string, string | undefined> = process.env,
) {
  await pool.query(
    `UPDATE public.cb_tickwire_account_intents
     SET status=$3, broker_order_id=COALESCE($4, broker_order_id), updated_at=now()
     WHERE account_ref=$1 AND idempotency_key=$2`,
    [tickwireAccountRef(env), key, status, brokerOrderId ?? null],
  );
}

/**
 * Single-owner Postgres lease for the always-on Render worker.
 * Only one workerId may hold the lease for an account_ref at any moment.
 */
export async function acquireOrRenewTickwireLease(
  pool: Queryable,
  workerId: string,
  ttlMs = 45_000,
  summary?: string,
  env: Record<string, string | undefined> = process.env,
): Promise<boolean> {
  const ref = tickwireAccountRef(env);
  const seconds = Math.max(15, Math.min(300, Math.floor(ttlMs / 1000)));
  const result = await pool.query(
    `INSERT INTO public.cb_tickwire_worker_leases
       (account_ref, worker_id, lease_expires_at, heartbeat_at, last_cycle_summary)
     VALUES ($1, $2, now() + ($3 || ' seconds')::interval, now(), $4)
     ON CONFLICT (account_ref) DO UPDATE
       SET worker_id = excluded.worker_id,
           lease_expires_at = excluded.lease_expires_at,
           heartbeat_at = now(),
           last_cycle_summary = COALESCE(excluded.last_cycle_summary, public.cb_tickwire_worker_leases.last_cycle_summary)
     WHERE public.cb_tickwire_worker_leases.worker_id = $2
        OR public.cb_tickwire_worker_leases.lease_expires_at < now()
     RETURNING worker_id`,
    [ref, workerId, String(seconds), summary ?? null],
  );
  return result.rows.length > 0 && result.rows[0]?.worker_id === workerId;
}

export async function releaseTickwireLease(
  pool: Queryable,
  workerId: string,
  env: Record<string, string | undefined> = process.env,
): Promise<void> {
  await pool.query(
    "DELETE FROM public.cb_tickwire_worker_leases WHERE account_ref=$1 AND worker_id=$2",
    [tickwireAccountRef(env), workerId],
  );
}

export async function getTickwireLease(
  pool: Queryable,
  env: Record<string, string | undefined> = process.env,
): Promise<TickwireLeaseStatus> {
  const result = await pool.query(
    `SELECT worker_id AS "workerId",
            lease_expires_at AS "leaseExpiresAt",
            heartbeat_at AS "heartbeatAt",
            last_cycle_summary AS "lastCycleSummary",
            (lease_expires_at > now()) AS active
     FROM public.cb_tickwire_worker_leases WHERE account_ref=$1`,
    [tickwireAccountRef(env)],
  );
  const row = result.rows[0];
  if (!row) {
    return { workerId: null, active: false, leaseExpiresAt: null, heartbeatAt: null, lastCycleSummary: null };
  }
  return {
    workerId: row.workerId,
    active: Boolean(row.active),
    leaseExpiresAt: row.leaseExpiresAt ? new Date(row.leaseExpiresAt).toISOString() : null,
    heartbeatAt: row.heartbeatAt ? new Date(row.heartbeatAt).toISOString() : null,
    lastCycleSummary: row.lastCycleSummary ?? null,
  };
}

/** Read-only owner diagnostics. Includes old unresolved records outside the recent-intent list. */
export async function listUnresolvedTickwireIntents(
  pool: Queryable,
  env: Record<string, string | undefined> = process.env,
) {
  const r = await pool.query(
    `SELECT idempotency_key AS "idempotencyKey",status,
      broker_order_id AS "brokerOrderId",created_at AS "createdAt",updated_at AS "updatedAt",
      COUNT(*) OVER()::int AS "totalCount"
     FROM public.cb_tickwire_account_intents
     WHERE account_ref=$1 AND status IN ('PENDING','PARTIAL','UNKNOWN')
     ORDER BY created_at ASC LIMIT 50`,
    [tickwireAccountRef(env)],
  );
  return { count: Number(r.rows[0]?.totalCount ?? 0), records: r.rows.map(({ totalCount: _count, ...row }) => row) };
}
