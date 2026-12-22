import { test } from 'node:test';
import assert from 'node:assert/strict';
import type pg from 'pg';
import { vpsPoll,vpsOwner } from '../artifacts/coyn-booster/src/lib/vps-api.server';
const boot='11111111-1111-4111-8111-111111111111';
type Cmd={id:string;kind:string;state:string;result:any;created_at:Date;expires_at:Date;reviewed:boolean};
for (const burst of [false,true]) test((burst?'tick basket: ':'standard: ')+'server cycle schedules one entry, watches open position, verifies close, then waits for a new candle before next entry',async()=>{
 const originalClock=Date.now;let time=originalClock();Date.now=()=>time;
 try{
  let counter=0;let bar=Math.floor(time/60000)*60-60;
  const cmds:Cmd[]=[];const worker={user_id:'owner',account_number:'123',server:'ExactDemo',symbol:'XAUUSD',generation:1,stopped:false,received_at:new Date(time-1000)};
  const session:any={state:'scanning',repeat_enabled:true,run_until_stop:true,active_entry:null,last_watch:null,last_bar:null,generation:1,worker_boot_id:boot,requested_lots:.01,started_at:new Date(time-1000),expires_at:new Date(time+600000)};
  const db={query:async(sql:string,p:any[]=[])=>{
   if(sql.includes('cb_owner_execution_modes'))return {rows:burst?[{mode:'hft_tick',max_orders:6}]:[]};
   if(sql.includes('FROM public.cb_vps_workers w'))return {rows:[{...worker,received_at:new Date(time-1000)}]};
   if(sql.includes('SELECT maintenance'))return {rows:[{maintenance:false}]};
   if(sql.includes('SELECT * FROM public.cb_vps_scan_sessions'))return {rows:[{...session}]};
   if(sql.includes('SELECT id,kind,state,result,expires_at'))return {rows:cmds.length?[cmds.at(-1)]:[]};
   if(sql.includes('SELECT result FROM public.cb_vps_commands')){const c=cmds.find(c=>c.id===p[0]);return {rows:c?[{result:c.result}]:[]};}
   if(sql.includes("kind='RECONCILE'")){return {rows:cmds.filter(c=>c.id===p[0]&&c.kind==='RECONCILE')};}
   if(sql.startsWith("UPDATE public.cb_vps_commands SET result=result ||")){Object.assign(cmds.find(c=>c.id===p[1])!.result,JSON.parse(p[0]));return {rows:[]};}
   if(sql.startsWith("UPDATE public.cb_vps_commands SET state='finished'")){const c=cmds.find(c=>c.id===p[1]);if(c?.state==='delivered'){c.state='finished';c.result={...c.result,...JSON.parse(p[0])};}return {rows:[]};}
   if(sql.startsWith('INSERT INTO public.cb_vps_commands')){
    const kind=sql.includes("'RECONCILE'")?'RECONCILE':'DEMO_ENTRY';
    const id=`00000000-0000-4000-8000-${String(++counter).padStart(12,'0')}`;
    cmds.push({id,kind,state:'queued',result:kind==='RECONCILE'?JSON.parse(p[2]):null,created_at:new Date(time),expires_at:new Date(time+20000),reviewed:kind==='DEMO_ENTRY'});return {rows:[{id}]};
   }
   if(sql.startsWith("UPDATE public.cb_vps_commands SET state='delivered'")){cmds.find(c=>c.id===p[0])!.state='delivered';return {rows:[]};}
   if(sql.includes("SELECT * FROM public.cb_vps_commands")&&sql.includes("state IN ('delivered','queued')"))return {rows:cmds.filter(c=>['delivered','queued'].includes(c.state)).slice(0,1)};
   if(sql.includes('SELECT 1 FROM public.cb_vps_commands'))return {rows:cmds.some(c=>['queued','delivered'].includes(c.state)||c.result?.status==='UNKNOWN')?[{one:1}]:[]};
   if(sql.includes('SET active_entry=$1'))session.active_entry=p[0];
   if(sql.includes('SET active_entry=NULL')){session.active_entry=null;session.last_bar=p[0];}
   if(sql.includes('SET last_watch=now()'))session.last_watch=new Date(time);
   if(sql.includes('SET last_bar=$1'))session.last_bar=p[0];
   if(sql.includes('SET state=$1,last_reason'))session.state=p[0];
   if(sql.includes('SET stopped=true'))worker.stopped=true;
   return {rows:[]};
  },release:()=>{}};
  const snapshot={accountNumber:'123',server:'ExactDemo',isDemo:true,currency:'USD',balance:500,equity:500,freeMargin:500,usedMargin:0,floatingProfit:0,positions:[],history:[],wins:0,losses:0,netClosedProfit:0};
  async function poll(result:any=null){
   const input={version:1,accountNumber:'123',server:'ExactDemo',symbol:'XAUUSD',broker:'Exness',bootId:boot,capabilities:['bounded-scan-v1','closed-trade-v1','demo-repeat-v1'],repeatEnabled:true,demoRiskPercent:1,fixedLots:.01,mt5Connected:true,localOrdersEnabled:true,error:'NONE',snapshot,market:{timeMs:time,bid:2000,ask:2000.1,point:.01,tickSize:.01,volumeMin:.01,volumeMax:1,volumeStep:.01,tradeAllowed:true,m1:[{time:bar,open:2000,high:2001,low:1999,close:2000}]},result};
   const r=await vpsPoll(new Request('https://app.invalid/api/cb/vps/poll',{method:'POST',headers:{'x-cb-trail':'READY','x-cb-basket':'2','x-cb-worker-token':'cbvps_'+'a'.repeat(64)},body:JSON.stringify(input)}),{connect:async()=>db} as unknown as pg.Pool);assert.equal(r.status,200);return r.json();
  }
  const entry=(await poll()).command;assert.equal(entry.kind,'DEMO_ENTRY');assert.equal(entry.burst,burst?2:undefined);
  const watch=(await poll({commandId:entry.id,status:'ACKNOWLEDGED',reason:'BROKER_ACK',order:'11',deal:'12',volume:.01})).command;
  assert.equal(watch.kind,'RECONCILE');assert.equal(watch.targetCommandId,entry.id);assert.equal(watch.watchOpen,true);
  const wait=await poll({commandId:watch.id,status:'WAIT',reason:'POSITION_OPEN',order:'',deal:''});assert.equal(wait.command,null);assert.equal(session.state,'scanning');assert.equal(cmds.find(c=>c.id===watch.id)!.result.watchOpen,true);
  time+=11000;
  const closing=(await poll()).command;assert.equal(closing.kind,'RECONCILE');
  const closed=await poll({commandId:closing.id,status:'RECONCILED',reason:'CLOSED_BROKER_HISTORY',targetCommandId:entry.id,order:'11',deal:'12',positionId:'99',closedVolume:.01,closedAtMs:time-1,netProfit:-.26});
  assert.equal(closed.command,null);assert.equal(session.active_entry,null);assert.equal(cmds[0].result.lifecycle,'CLOSED');
  if(!burst){assert.equal((await poll()).command,null);time+=60000;bar+=60;}
  const second=(await poll()).command;assert.equal(second.kind,'DEMO_ENTRY');assert.notEqual(second.id,entry.id);
  assert.equal(cmds.filter(c=>c.kind==='DEMO_ENTRY').length,2);assert.equal(worker.stopped,false);
 }finally{Date.now=originalClock;}
});

test('repeat Start refuses an older or locally disarmed repeat worker without mutation',async()=>{
 let writes=0;
 const db={query:async(sql:string)=>{
  if(sql.includes('SELECT * FROM public.cb_vps_workers'))return {rows:[{received_at:new Date(),report:{mt5Connected:true,localOrdersEnabled:true,capabilities:['bounded-scan-v1'],bootId:boot}}]};
  if(/^(UPDATE|INSERT|DELETE)/.test(sql))writes++;
  return {rows:[]};},release:()=>{}};
 const r=await vpsOwner(new Request('https://app.invalid/api/cb/owner/vps/session',{method:'POST',body:JSON.stringify({requestedLots:.01,confirmDemo:true,sessionAndNewsReviewed:true,repeatUntilStop:true})}),{connect:async()=>db} as unknown as pg.Pool,'owner');
 assert.equal(r.status,409);assert.equal(writes,0);
});

test('active repeat status does not call its own delivered position watcher a paused account review',async()=>{
 const commandId='22222222-2222-4222-8222-222222222222';let matchedScope=false;
 const pool={query:async(sql:string,p:unknown[]=[])=>{
  if(sql.startsWith('SELECT account_number'))return {rows:[{generation:1,received_at:new Date(),report:{mt5Connected:true}}]};
  if(sql.startsWith('SELECT id,state,expires_at'))return {rows:[{state:'scanning',repeat_enabled:true,active_entry:'opening',started_at:new Date(0)}]};
  if(sql.includes('SELECT id,state,result FROM public.cb_vps_commands'))return {rows:[{id:commandId,state:'delivered',result:{}}]};
  if(sql.includes("AND kind IN ('DEMO_ENTRY','RECONCILE')")){
   assert.equal(p[0],commandId);assert.equal(p[1],'owner');assert.equal(p[2],1);matchedScope=true;
   return {rows:[{one:1}]};
  }
  return {rows:[]};
 }};
 const r=await vpsOwner(new Request('https://app.invalid/api/cb/owner/vps'),pool as unknown as pg.Pool,'owner');
 const value=await r.json();assert.equal(value.startBlock,null);assert.equal(matchedScope,true);
});

test('automatic history watches do not consume manual reconciliation quota after Stop',async()=>{
 let excluded=false,queued=false;
 const target='22222222-2222-4222-8222-222222222222';
 const db={query:async(sql:string)=>{
  if(sql.includes('SELECT * FROM public.cb_vps_workers'))return {rows:[{generation:1,received_at:new Date(),stopped:true,report:{mt5Connected:true,capabilities:['closed-trade-v1']}}]};
  if(sql.includes("SELECT result FROM public.cb_vps_commands"))return {rows:[{result:{status:'ACKNOWLEDGED',order:'11',deal:'12'}}]};
  if(sql.includes('SELECT count(*)::int')){
   excluded=sql.includes("NOT (kind='RECONCILE' AND coalesce(result->>'watchOpen','false')='true')");
   // e.g.360automatic watches vs zero manual checks in the last hour.
   return {rows:[{n:excluded?0:360}]};
  }
  if(sql.startsWith('INSERT INTO public.cb_vps_commands')){queued=true;return {rows:[{id:boot}]};}
  return {rows:[]};},release:()=>{}};
 const r=await vpsOwner(new Request('https://app.invalid/api/cb/owner/vps/reconcile',{method:'POST',body:JSON.stringify({targetCommandId:target})}),{connect:async()=>db} as unknown as pg.Pool,'owner');
 assert.equal(r.status,202);assert.equal(excluded,true);assert.equal(queued,true);
});
