import assert from 'node:assert/strict';
import {test} from 'node:test';
import {clearTickwireKillSwitch,listUnresolvedTickwireIntents} from '../artifacts/coyn-booster/src/lib/tickwire-ledger.server';
import {memberTradingFeedback} from '../artifacts/coyn-booster/src/lib/member-trading-feedback';
const env={TICKWIRE_ACCOUNT_ID:'fixture',CB_TICKWIRE_EXPECTED_LOGIN:'fixture',CB_TICKWIRE_EXPECTED_SERVER:'fixture'};
function db(unresolved=0){
 const queries:{sql:string;values:any[]}[]=[];
 const pool={queries,async query(sql:string,values:any[]=[]):Promise<{rows:any[]}>{
  queries.push({sql,values});
  if(sql.includes('SELECT state FROM'))return {rows:[{state:{killSwitchActive:true,unknownReconcileRequired:true,running:false,brokerDemoAcceptedAt:'2026-12-01'}}]};
  if(sql.includes('COUNT(*)::int AS cnt'))return {rows:[{cnt:unresolved}]};
  if(sql.includes('COUNT(*) OVER()'))return {rows:[{idempotencyKey:'old-unknown',status:'UNKNOWN',brokerOrderId:null,createdAt:'2026-12-01',updatedAt:'2026-12-02',totalCount:52}]};
  return {rows:[]};},async connect(){return {query:pool.query,release(){}};}};return pool;
}
test('unknown intent blocks reset even with zero positions and zero pending orders; original evidence untouched',async()=>{
 const p=db(1);const r=await clearTickwireKillSwitch(p as never,'owner',0,env,0);
 assert.equal(r.ok,false);assert.equal(r.errorCode,'EXECUTION_REVIEW_REQUIRED');
 assert.equal(r.session.killSwitchActive,true);assert.equal(r.session.unknownReconcileRequired,true);
 assert.ok(!p.queries.some(q=>/^\s*(INSERT|UPDATE|DELETE)/.test(q.sql)));
});
test('pending orders alone cannot be mistaken for flat account when resetting',async()=>{
 const p=db();const r=await clearTickwireKillSwitch(p as never,'owner',0,env,1);
 assert.equal(r.ok,false);assert.equal(r.errorCode,'EXPOSURE_OPEN');assert.equal(r.session.running,false);
 assert.ok(!p.queries.some(q=>q.sql.includes('INSERT INTO')));
});
test('invalid exposure count never authorizes a reset',async()=>{
 for(const n of [NaN,-1,Infinity,0.5]){const p=db();assert.equal((await clearTickwireKillSwitch(p as never,'owner',n,env,0)).ok,false);}
});
test('eligible flat, fully resolved account resets only to STOPPED, not running',async()=>{
 const p=db();const r=await clearTickwireKillSwitch(p as never,'owner',0,env,0);
 assert.equal(r.ok,true);assert.equal(r.session.running,false);assert.equal(r.session.killSwitchActive,false);
 assert.ok(p.queries.some(q=>q.sql.includes('INSERT INTO public.cb_tickwire_account_sessions')));
 assert.ok(!p.queries.some(q=>/DELETE|UPDATE public.cb_tickwire_account_intents/.test(q.sql)));
});
test('private review includes older unresolved records outside newest25 without mutations or cross-account lookup',async()=>{
 const p=db();const r=await listUnresolvedTickwireIntents(p as never,env);
 assert.equal(r.count,52);assert.equal(r.records[0].idempotencyKey,'old-unknown');assert.equal(r.records[0].totalCount,undefined);
 assert.equal(p.queries.length,1);assert.match(p.queries[0].sql,/WHERE account_ref=\$1 AND status IN/);
 assert.match(p.queries[0].sql,/ORDER BY created_at ASC LIMIT 50/);assert.equal(p.queries[0].values.length,1);
 assert.match(p.queries[0].values[0],/^[a-f0-9]{64}$/);
});
test('member errors explain state without exposing internal ledger terms or raw responses',()=>{
 for(const code of ['EXECUTION_REVIEW_REQUIRED','KILL_SWITCH_ACTIVE','EXPOSURE_OPEN','SESSION_RUNNING','EXECUTOR_NOT_ACCEPTED',undefined,'secret/raw/provider']){
  const text=memberTradingFeedback(code);assert.ok(text.length>20);assert.doesNotMatch(text,/kill.switch|intent|ledger|secret\/raw|token/i);
 }
});


test('Start preflights all unresolved intents and status exposes review only behind owner boundary',async()=>{
 const {readFileSync}=await import('node:fs');
 const source=readFileSync(new URL('../artifacts/coyn-booster/src/lib/site-api.server.ts',import.meta.url),'utf8');
 const start=source.slice(source.indexOf('if (path === "/api/cb/owner/tickwire-engine/start"'),source.indexOf('if (path === "/api/cb/owner/tickwire-engine/start"')+2500);
 assert.match(start,/listUnresolvedTickwireIntents\(database\(\), twEnv\)/);assert.match(start,/EXECUTION_REVIEW_REQUIRED/);
 assert.ok(source.indexOf('if (!siteOwner)')<source.indexOf('const [lease, intents'));
 assert.match(source,/reconciled.positions.length, twEnv, reconciled.pendingOrderCount/);
});
