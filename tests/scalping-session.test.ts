import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type pg from "pg";
import { SESSION_DDL,sessionTransition,startSessionSchema } from "../artifacts/coyn-booster/src/lib/scalping-session.server";
import { vpsOwner,vpsPoll } from "../artifacts/coyn-booster/src/lib/vps-api.server";
const boot='11111111-1111-4111-8111-111111111111';
const config={state:'scanning',expiresAt:new Date(100000),generation:1,workerBootId:boot};
test('scan lease stops on restart, disconnect, Stop or expiry and never silently rearms',()=>{
 const worker={generation:1,bootId:boot,stopped:false,connected:true};
 assert.equal(sessionTransition(config,worker,1000),'scanning');
 assert.equal(sessionTransition(config,{...worker,bootId:'other'},1000),'connection_lost');
 assert.equal(sessionTransition(config,{...worker,connected:false},1000),'connection_lost');
 assert.equal(sessionTransition(config,{...worker,stopped:true},1000),'stopped');
 assert.equal(sessionTransition(config,worker,100000),'expired');
 assert.equal(sessionTransition({...config,state:'blocked'},worker,1000),'blocked');
});
test('Start requires bounded lot ceiling and explicit demo/news review',()=>{
 assert.equal(startSessionSchema.safeParse({requestedLots:.01,confirmDemo:true,sessionAndNewsReviewed:true}).success,true);
 for(const change of [{requestedLots:0},{requestedLots:100},{confirmDemo:false},{sessionAndNewsReviewed:false},{requestedLots:NaN}]) assert.equal(startSessionSchema.safeParse({requestedLots:.01,confirmDemo:true,sessionAndNewsReviewed:true,...change}).success,false);
});
test('old worker cannot start scan session or silently gain execution permission',async()=>{
 const db={query:async(sql:string)=>({rows:sql.includes('SELECT * FROM public.cb_vps_workers')?[{received_at:new Date(),report:{mt5Connected:true,localOrdersEnabled:true}}]:[]}),release:()=>{}};
 const response=await vpsOwner(new Request('https://app.invalid/api/cb/owner/vps/session',{method:'POST',body:JSON.stringify({requestedLots:.01,confirmDemo:true,sessionAndNewsReviewed:true})}),{connect:async()=>db} as unknown as pg.Pool,'owner');assert.equal(response.status,409);
});
test('session SQL matches exact server DDL and denies direct client access',()=>{
 const sql=readFileSync(new URL('../lib/db/migrations/20261221_scan_sessions.sql',import.meta.url),'utf8');assert.equal(sql.split('BEGIN;\n')[1].split('\nCOMMIT;')[0],SESSION_DDL);
 assert.ok(SESSION_DDL.includes('ENABLE ROW LEVEL SECURITY'));assert.ok(SESSION_DDL.includes('FROM anon,authenticated'));
});
test('poll session scheduler is idempotent for a previously evaluated bar',async()=>{
 let inserts=0; const at=Date.now(),bar=Math.floor(at/60000)*60-60;
 const snapshot={accountNumber:'123',server:'ExactDemo',isDemo:true,currency:'USD',balance:500,equity:500,freeMargin:500,usedMargin:0,floatingProfit:0,positions:[],history:[],wins:0,losses:0,netClosedProfit:0};
 const report={version:1,accountNumber:'123',server:'ExactDemo',symbol:'XAUUSD',broker:'Exness',bootId:boot,capabilities:['bounded-scan-v1'],mt5Connected:true,localOrdersEnabled:true,error:'NONE',snapshot,market:{timeMs:at,bid:2000,ask:2000.1,point:.01,tickSize:.01,volumeMin:.01,volumeMax:1,volumeStep:.01,tradeAllowed:true,m1:[{time:bar,open:2000,high:2001,low:1999,close:2000}]},result:null};
 const db={query:async(sql:string)=>{
  if(sql.includes('FROM public.cb_vps_workers w'))return {rows:[{user_id:'owner',account_number:'123',server:'ExactDemo',symbol:'XAUUSD',generation:1,stopped:false,received_at:new Date(at-5000)}]};
  if(sql.includes('SELECT * FROM public.cb_vps_scan_sessions'))return {rows:[{...config,expires_at:new Date(at+60000),worker_boot_id:boot,last_bar:bar,started_at:new Date(at-5000)}]};
  if(sql.startsWith('INSERT INTO public.cb_vps_commands'))inserts++;
  return {rows:[]};},release:()=>{}};
 const response=await vpsPoll(new Request('https://app.invalid/api/cb/vps/poll',{method:'POST',headers:{'x-cb-worker-token':'cbvps_'+'a'.repeat(64)},body:JSON.stringify(report)}),{connect:async()=>db} as unknown as pg.Pool);
 assert.equal(response.status,200);assert.equal(inserts,0);
});

for(const outcome of ['WAIT','ACKNOWLEDGED','UNKNOWN'] as const) test(`continuous poll after ${outcome} only rescans when allowed`,async()=>{
 const at=Date.now(),bar=Math.floor(at/60000)*60-60;let inserts=0,sessionEnd='';
 const snapshot={accountNumber:'123',server:'ExactDemo',isDemo:true,currency:'USD',balance:500,equity:500,freeMargin:500,usedMargin:0,floatingProfit:0,positions:[],history:[],wins:0,losses:0,netClosedProfit:0};
 const input={version:1,accountNumber:'123',server:'ExactDemo',symbol:'XAUUSD',broker:'Exness',bootId:boot,capabilities:['bounded-scan-v1'],mt5Connected:true,localOrdersEnabled:true,error:'NONE',snapshot,market:{timeMs:at,bid:2000,ask:2000.1,point:.01,tickSize:.01,volumeMin:.01,volumeMax:1,volumeStep:.01,tradeAllowed:true,m1:[{time:bar,open:2000,high:2001,low:1999,close:2000}]},result:null};
 const db={query:async(sql:string,params?:unknown[])=>{
  if(sql.includes('FROM public.cb_vps_workers w'))return {rows:[{user_id:'owner',account_number:'123',server:'ExactDemo',symbol:'XAUUSD',generation:1,stopped:false,received_at:new Date(at-5000)}]};
  if(sql.includes('SELECT * FROM public.cb_vps_scan_sessions'))return {rows:[{state:'scanning',generation:1,expires_at:new Date(at+60000),worker_boot_id:boot,last_bar:bar-60,started_at:new Date(at-120000)}]};
  if(sql.includes('SELECT id,kind,state,result,expires_at FROM public.cb_vps_commands'))return {rows:[{state:'finished',result:{status:outcome,reason:outcome==='WAIT'?'NO_SIGNAL':'BROKER_ACK'}}]};
  if(sql.startsWith('INSERT INTO public.cb_vps_commands'))inserts++;
  if(sql.startsWith('UPDATE public.cb_vps_scan_sessions SET state='))sessionEnd=String(params?.[0]);
  if(sql.includes("state IN ('delivered','queued')"))return {rows:inserts?[{id:boot,kind:'DEMO_ENTRY',reviewed:true,expires_at:new Date(at+20000)}]:[]};
  return {rows:[]};},release:()=>{}};
 const response=await vpsPoll(new Request('https://app.invalid/api/cb/vps/poll',{method:'POST',headers:{'x-cb-worker-token':'cbvps_'+'a'.repeat(64)},body:JSON.stringify(input)}),{connect:async()=>db} as unknown as pg.Pool);const result=await response.json();
 assert.equal(response.status,200);
 if(outcome==='WAIT'){assert.equal(inserts,1);assert.equal(result.command.kind,'DEMO_ENTRY');}
 else{assert.equal(inserts,0);assert.equal(result.command,null);assert.equal(sessionEnd,outcome==='ACKNOWLEDGED'?'entry_acknowledged':'blocked');assert.equal(result.stopped,true);}
});
