import { blockingCommandSql, executionBlock } from "./vps-start-status";
import { sessionTransition, startSessionSchema } from "./scalping-session.server";
import type pg from "pg";
import { siteOwnerEmails } from "./site-owners";
import { z } from "zod";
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

// A website-only review cannot release the independent Windows journal.
async function journalBlock(db: pg.Pool | pg.PoolClient, user: string, report: {journal?:string;error?:string}|null) {
  const journal = report?.journal;
  const reviewed = journal?.startsWith('reviewed:') ? journal.slice(9) : '';
  const mismatch = await db.query(`SELECT id FROM public.cb_vps_commands WHERE user_id=$1
    AND result->>'status'='REVIEWED_NO_ORDER' LIMIT 2`,[user]);
  const matched = mismatch.rows.length === 1 && mismatch.rows[0].id === reviewed;
  let commandId = matched ? undefined : mismatch.rows[0]?.id ?? (reviewed || undefined);
  if (!journal && !commandId) {
    const latest = await db.query(`SELECT id,result->>'reason' AS reason FROM public.cb_vps_commands
      WHERE user_id=$1 AND kind IN ('DEMO_ENTRY','DEMO_TEST_ORDER') ORDER BY created_at DESC LIMIT 1`,[user]);
    if (latest.rows[0]?.reason==='DUPLICATE_OR_UNCERTAIN') commandId=latest.rows[0].id;
  }
  if (!commandId && journal!=='locked' && report?.error!=='RECONCILIATION_REQUIRED') return null;
  return { code:'UNCERTAIN_EXECUTION' as const, commandId,
    message:'The Windows worker has not confirmed the trade journal is clear. Stop new instructions and review the local journal before retrying. No new order will be queued.' };
}

/** Outbound credential path. No cookie/user-supplied UUID selects another worker. */
async function burstLimit(db: pg.PoolClient, user: string, local: number | undefined) {
  const settings = await db.query(`SELECT m.mode, p.max_orders FROM public.cb_owner_execution_modes m
    LEFT JOIN public.cb_site_trade_policy p ON p.id=1 WHERE m.user_id=$1`, [user]);
  if (settings.rows[0]?.mode !== 'hft_tick') return 0;
  if (!local) return -1;
  return Math.min(6,local,Number(settings.rows[0].max_orders)||1);
}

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
    const minPollGapMs = input.result ? 250 : 750;
    if (w.received_at && Date.now()-new Date(w.received_at).getTime()<minPollGapMs) { await db.query("ROLLBACK"); return json({ error: "Slow down worker polling." }, 429); }
    if (input.result) {
      const result = resultSchema.parse(input.result);
      if (result.status === "RECONCILED") {
        // Never trust browser screenshots or a free-form target receipt. This is
        // the dedicated bound worker answering a server-issued reconciliation.
        const issued=await db.query("SELECT * FROM public.cb_vps_commands WHERE id=$1 AND user_id=$2 AND generation=$3 AND kind='RECONCILE' AND state IN ('delivered','finished') FOR UPDATE",[result.commandId,w.user_id,w.generation]);
        const expected=issued.rows[0];
        const target=expected?.state === 'finished' ? expected.result?.targetCommandId : expected?.result?.reconcileTarget;
        if (!target || target!==result.targetCommandId || !result.positionId || !result.closedVolume || !result.closedAtMs || result.closedAtMs>Date.now() || result.netProfit===undefined || result.reason!=="CLOSED_BROKER_HISTORY") throw new Error('Invalid reconciliation receipt');
        if (expected.state === 'finished' && ['targetCommandId','order','deal','positionId','closedVolume','closedAtMs','netProfit'].some(key => expected.result?.[key] !== result[key as keyof typeof result])) throw new Error('Conflicting reconciliation replay');
        const original=await db.query("SELECT result FROM public.cb_vps_commands WHERE id=$1 AND user_id=$2 AND result->>'status'='ACKNOWLEDGED' FOR UPDATE",[target,w.user_id]);
        const old=original.rows[0]?.result;
        if (!old || old.order!==result.order || old.deal!==result.deal || old.volume!==result.closedVolume) throw new Error('Mismatched acknowledged trade');
        await db.query("UPDATE public.cb_vps_commands SET result=result || $1::jsonb WHERE id=$2 AND user_id=$3",[JSON.stringify({lifecycle:'CLOSED',reconciledBy:result.commandId,positionId:result.positionId,closedAtMs:result.closedAtMs,closedVolume:result.closedVolume,netProfit:result.netProfit}),target,w.user_id]);
      }
      // ACK may be repeated after lost HTTP response. Never overwrite a finished result.
      await db.query("UPDATE public.cb_vps_commands SET state='finished',result=coalesce(result,'{}'::jsonb) || $1::jsonb WHERE id=$2 AND user_id=$3 AND generation=$4 AND state='delivered'", [JSON.stringify(result), result.commandId, w.user_id, w.generation]);
    }
    const pause = await db.query("SELECT maintenance FROM public.cb_site_settings WHERE id=1");
    // Only the authenticated worker supplies this assertion, never the owner UI.
    const header=request.headers.get('x-cb-journal') ?? '';
    const journal=/^(clear|locked|reviewed:[a-f0-9-]{36})$/.test(header) ? header : undefined;
    const trail = request.headers.get('x-cb-trail') ?? '';
    const trailStatus = /^(READY|WATCHING|LOCKED|UNVERIFIED|REJECTED|STALE|DISARMED|UNAVAILABLE)$/.test(trail) ? trail : undefined;
    const limit=request.headers.get('x-cb-basket') ?? '';
    const basketLimit=/^[1-6]$/.test(limit) ? Number(limit) : undefined;
    const storedReport={...input,journal,trailStatus,basketLimit};
    const locked=await journalBlock(db,w.user_id,storedReport);
    const rejected=input.result?.reason==='DUPLICATE_OR_UNCERTAIN' || input.result?.status==='UNKNOWN';
    let stopped = w.stopped || pause.rows[0]?.maintenance === true || Boolean(locked) || rejected;
    if ((locked || rejected) && !w.stopped) {
      await db.query('UPDATE public.cb_vps_workers SET stopped=true WHERE user_id=$1',[w.user_id]);
      await db.query("UPDATE public.cb_vps_commands SET state='cancelled' WHERE user_id=$1 AND state='queued'",[w.user_id]);
    }
    await db.query("UPDATE public.cb_vps_workers SET report=$1::jsonb,received_at=now() WHERE user_id=$2", [JSON.stringify(storedReport), w.user_id]);
    // Uncertain/delivered execution locks survive timeouts, server restarts and secret rotation.
    await db.query("UPDATE public.cb_vps_commands SET state='expired' WHERE user_id=$1 AND state='queued' AND expires_at<now()", [w.user_id]);
    const sessions = await db.query("SELECT * FROM public.cb_vps_scan_sessions WHERE user_id=$1 FOR UPDATE", [w.user_id]);
    const session = sessions.rows[0];
    const burst=session?.state==='scanning' ? await burstLimit(db,w.user_id,basketLimit) : 0;
    if (session?.state === "scanning") {
      let next = sessionTransition({ state: session.state, expiresAt: session.expires_at, generation: session.generation, workerBootId: session.worker_boot_id, untilStop: session.run_until_stop === true },
        { generation: w.generation, bootId: input.bootId, stopped, connected: input.mt5Connected });
      if (burst<0 || (burst>0 && !['READY','WATCHING','LOCKED'].includes(trailStatus??'') && !session.active_entry && input.result?.status!=='ACKNOWLEDGED')) next='local_disarmed';
      if (!workerFresh(w.received_at)) next="connection_lost";
      const prior = await db.query("SELECT id,kind,state,result,expires_at FROM public.cb_vps_commands WHERE user_id=$1 AND created_at >= $2 ORDER BY created_at DESC LIMIT 1", [w.user_id,session.started_at]);
      const previous = prior.rows[0];
      if(session.repeat_enabled && (!input.localOrdersEnabled || !input.repeatEnabled || !input.capabilities?.includes('demo-repeat-v1'))) next='local_disarmed';
      if(previous?.state==='delivered' && new Date(previous.expires_at).getTime()<=Date.now()) next='acknowledgement_required';
      // A repeat run keeps ONE position: ACK -> watch -> verified close -> next bar.
      // UNKNOWN/rejection still ends run; Stop/restart/disconnect always wins.
      let activeEntry=session.active_entry as string|null;
      if (next==='scanning' && session.repeat_enabled && previous?.state==='finished') {
        const status=previous.result?.status;
        if(status==='ACKNOWLEDGED' && previous.kind==='DEMO_ENTRY' && !activeEntry){
          activeEntry=previous.id;
          await db.query("UPDATE public.cb_vps_scan_sessions SET active_entry=$1,last_watch=NULL,last_reason='Position opened; monitoring broker SL/TP' WHERE user_id=$2",[activeEntry,w.user_id]);
        } else if(!['WAIT','ACKNOWLEDGED','RECONCILED'].includes(status)) next='blocked';
      } else if (next === 'scanning' && previous?.state === "finished" && previous.result?.status !== "WAIT") next = previous.result?.status === "ACKNOWLEDGED" ? "entry_acknowledged" : "blocked";
      if (previous?.state === "delivered" && !input.result && Date.now()-new Date(w.received_at || 0).getTime()>45000) next="connection_lost";
      if (next !== "scanning") {
        stopped=true;
        await db.query("UPDATE public.cb_vps_workers SET stopped=true WHERE user_id=$1",[w.user_id]);
        await db.query("UPDATE public.cb_vps_scan_sessions SET state=$1,last_reason=$2 WHERE user_id=$3", [next,previous?.result?.reason ?? next,w.user_id]);
        await db.query("UPDATE public.cb_vps_commands SET state='cancelled' WHERE user_id=$1 AND state='queued'",[w.user_id]);
      } else {
        const active = await db.query("SELECT 1 FROM public.cb_vps_commands WHERE user_id=$1 AND (state IN ('queued','delivered') OR result->>'status'='UNKNOWN') LIMIT 1",[w.user_id]);
        const bar=input.market?.m1.at(-1)?.time;
        let justClosed=false;
        if(session.repeat_enabled && activeEntry && !active.rows.length){
          const tracked=await db.query("SELECT result FROM public.cb_vps_commands WHERE id=$1 AND user_id=$2",[activeEntry,w.user_id]);
          const trade=tracked.rows[0]?.result;
          if(trade?.status!=='ACKNOWLEDGED')throw new Error('Tracked acknowledgement missing');
          if(trade.lifecycle==='CLOSED'){
            activeEntry=null;justClosed=true;
            await db.query("UPDATE public.cb_vps_scan_sessions SET active_entry=NULL,last_bar=$1,last_reason='Closed position verified; waiting for next candle' WHERE user_id=$2",[bar??null,w.user_id]);
          }else if(!session.last_watch || Date.now()-new Date(session.last_watch).getTime()>=(burst>0?1500:10000)){
            await db.query("INSERT INTO public.cb_vps_commands(user_id,generation,kind,reviewed,expires_at,result) VALUES($1,$2,'RECONCILE',false,now()+interval '20 seconds',$3::jsonb)",[w.user_id,w.generation,JSON.stringify({reconcileTarget:activeEntry,watchOpen:true})]);
            await db.query("UPDATE public.cb_vps_scan_sessions SET last_watch=now(),last_reason='Monitoring tracked position and broker history' WHERE user_id=$1",[w.user_id]);
          }
        }
        if (!activeEntry && !justClosed && !active.rows.length && bar && (burst>0 || bar!==Number(session.last_bar)) && bar*1000+60000<=Date.now() && Date.now()-(bar*1000+60000)<90000) {
          await db.query("INSERT INTO public.cb_vps_commands(user_id,generation,kind,reviewed,expires_at) VALUES($1,$2,'DEMO_ENTRY',true,CASE WHEN $4::boolean THEN now()+interval '20 seconds' ELSE least($3::timestamptz,now()+interval '20 seconds') END)",[w.user_id,w.generation,session.expires_at,session.run_until_stop === true]);
          await db.query("UPDATE public.cb_vps_scan_sessions SET last_bar=$1,last_reason='Evaluating closed M1 candle' WHERE user_id=$2",[bar,w.user_id]);
        }
      }
    }
    let command = null;
    if (input.mt5Connected) {
      const pending = await db.query(`SELECT * FROM public.cb_vps_commands WHERE user_id=$1 AND generation=$2 AND state IN ('delivered','queued') ORDER BY created_at LIMIT 1 FOR UPDATE`, [w.user_id, w.generation]);
      const cmd = pending.rows[0];
      if (cmd && !locked && !rejected && (!stopped || cmd.kind === 'RECONCILE') && new Date(cmd.expires_at).getTime() > Date.now()) {
        await db.query("UPDATE public.cb_vps_commands SET state='delivered',delivered_at=coalesce(delivered_at,now()) WHERE id=$1", [cmd.id]);
        command = { id: cmd.id, kind: cmd.kind, expiresAtMs: new Date(cmd.expires_at).getTime(), accountNumber: w.account_number, server: w.server, symbol: w.symbol, sessionAndNewsReviewed: cmd.reviewed, ...(cmd.kind === "RECONCILE" ? {targetCommandId:cmd.result?.reconcileTarget,...(cmd.result?.watchOpen === true?{watchOpen:true}:{})} : {}), ...(session?.state === "scanning" && cmd.kind === "DEMO_ENTRY" ? { ...(burst>0 ? {burst} : {}), requestedLots: session.requested_lots, workerBootId: session.worker_boot_id } : {}) };
      }
    }
    await db.query("COMMIT");
    return json({ version: 1, stopped, command, acknowledgedResultId: input.result?.commandId ?? null, serverTimeMs: Date.now(), realTradingEnabled: false });
  } catch { await db.query("ROLLBACK"); return json({ error: "Worker storage unavailable. No new instruction confirmed." }, 503); }
  finally { db.release(); }
}

/**
 * Resolves the effective worker owner row for verified co-owners.
 * Regular members always stay strictly scoped to their own user_id.
 * Verified permanent owners who share the exact same bound MT5 account/server/symbol
 * (or have not created a duplicate empty row) automatically see and control the live
 * co-owner worker without rotating tokens or duplicating VPS installs.
 */
export async function resolveOwnerWorkerUserId(
  pool: Pick<pg.Pool, "query">,
  user: string,
  permanentOwner = false,
): Promise<string> {
  if (!permanentOwner) return user;
  const ownRes = await pool.query(
    "SELECT user_id,account_number,server,symbol,received_at FROM public.cb_vps_workers WHERE user_id=$1",
    [user],
  );
  const own = ownRes.rows[0];
  if (own && workerFresh(own.received_at)) return user;
  const coOwnerRes = own
    ? await pool.query(
        `SELECT w.user_id,w.received_at FROM public.cb_vps_workers w
         JOIN auth.users u ON u.id=w.user_id
         WHERE LOWER(u.email) = ANY($1::text[])
           AND w.account_number=$2 AND w.server=$3 AND w.symbol=$4
           AND w.received_at IS NOT NULL
         ORDER BY w.received_at DESC LIMIT 1`,
        [[...siteOwnerEmails], own.account_number, own.server, own.symbol],
      )
    : await pool.query(
        `SELECT w.user_id,w.received_at FROM public.cb_vps_workers w
         JOIN auth.users u ON u.id=w.user_id
         WHERE LOWER(u.email) = ANY($1::text[])
           AND w.received_at IS NOT NULL
         ORDER BY w.received_at DESC LIMIT 1`,
        [[...siteOwnerEmails]],
      );
  const live = coOwnerRes.rows[0];
  if (live && workerFresh(live.received_at)) return live.user_id;
  return user;
}

/** Called ONLY after existing site API session + owner authorization. */
export async function vpsOwner(request: Request, pool: pg.Pool, user: string, permanentOwner = false) {
  const path = new URL(request.url).pathname;
  const targetUser = await resolveOwnerWorkerUserId(pool, user, permanentOwner);
  if (request.method === "GET") {
    const worker = await pool.query("SELECT account_number,server,symbol,stopped,generation,report,received_at FROM public.cb_vps_workers WHERE user_id=$1", [targetUser]);
    const w = worker.rows[0];
    const commands = await pool.query("SELECT id,kind,state,expires_at,created_at,result FROM public.cb_vps_commands WHERE user_id=$1 ORDER BY created_at DESC LIMIT 20", [targetUser]);
    const scan = await pool.query("SELECT id,state,expires_at,requested_lots,last_reason,run_until_stop,repeat_enabled,active_entry,started_at FROM public.cb_vps_scan_sessions WHERE user_id=$1",[targetUser]);
    const blockers = await pool.query(blockingCommandSql, [targetUser]);
    const settings = await pool.query("SELECT maintenance FROM public.cb_site_settings WHERE id=1");
    const block=await journalBlock(pool,targetUser,w?.report) ?? executionBlock(settings.rows[0]?.maintenance === true,blockers.rows[0]);
    const activeRun=scan.rows[0]?.repeat_enabled===true && scan.rows[0]?.state==='scanning';
    const ownTracked=block?.code==='ONE_SHOT_COMPLETE' && activeRun && scan.rows[0]?.active_entry===block.commandId;
    const managed=block?.code==='PENDING_INSTRUCTION' && activeRun ? await pool.query("SELECT 1 FROM public.cb_vps_commands WHERE id=$1 AND user_id=$2 AND generation=$3 AND created_at >= $4 AND state IN ('queued','delivered') AND kind IN ('DEMO_ENTRY','RECONCILE')",[block.commandId,targetUser,w?.generation,scan.rows[0].started_at]) : {rows:[]};
    return json({ serverTimeMs: Date.now(), startBlock: ownTracked || managed.rows.length ?null:block, scanSession: scan.rows[0] ?? null, configured: Boolean(w), online: workerFresh(w?.received_at), worker: w ?? null, commands: commands.rows, realTradingEnabled: false });
  }
  let raw; try { raw = await body(request, 4096); } catch { return json({ error: "Invalid request." }, 400); }
  const db = await pool.connect();
  try {
    await db.query("BEGIN"); await db.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [`vps:${targetUser}`]);
    const found = await db.query("SELECT * FROM public.cb_vps_workers WHERE user_id=$1 FOR UPDATE", [targetUser]); const w = found.rows[0];
    if (w && request.method==='POST' && /\/(command|session|reconcile|credential)$/.test(path)) {
      const block=await journalBlock(db,targetUser,w.report);
      if (block) {await db.query('ROLLBACK');return json({error:block.message,code:block.code,block},409);}
    }
    if (path.endsWith("/reconcile") && request.method === "POST") {
      const parsed=z.object({targetCommandId:z.string().uuid()}).strict().safeParse(raw);
      if(!parsed.success || !w || !workerFresh(w.received_at) || !w.report?.mt5Connected || !w.report?.capabilities?.includes('closed-trade-v1')){
        await db.query('ROLLBACK');return json({error:'A fresh reconciliation-capable worker is required. No order or saved credentials changed.'},409);
      }
      const active=await db.query("SELECT 1 FROM public.cb_vps_commands WHERE user_id=$1 AND (state IN ('queued','delivered') OR result->>'status'='UNKNOWN') LIMIT 1",[targetUser]);
      if(active.rows.length){await db.query('ROLLBACK');return json({error:'Pending or uncertain instruction must be inspected first. No reconciliation dispatched.'},409);}
      const old=await db.query("SELECT result FROM public.cb_vps_commands WHERE id=$1 AND user_id=$2 AND result->>'status'='ACKNOWLEDGED' FOR UPDATE",[parsed.data.targetCommandId,targetUser]);
      if(!old.rows[0] || old.rows[0].result?.lifecycle==='CLOSED') {await db.query('ROLLBACK');return json({error:'Select an unreconciled acknowledged trade belonging to this account.'},409);}
      const quota=await db.query("SELECT count(*)::int n FROM public.cb_vps_commands WHERE user_id=$1 AND created_at>now()-interval '1 hour' AND NOT (kind='RECONCILE' AND coalesce(result->>'watchOpen','false')='true')",[targetUser]);
      if(quota.rows[0]?.n>=10){await db.query('ROLLBACK');return json({error:'Hourly instruction limit reached. No reconciliation sent.'},429);}
      await db.query("UPDATE public.cb_vps_scan_sessions SET state='stopped' WHERE user_id=$1",[targetUser]);
      await db.query("UPDATE public.cb_vps_workers SET stopped=true WHERE user_id=$1",[targetUser]);
      const queued=await db.query("INSERT INTO public.cb_vps_commands(user_id,generation,kind,reviewed,expires_at,result) VALUES($1,$2,'RECONCILE',false,now()+interval '30 seconds',$3::jsonb) RETURNING id",[targetUser,w.generation,JSON.stringify({reconcileTarget:parsed.data.targetCommandId})]);
      await db.query('COMMIT');return json({queued:true,id:queued.rows[0].id,notice:'Read-only closed-trade check queued. No order will be sent and trading remains stopped.'},202);
    }
    if (path.endsWith("/session") && request.method === "POST") {
      const input=startSessionSchema.safeParse(raw);
      if (!input.success || !w || !workerFresh(w.received_at) || !w.report?.mt5Connected || !w.report?.localOrdersEnabled || !w.report?.capabilities?.includes("bounded-scan-v1") || !w.report?.bootId) {
        await db.query("ROLLBACK"); return json({error:"Updated connected worker with local execution authorization and current session/news review required. Existing connection is unchanged."},409);
      }
      const cap=await burstLimit(db,targetUser,w.report.basketLimit);
      if(cap<0 || (cap>0 && w.report.trailStatus!=='READY')){
        await db.query('ROLLBACK');return json({error:'Updated demo worker with trailing ready required before starting.'},409);
      }
      if(input.data.repeatUntilStop && (!w.report?.repeatEnabled || !w.report?.capabilities?.includes('demo-repeat-v1'))){await db.query('ROLLBACK');return json({error:'Updated locally authorized repeat-demo worker required. Existing session unchanged.'},409);}
      const unresolved=await db.query(blockingCommandSql,[targetUser]);
      const maintenance=await db.query("SELECT maintenance FROM public.cb_site_settings WHERE id=1");
      const block=executionBlock(maintenance.rows[0]?.maintenance === true,unresolved.rows[0]);
      if (block) {await db.query("ROLLBACK");return json({error:block.message,code:block.code,block},409);}
      // Unknown/malformed blocking storage must still fail closed.
      if (unresolved.rows.length) {await db.query("ROLLBACK");return json({error:"Existing instruction requires manual review. No session started.",code:"EXECUTION_REVIEW"},409);}
      await db.query(`INSERT INTO public.cb_vps_scan_sessions(user_id,generation,worker_boot_id,requested_lots,expires_at,run_until_stop,repeat_enabled) VALUES($1,$2,$3,$4,now()+interval '10 minutes',true,$5)
        ON CONFLICT(user_id) DO UPDATE SET id=gen_random_uuid(),generation=excluded.generation,worker_boot_id=excluded.worker_boot_id,requested_lots=excluded.requested_lots,state='scanning',started_at=now(),expires_at=excluded.expires_at,last_bar=NULL,last_reason=NULL,run_until_stop=true,repeat_enabled=excluded.repeat_enabled,active_entry=NULL,last_watch=NULL`,[targetUser,w.generation,w.report.bootId,input.data.requestedLots,input.data.repeatUntilStop]);
      await db.query("UPDATE public.cb_vps_workers SET stopped=false WHERE user_id=$1",[targetUser]);
      await db.query("COMMIT");return json({started:true,notice:"Scanning continues when this page is closed. Stop or a safety/connection failure ends the session. Repeat mode waits for verified closure before new entry. No trade is guaranteed."},202);
    }
    if (path.endsWith("/credential") && request.method === "POST") {
      const parsed = vpsBindingSchema.safeParse(raw); if (!parsed.success) { await db.query("ROLLBACK"); return json({ error: "Enter your exact personal Exness demo binding." }, 400); }
      const unresolved = await db.query("SELECT 1 FROM public.cb_vps_commands WHERE user_id=$1 AND (state='delivered' OR result->>'status'='UNKNOWN') LIMIT 1", [targetUser]);
      if (unresolved.rows.length) { await db.query("ROLLBACK"); return json({ error: "Unresolved instruction requires reconciliation before changing credentials/binding." }, 409); }
      await db.query("UPDATE public.cb_vps_scan_sessions SET state='stopped' WHERE user_id=$1",[targetUser]);
      const fresh = newVpsCredential();
      await db.query(`INSERT INTO public.cb_vps_workers(user_id,account_number,server,symbol,token_hash) VALUES($1,$2,$3,$4,$5)
        ON CONFLICT(user_id) DO UPDATE SET account_number=excluded.account_number,server=excluded.server,symbol=excluded.symbol,token_hash=excluded.token_hash,generation=cb_vps_workers.generation+1,stopped=true,report=NULL,received_at=NULL`, [targetUser, parsed.data.accountNumber, parsed.data.server, parsed.data.symbol, fresh.hash]);
      await db.query("UPDATE public.cb_vps_commands SET state='cancelled' WHERE user_id=$1 AND state='queued'", [targetUser]);
      await db.query("COMMIT"); return json({ token: fresh.token, endpoint: "https://www.coynbooster.site/api/cb/vps/poll", chartTokenChanged: false });
    }
    if (!w) { await db.query("ROLLBACK"); return json({ error: "Configure the worker once first." }, 409); }
    if (path.endsWith("/revoke") && request.method === "POST") {
      await db.query("UPDATE public.cb_vps_scan_sessions SET state='stopped' WHERE user_id=$1",[targetUser]);
      await db.query("UPDATE public.cb_vps_workers SET stopped=true,token_hash=$1 WHERE user_id=$2", [newVpsCredential().hash, targetUser]);
      await db.query("UPDATE public.cb_vps_commands SET state='cancelled' WHERE user_id=$1 AND state='queued'", [targetUser]);
      await db.query("COMMIT"); return json({ revoked: true, chartTokenChanged: false, notice: "Future polls rejected. Already-delivered work may complete; manage positions directly in MT5." });
    }
    if (path.endsWith("/stop") && request.method === "POST") {
      await db.query("UPDATE public.cb_vps_scan_sessions SET state='stopped' WHERE user_id=$1",[targetUser]);
      await db.query("UPDATE public.cb_vps_workers SET stopped=true WHERE user_id=$1", [targetUser]);
      await db.query("UPDATE public.cb_vps_commands SET state='cancelled' WHERE user_id=$1 AND state='queued'", [targetUser]);
      await db.query("COMMIT"); return json({ stopped: true, notice: "Stops future dispatch. An already-delivered order may finish; this does not flatten positions or acknowledge terminal stop until a worker report arrives." });
    }
    if (path.endsWith("/command") && request.method === "POST") {
      const running=await db.query("SELECT 1 FROM public.cb_vps_scan_sessions WHERE user_id=$1 AND state='scanning' AND (run_until_stop OR expires_at>now())",[targetUser]);
      if (running.rows.length) {await db.query("ROLLBACK");return json({error:"Stop the scanning session before queuing a separate instruction."},409);}
      const parsed = vpsCommandSchema.safeParse(raw);
      if (!parsed.success || !workerFresh(w.received_at) || w.report?.mt5Connected !== true) { await db.query("ROLLBACK"); return json({ error: "A fresh matching demo worker and valid manual instruction are required." }, 409); }
      const isOrderCmd = parsed.data.kind === "DEMO_ENTRY" || parsed.data.kind === "DEMO_TEST_ORDER";
      if (isOrderCmd && !w.report?.localOrdersEnabled) { await db.query("ROLLBACK"); return json({ error: "VPS local demo execution is disarmed." }, 409); }
      if (isOrderCmd) {
        const tested = await db.query("SELECT 1 FROM public.cb_vps_commands WHERE user_id=$1 AND kind IN ('DEMO_ENTRY','DEMO_TEST_ORDER') AND result->>'status'='ACKNOWLEDGED' AND coalesce(result->>'lifecycle','')!='CLOSED' LIMIT 1", [targetUser]);
        if (tested.rows.length) { await db.query("ROLLBACK"); return json({ error: "One-shot demo entry already acknowledged. Reconcile it before any further execution development." }, 409); }
      }
      const pending = await db.query("SELECT 1 FROM public.cb_vps_commands WHERE user_id=$1 AND (state IN ('queued','delivered') OR result->>'status'='UNKNOWN') LIMIT 1", [targetUser]);
      const quota = await db.query("SELECT count(*)::int n FROM public.cb_vps_commands WHERE user_id=$1 AND created_at>now()-interval '1 hour' AND NOT (kind='RECONCILE' AND coalesce(result->>'watchOpen','false')='true')", [targetUser]);
      if (pending.rows.length || quota.rows[0].n >= 10) { await db.query("ROLLBACK"); return json({ error: "Pending/uncertain instruction or hourly instruction limit blocks dispatch." }, 409); }
      const row = await db.query("INSERT INTO public.cb_vps_commands(user_id,generation,kind,reviewed,expires_at) VALUES($1,$2,$3,$4,now()+interval '30 seconds') RETURNING id", [targetUser, w.generation, parsed.data.kind, parsed.data.sessionAndNewsReviewed]);
      await db.query("UPDATE public.cb_vps_workers SET stopped=false WHERE user_id=$1", [targetUser]);
      await db.query("COMMIT"); return json({ queued: true, id: row.rows[0].id, notice: "Queued, not executed. Inspect the acknowledged result; WAIT or rejection is valid." }, 202);
    }
    await db.query("ROLLBACK"); return json({ error: "Method not allowed." }, 405);
  } catch { await db.query("ROLLBACK"); return json({ error: "Worker operation was not confirmed." }, 503); }
  finally { db.release(); }
}
