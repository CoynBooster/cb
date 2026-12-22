import { test } from 'node:test';
import assert from 'node:assert/strict';
import type pg from 'pg';
import { workerConnectionStatus } from '../artifacts/coyn-booster/src/lib/vps-health';
import { executionBlock } from '../artifacts/coyn-booster/src/lib/vps-start-status';
import { vpsOwner } from '../artifacts/coyn-booster/src/lib/vps-api.server';
const now=1800000000000;
const sample={online:true,serverTimeMs:now,worker:{received_at:new Date(now-1000).toISOString(),report:{mt5Connected:true}}};
test('phone wall-clock skew does not mark a fresh server report offline; monotonic expiry still works',()=>{
 for(const wall of [now-7200000,now+7200000])assert.equal(workerConnectionStatus(sample,100,200,wall).online,true);
 assert.equal(workerConnectionStatus(sample,100,45100,now).online,false);
 assert.equal(workerConnectionStatus(sample,100,99,now).online,false);
});
test('failed status fetch is not falsely called an offline terminal or retained online',()=>{
 assert.equal(workerConnectionStatus(sample,100,200,now,true).label,'STATUS UNAVAILABLE');
 assert.equal(workerConnectionStatus(null,null,200,now).label,'CHECKING WORKER');
 assert.equal(workerConnectionStatus({...sample,online:false},100,200,now).label,'WORKER OFFLINE');
 assert.equal(workerConnectionStatus({...sample,worker:{...sample.worker,report:{mt5Connected:false}}},100,200,now).label,'MT5 DISCONNECTED');
});
test('known blocker messages distinguish maintenance, uncertain, delivered, queued and confirmed first-entry cap',()=>{
 assert.equal(executionBlock(true)?.code,'MAINTENANCE');
 for(const [state,status,code] of [['finished','UNKNOWN','UNCERTAIN_EXECUTION'],['finished','ACKNOWLEDGED','ONE_SHOT_COMPLETE'],['delivered',undefined,'PENDING_INSTRUCTION'],['queued',undefined,'PENDING_INSTRUCTION']] as const){
  const value=executionBlock(false,{id:'id',state,result:{status,order:'11',deal:'12'}});
  assert.equal(value?.code,code);assert.equal(value?.order,'11');
 }
 assert.equal(executionBlock(false,{state:'finished',result:{status:'WAIT'}}),null);
});
for(const [maintenance,command,code] of [
 [true,null,'MAINTENANCE'],
 [false,{id:'previous',state:'finished',result:{status:'UNKNOWN',order:'11',deal:'12'}},'UNCERTAIN_EXECUTION'],
 [false,{id:'previous',state:'finished',result:{status:'ACKNOWLEDGED',order:'11',deal:'12'}},'ONE_SHOT_COMPLETE'],
 [false,{id:'previous',state:'delivered',result:null},'PENDING_INSTRUCTION'],
] as const) test(`Start reports ${code} without creating session, clearing journal or disarming a completed order`,async()=>{
 const statements:string[]=[];
 const db={query:async(sql:string)=>{
  statements.push(sql);
  if(sql.includes('SELECT * FROM public.cb_vps_workers'))return {rows:[{received_at:new Date(),report:{mt5Connected:true,localOrdersEnabled:true,capabilities:['bounded-scan-v1'],bootId:'11111111-1111-4111-8111-111111111111'}}]};
  if(sql.includes('SELECT id,state,result FROM public.cb_vps_commands'))return {rows:command?[command]:[]};
  if(sql.includes('SELECT maintenance'))return {rows:[{maintenance}]};
  return {rows:[]};},release:()=>{}};
 const response=await vpsOwner(new Request('https://app.invalid/api/cb/owner/vps/session',{method:'POST',body:JSON.stringify({requestedLots:.01,confirmDemo:true,sessionAndNewsReviewed:true})}),{connect:async()=>db} as unknown as pg.Pool,'owner');
 assert.equal(response.status,409);assert.equal((await response.json()).code,code);
 assert.equal(statements.filter(s=>/^(UPDATE|DELETE|INSERT)/.test(s)).length,0);
 assert.ok(statements.includes('ROLLBACK'));
});
test('GET status exposes server time and older blocking execution even outside recent list, scoped to owner',async()=>{
 const pool={query:async(sql:string,params:unknown[])=>{
  assert.deepEqual(params,['owner']);
  if(sql.includes('SELECT maintenance'))return {rows:[{maintenance:false}]};
  if(sql.includes('SELECT id,state,result FROM public.cb_vps_commands'))return {rows:[{id:'old',state:'finished',result:{status:'ACKNOWLEDGED',order:'22'}}]};
  if(sql.includes('SELECT account_number'))return {rows:[{account_number:'123',received_at:new Date(),report:{mt5Connected:true}}]};
  return {rows:[]};}};
 // Settings is global and has no account parameter.
 const original=pool.query;
 pool.query=async(sql:string,params:unknown[])=>sql.includes('SELECT maintenance')?{rows:[{maintenance:false}]}:original(sql,params);
 const response=await vpsOwner(new Request('https://app.invalid/api/cb/owner/vps'),pool as unknown as pg.Pool,'owner');
 const value=await response.json();assert.equal(response.status,200);assert.equal(value.startBlock.code,'ONE_SHOT_COMPLETE');
 assert.equal(value.startBlock.commandId,'old');assert.equal(typeof value.serverTimeMs,'number');
});
for(const path of ['command','session','credential','reconcile']) test(`website review without Windows confirmation blocks ${path}`,async()=>{
 const db={query:async(sql:string)=>{
   if(sql.includes('SELECT * FROM public.cb_vps_workers'))return {rows:[{report:{journal:'clear'}}]};
   if(sql.includes('REVIEWED_NO_ORDER'))return {rows:[{id:'old'}]};
   if(/^(INSERT|UPDATE|DELETE)/.test(sql)) throw Error('unexpected write');
   return {rows:[]};},release:()=>{}};
 const res=await vpsOwner(new Request(`https://app.invalid/api/cb/owner/vps/${path}`,{method:'POST',body:'{}'}),{connect:async()=>db} as unknown as pg.Pool,'owner');
 assert.equal(res.status,409);assert.equal((await res.json()).code,'UNCERTAIN_EXECUTION');
});
