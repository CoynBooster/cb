import { test } from 'node:test';
import assert from 'node:assert/strict';
import type pg from 'pg';
import { sessionTransition } from '../artifacts/coyn-booster/src/lib/scalping-session.server';
import { scanSessionActive } from '../artifacts/coyn-booster/src/lib/vps-health';
import { memberBotNotice } from '../artifacts/coyn-booster/src/lib/member-bot-notice';
import { vpsPoll } from '../artifacts/coyn-booster/src/lib/vps-api.server';
const boot='11111111-1111-4111-8111-111111111111';
test('until-Stop scans survive the legacy deadline while Stop/restart/disconnect still end permission',()=>{
 const session={state:'scanning',expiresAt:new Date(1000),generation:1,workerBootId:boot,untilStop:true};
 const worker={generation:1,bootId:boot,stopped:false,connected:true};
 assert.equal(sessionTransition(session,worker,86400000),'scanning');
 assert.equal(sessionTransition({...session,untilStop:false},worker,86400000),'expired');
 assert.equal(sessionTransition(session,{...worker,stopped:true},86400000),'stopped');
 assert.equal(sessionTransition(session,{...worker,bootId:'restart'},86400000),'connection_lost');
 assert.equal(sessionTransition(session,{...worker,connected:false},86400000),'connection_lost');
 assert.equal(scanSessionActive({state:'scanning',expires_at:new Date(1000).toISOString(),run_until_stop:true},true,86400000),true);
 assert.equal(scanSessionActive({state:'scanning',expires_at:new Date(1000).toISOString()},true,86400000),false);
});
test('worker poll schedules next closed bar with no browser requests even past old expiry',async()=>{
 const now=Date.now(),bar=Math.floor(now/60000)*60-60;let expiresParameter:unknown[]=[],stopped=false;
 const snapshot={accountNumber:'123',server:'ExactDemo',isDemo:true,currency:'USD',balance:500,equity:500,freeMargin:500,usedMargin:0,floatingProfit:0,positions:[],history:[],wins:0,losses:0,netClosedProfit:0};
 const input={version:1,accountNumber:'123',server:'ExactDemo',symbol:'XAUUSD',broker:'Exness',bootId:boot,capabilities:['bounded-scan-v1'],mt5Connected:true,localOrdersEnabled:true,spreadFilterEnabled:false,error:'NONE',snapshot,market:{timeMs:now,bid:2000,ask:2001,point:.01,tickSize:.01,volumeMin:.01,volumeMax:1,volumeStep:.01,tradeAllowed:true,m1:[{time:bar,open:2000,high:2001,low:1999,close:2000}]},result:null};
 const db={query:async(sql:string,params?:unknown[])=>{
  if(sql.includes('FROM public.cb_vps_workers w'))return {rows:[{user_id:'owner',account_number:'123',server:'ExactDemo',symbol:'XAUUSD',generation:1,stopped:false,received_at:new Date(now-5000)}]};
  if(sql.includes('SELECT * FROM public.cb_vps_scan_sessions'))return {rows:[{state:'scanning',expires_at:new Date(now-86400000),run_until_stop:true,generation:1,worker_boot_id:boot,requested_lots:.01,last_bar:bar-60,started_at:new Date(now-90000000)}]};
  if(sql.includes('SELECT id,kind,state,result,expires_at'))return {rows:[{state:'finished',result:{status:'WAIT',reason:'NO_SIGNAL'}}]};
  if(sql.startsWith('INSERT INTO public.cb_vps_commands')){expiresParameter=params||[];assert.ok(sql.includes('CASE WHEN $4::boolean'));}
  if(sql.includes('SET stopped=true'))stopped=true;
  if(sql.includes("state IN ('delivered','queued')"))return {rows:[{id:boot,kind:'DEMO_ENTRY',reviewed:true,expires_at:new Date(now+10000)}]};
  return {rows:[]};},release:()=>{}};
 const response=await vpsPoll(new Request('https://app.invalid/api/cb/vps/poll',{method:'POST',headers:{'x-cb-worker-token':'cbvps_'+'a'.repeat(64)},body:JSON.stringify(input)}),{connect:async()=>db} as unknown as pg.Pool);
 const value=await response.json();assert.equal(response.status,200);assert.equal(expiresParameter[3],true);assert.equal(stopped,false);
 assert.equal(value.command.kind,'DEMO_ENTRY');assert.equal(value.command.untilStop,undefined);assert.equal(value.stopped,false);
});

test('persistent mode never overrides explicit stopped state even after a previous WAIT or ACK',()=>{
 const now=Date.now();
 for(const connected of [true,false]){
  assert.equal(sessionTransition({state:'scanning',expiresAt:new Date(now-1),untilStop:true,generation:1,workerBootId:boot},{generation:1,bootId:boot,connected,stopped:true},now),'stopped');
 }
});

test('completed risk rejection no longer appears as ready or waiting for confirmation',()=>{
 const text=memberBotNotice({online:true,compatible:true,armed:true,running:false,sessionState:'blocked'});
 assert.match(text,/paused/);assert.doesNotMatch(text,/Ready|Waiting for confirmation/);
});
