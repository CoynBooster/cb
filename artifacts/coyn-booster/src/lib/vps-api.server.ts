import type pg from "pg";
import { newVpsCredential, resultSchema, vpsBindingSchema, vpsCommandSchema, vpsPollSchema, vpsTokenHash, workerFresh } from "./vps-protocol.server";

export const VPS_DDL = `CREATE TABLE IF NOT EXISTS public.cb_vps_workers (
  user_id uuid PRIMARY KEY, account_number text NOT NULL, server text NOT NULL, symbol text NOT NULL,
  token_hash text NOT NULL UNIQUE, stopped boolean NOT NULL DEFAULT true, generation integer NOT NULL DEFAULT 1,
  report jsonb, received_at timestamptz, created_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE public.cb_vps_workers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cb_vps_workers FROM anon,authenticated;
CREATE TABLE IF NOT EXISTS public.cb_vps_commands (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES public.cb_vps_workers(user_id),
  generation integer NOT NULL, kind text NOT NULL, state text NOT NULL DEFAULT 'queued',
  reviewed boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL,
  delivered_at timestamptz, result jsonb);
ALTER TABLE public.cb_vps_commands ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cb_vps_commands FROM anon,authenticated;
CREATE INDEX IF NOT EXISTS cb_vps_commands_owner ON public.cb_vps_commands(user_id,created_at);`;
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "cache-control": "no-store" } });
async function body(request: Request, max: number) {
  // Bounded streaming read, not request.text() followed by a size check.
  if (!request.body) return null;
  const reader = request.body.getReader(); const chunks: Uint8Array[] = []; let size = 0;
  try {
    for (;;) { const { value, done } = await reader.read(); if (done) break; size += value.length; if (size > max) { await reader.cancel(); throw new Error("too_large"); } chunks.push(value); }
    const all = new Uint8Array(size); let offset = 0; for (const c of chunks) { all.set(c, offset); offset += c.length; }
    return JSON.parse(new TextDecoder().decode(all));
  } finally { reader.releaseLock(); }
}

/** Outbound credential path. No cookie/user-supplied UUID selects another worker. */
export async function vpsPoll(request: Request, pool: pg.Pool) {
  if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);
  const token = request.headers.get("x-cb-worker-token") || "";
  if (!/^cbvps_[a-f0-9]{64}$/.test(token)) return json({ error: "Invalid worker credential." }, 401);
  let raw; try { raw = await body(request, 200000); } catch { return json({ error: "Invalid or oversized worker report." }, 400); }
  const parsed = vpsPollSchema.safeParse(raw); if (!parsed.success) return json({ error: "Invalid demo worker report." }, 400);
  const input = parsed.data; const db = await pool.connect();
  try {
    await db.query("BEGIN");
    const found = await db.query(`SELECT w.*,u.banned_until FROM public.cb_vps_workers w JOIN auth.users u ON u.id=w.user_id WHERE token_hash=$1 FOR UPDATE OF w`, [vpsTokenHash(token)]);
    const w = found.rows[0];
    if (!w || w.banned_until && new Date(w.banned_until).getTime() > Date.now()) { await db.query("ROLLBACK"); return json({ error: "Worker credential revoked or unavailable." }, 401); }
    if (w.account_number !== input.accountNumber || w.server !== input.server || w.symbol !== input.symbol) { await db.query("ROLLBACK"); return json({ error: "Worker account binding mismatch." }, 409); }
    if (w.received_at && Date.now()-new Date(w.received_at).getTime()<2000) { await db.query("ROLLBACK"); return json({ error: "Slow down worker polling." }, 429); }
    if (input.result) {
      const result = resultSchema.parse(input.result);
      // ACK may be repeated after lost HTTP response. Never overwrite a finished result.
      await db.query("UPDATE public.cb_vps_commands SET state='finished',result=$1::jsonb WHERE id=$2 AND user_id=$3 AND generation=$4 AND state='delivered'", [JSON.stringify(result), result.commandId, w.user_id, w.generation]);
    }
    const pause = await db.query("SELECT maintenance FROM public.cb_site_settings WHERE id=1");
    const stopped = w.stopped || pause.rows[0]?.maintenance === true;
    await db.query("UPDATE public.cb_vps_workers SET report=$1::jsonb,received_at=now() WHERE user_id=$2", [JSON.stringify(input), w.user_id]);
    // Uncertain/delivered execution locks survive timeouts, server restarts and secret rotation.
    await db.query("UPDATE public.cb_vps_commands SET state='expired' WHERE user_id=$1 AND state='queued' AND expires_at<now()", [w.user_id]);
    let command = null;
    if (input.mt5Connected && !stopped) {
      const pending = await db.query(`SELECT * FROM public.cb_vps_commands WHERE user_id=$1 AND generation=$2 AND state IN ('delivered','queued') ORDER BY created_at LIMIT 1 FOR UPDATE`, [w.user_id, w.generation]);
      const cmd = pending.rows[0];
      if (cmd && new Date(cmd.expires_at).getTime() > Date.now()) {
        await db.query("UPDATE public.cb_vps_commands SET state='delivered',delivered_at=coalesce(delivered_at,now()) WHERE id=$1", [cmd.id]);
        command = { id: cmd.id, kind: cmd.kind, expiresAtMs: new Date(cmd.expires_at).getTime(), accountNumber: w.account_number, server: w.server, symbol: w.symbol, sessionAndNewsReviewed: cmd.reviewed };
      }
    }
    await db.query("COMMIT");
    return json({ version: 1, stopped, command, acknowledgedResultId: input.result?.commandId ?? null, serverTimeMs: Date.now(), realTradingEnabled: false });
  } catch { await db.query("ROLLBACK"); return json({ error: "Worker storage unavailable. No new instruction confirmed." }, 503); }
  finally { db.release(); }
}

/** Called ONLY after existing site API session + owner authorization. */
export async function vpsOwner(request: Request, pool: pg.Pool, user: string) {
  const path = new URL(request.url).pathname;
  if (request.method === "GET") {
    const worker = await pool.query("SELECT account_number,server,symbol,stopped,generation,report,received_at FROM public.cb_vps_workers WHERE user_id=$1", [user]);
    const w = worker.rows[0];
    const commands = await pool.query("SELECT id,kind,state,expires_at,created_at,result FROM public.cb_vps_commands WHERE user_id=$1 ORDER BY created_at DESC LIMIT 20", [user]);
    return json({ configured: Boolean(w), online: workerFresh(w?.received_at), worker: w ?? null, commands: commands.rows, realTradingEnabled: false });
  }
  let raw; try { raw = await body(request, 4096); } catch { return json({ error: "Invalid request." }, 400); }
  const db = await pool.connect();
  try {
    await db.query("BEGIN"); await db.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [`vps:${user}`]);
    const found = await db.query("SELECT * FROM public.cb_vps_workers WHERE user_id=$1 FOR UPDATE", [user]); const w = found.rows[0];
    if (path.endsWith("/credential") && request.method === "POST") {
      const parsed = vpsBindingSchema.safeParse(raw); if (!parsed.success) { await db.query("ROLLBACK"); return json({ error: "Enter your exact personal Exness demo binding." }, 400); }
      const unresolved = await db.query("SELECT 1 FROM public.cb_vps_commands WHERE user_id=$1 AND (state='delivered' OR result->>'status'='UNKNOWN') LIMIT 1", [user]);
      if (unresolved.rows.length) { await db.query("ROLLBACK"); return json({ error: "Unresolved instruction requires reconciliation before changing credentials/binding." }, 409); }
      const fresh = newVpsCredential();
      await db.query(`INSERT INTO public.cb_vps_workers(user_id,account_number,server,symbol,token_hash) VALUES($1,$2,$3,$4,$5)
        ON CONFLICT(user_id) DO UPDATE SET account_number=excluded.account_number,server=excluded.server,symbol=excluded.symbol,token_hash=excluded.token_hash,generation=cb_vps_workers.generation+1,stopped=true,report=NULL,received_at=NULL`, [user, parsed.data.accountNumber, parsed.data.server, parsed.data.symbol, fresh.hash]);
      await db.query("UPDATE public.cb_vps_commands SET state='cancelled' WHERE user_id=$1 AND state='queued'", [user]);
      await db.query("COMMIT"); return json({ token: fresh.token, endpoint: "https://www.coynbooster.site/api/cb/vps/poll", chartTokenChanged: false });
    }
    if (!w) { await db.query("ROLLBACK"); return json({ error: "Configure the worker once first." }, 409); }
    if (path.endsWith("/revoke") && request.method === "POST") {
      await db.query("UPDATE public.cb_vps_workers SET stopped=true,token_hash=$1 WHERE user_id=$2", [newVpsCredential().hash, user]);
      await db.query("UPDATE public.cb_vps_commands SET state='cancelled' WHERE user_id=$1 AND state='queued'", [user]);
      await db.query("COMMIT"); return json({ revoked: true, chartTokenChanged: false, notice: "Future polls rejected. Already-delivered work may complete; manage positions directly in MT5." });
    }
    if (path.endsWith("/stop") && request.method === "POST") {
      await db.query("UPDATE public.cb_vps_workers SET stopped=true WHERE user_id=$1", [user]);
      await db.query("UPDATE public.cb_vps_commands SET state='cancelled' WHERE user_id=$1 AND state='queued'", [user]);
      await db.query("COMMIT"); return json({ stopped: true, notice: "Stops future dispatch. An already-delivered order may finish; this does not flatten positions or acknowledge terminal stop until a worker report arrives." });
    }
    if (path.endsWith("/command") && request.method === "POST") {
      const parsed = vpsCommandSchema.safeParse(raw);
      if (!parsed.success || !workerFresh(w.received_at) || w.report?.mt5Connected !== true) { await db.query("ROLLBACK"); return json({ error: "A fresh matching demo worker and valid manual instruction are required." }, 409); }
      if (parsed.data.kind === "DEMO_ENTRY" && !w.report?.localOrdersEnabled) { await db.query("ROLLBACK"); return json({ error: "VPS local demo execution is disarmed." }, 409); }
      if (parsed.data.kind === "DEMO_ENTRY") {
        const tested = await db.query("SELECT 1 FROM public.cb_vps_commands WHERE user_id=$1 AND kind='DEMO_ENTRY' AND result->>'status'='ACKNOWLEDGED' LIMIT 1", [user]);
        if (tested.rows.length) { await db.query("ROLLBACK"); return json({ error: "One-shot demo entry already acknowledged. Reconcile it before any further execution development." }, 409); }
      }
      const pending = await db.query("SELECT 1 FROM public.cb_vps_commands WHERE user_id=$1 AND (state IN ('queued','delivered') OR result->>'status'='UNKNOWN') LIMIT 1", [user]);
      const quota = await db.query("SELECT count(*)::int n FROM public.cb_vps_commands WHERE user_id=$1 AND created_at>now()-interval '1 hour'", [user]);
      if (pending.rows.length || quota.rows[0].n >= 10) { await db.query("ROLLBACK"); return json({ error: "Pending/uncertain instruction or hourly instruction limit blocks dispatch." }, 409); }
      const row = await db.query("INSERT INTO public.cb_vps_commands(user_id,generation,kind,reviewed,expires_at) VALUES($1,$2,$3,$4,now()+interval '30 seconds') RETURNING id", [user, w.generation, parsed.data.kind, parsed.data.sessionAndNewsReviewed]);
      await db.query("UPDATE public.cb_vps_workers SET stopped=false WHERE user_id=$1", [user]);
      await db.query("COMMIT"); return json({ queued: true, id: row.rows[0].id, notice: "Queued, not executed. Inspect the acknowledged result; WAIT or rejection is valid." }, 202);
    }
    await db.query("ROLLBACK"); return json({ error: "Method not allowed." }, 405);
  } catch { await db.query("ROLLBACK"); return json({ error: "Worker operation was not confirmed." }, 503); }
  finally { db.release(); }
}
