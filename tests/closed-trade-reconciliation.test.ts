import { test } from 'node:test';
import assert from 'node:assert/strict';
import type pg from 'pg';
import { resultSchema } from '../artifacts/coyn-booster/src/lib/vps-protocol.server';
import { blockingCommandSql } from '../artifacts/coyn-booster/src/lib/vps-start-status';
import { vpsPoll,vpsOwner } from '../artifacts/coyn-booster/src/lib/vps-api.server';
const id='11111111-1111-4111-8111-111111111111',target='22222222-2222-4222-8222-222222222222';
const receipt=()=>({commandId:id,status:'RECONCILED',reason:'CLOSED_BROKER_HISTORY',targetCommandId:target,order:'11',deal:'12',positionId:'99',closedVolume:.01,closedAtMs:Date.now()-1000,netProfit:-.26});
const snapshot=()=>({accountNumber:'123',server:'ExactDemo',isDemo:true,currency:'USD',balance:499.74,equity:499.74,freeMargin:499.74,usedMargin:0,floatingProfit:0,positions:[],history:[],wins:0,losses:1,netClosedProfit:-.26});
const report=(result:unknown)=>({version:1,accountNumber:'123',server:'ExactDemo',symbol:'XAUUSD',broker:'Exness',bootId:id,capabilities:['bounded-scan-v1','closed-trade-v1'],mt5Connected:true,localOrdersEnabled:false,error:'NONE',snapshot:snapshot(),market:{timeMs:Date.now(),bid:2000,ask:2000.1,point:.01,tickSize:.01,volumeMin:.01,volumeMax:1,volumeStep:.01,tradeAllowed:true,m1:[]},result});
test('closure receipt is strict and old bare ACK is still not closed',()=>{
 assert.equal(resultSchema.safeParse(receipt()).success,true);
 assert.ok(blockingCommandSql.includes("coalesce(result->>'lifecycle','')!='CLOSED'"));
 assert.equal(resultSchema.safeParse({...receipt(),netProfit:NaN}).success,false);
});
for(const mismatch of [false,true])test(`worker receipt ${mismatch?'rejects mismatched target':'records closure but never starts trading'}`,async()=>{
 const sqls:string[]=[];let closes=0;
 const db={query:async(sql:string,params?:unknown[])=>{
  sqls.push(sql);
  if(sql.includes('FROM public.cb_vps_workers w'))return {rows:[{user_id:'owner',account_number:'123',server:'ExactDemo',symbol:'XAUUSD',generation:1,stopped:true}]};
  if(sql.includes("kind='RECONCILE'"))return {rows:[{state:'delivered',result:{reconcileTarget:mismatch?id:target}}]};
  if(sql.includes("SELECT result FROM public.cb_vps_commands"))return {rows:[{result:{status:'ACKNOWLEDGED',order:'11',deal:'12',volume:.01}}]};
  if(sql.includes("SET result=result ||")){closes++;assert.equal(params?.[1],target);assert.equal(params?.[2],'owner');}
  return {rows:[]};},release:()=>{}};
 const response=await vpsPoll(new Request('https://app.invalid/api/cb/vps/poll',{method:'POST',headers:{'x-cb-worker-token':'cbvps_'+'a'.repeat(64)},body:JSON.stringify(report(receipt()))}),{connect:async()=>db} as unknown as pg.Pool);
 assert.equal(response.status,mismatch?503:200);assert.equal(closes,mismatch?0:1);
 if(!mismatch){const value=await response.json();assert.equal(value.command,null);assert.equal(value.stopped,true);}
 assert.ok(!sqls.some(s=>s.startsWith('DELETE')));
});
test('owner cannot reconcile another user command or clear unknown from browser',async()=>{
 let writes=0;
 const db={query:async(sql:string)=>{
  if(sql.includes('SELECT * FROM public.cb_vps_workers'))return {rows:[{received_at:new Date(),report:{mt5Connected:true,capabilities:['closed-trade-v1']}}]};
  if(sql.includes("result->>'status'='UNKNOWN'"))return {rows:[{id:'uncertain'}]};
  if(/^(UPDATE|INSERT|DELETE)/.test(sql))writes++;
  return {rows:[]};},release:()=>{}};
 const response=await vpsOwner(new Request('https://app.invalid/api/cb/owner/vps/reconcile',{method:'POST',body:JSON.stringify({targetCommandId:target})}),{connect:async()=>db} as unknown as pg.Pool,'owner');
 assert.equal(response.status,409);assert.equal(writes,0);
});
test('read-only reconciliation may be delivered while dispatch stop stays true',async()=>{
 const db={query:async(sql:string)=>{
  if(sql.includes('FROM public.cb_vps_workers w'))return {rows:[{user_id:'owner',account_number:'123',server:'ExactDemo',symbol:'XAUUSD',generation:1,stopped:true}]};
  if(sql.includes("state IN ('delivered','queued')"))return {rows:[{id,kind:'RECONCILE',reviewed:false,expires_at:new Date(Date.now()+10000),result:{reconcileTarget:target}}]};
  return {rows:[]};},release:()=>{}};
 const response=await vpsPoll(new Request('https://app.invalid/api/cb/vps/poll',{method:'POST',headers:{'x-cb-worker-token':'cbvps_'+'a'.repeat(64)},body:JSON.stringify(report(null))}),{connect:async()=>db} as unknown as pg.Pool);
 const v=await response.json();assert.equal(response.status,200);assert.equal(v.stopped,true);assert.equal(v.command.kind,'RECONCILE');assert.equal(v.command.targetCommandId,target);
});

test('replayed finished receipt cannot change realized evidence',async()=>{
 const answer=receipt();let updates=0;
 const db={query:async(sql:string)=>{
  if(sql.includes('FROM public.cb_vps_workers w'))return {rows:[{user_id:'owner',account_number:'123',server:'ExactDemo',symbol:'XAUUSD',generation:1,stopped:true}]};
  if(sql.includes("kind='RECONCILE'"))return {rows:[{state:'finished',result:{...answer,netProfit:100}}]};
  if(sql.startsWith('UPDATE'))updates++;
  return {rows:[]};},release:()=>{}};
 const response=await vpsPoll(new Request('https://app.invalid/api/cb/vps/poll',{method:'POST',headers:{'x-cb-worker-token':'cbvps_'+'a'.repeat(64)},body:JSON.stringify(report(answer))}),{connect:async()=>db} as unknown as pg.Pool);
 assert.equal(response.status,503);assert.equal(updates,0);
});
