import { vpsReportFresh } from "../artifacts/coyn-booster/src/lib/vps-health";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type pg from "pg";
import { newVpsCredential, vpsCommandSchema, vpsPollSchema, workerFresh, vpsTokenHash } from "../artifacts/coyn-booster/src/lib/vps-protocol.server";
import { resolveOwnerWorkerUserId, VPS_DDL, vpsPoll, vpsOwner } from "../artifacts/coyn-booster/src/lib/vps-api.server";

const report = () => ({ version: 1, accountNumber: "123", server: "ExactDemo", symbol: "XAUUSD", broker: "Exness", mt5Connected: false, localOrdersEnabled: false,
  error: "TERMINAL_UNAVAILABLE", snapshot: null, market: null, result: null });
test("dedicated worker secrets are hashed and distinct from chart credentials", () => {
  const a=newVpsCredential(),b=newVpsCredential();assert.match(a.token,/^cbvps_[a-f0-9]{64}$/);assert.notEqual(a.token,b.token);assert.equal(a.hash,vpsTokenHash(a.token));assert.notEqual(a.hash,a.token);
});
test("worker freshness and schema never turn process uptime into verified MT5", () => {
  assert.equal(workerFresh(null),false);assert.equal(workerFresh(new Date(1000),2000),true);assert.equal(workerFresh(new Date(1000),50000),false);assert.equal(workerFresh(new Date(3000),2000),false);
  assert.equal(vpsPollSchema.safeParse(report()).success,true);
  assert.equal(vpsPollSchema.safeParse({...report(),mt5Connected:true}).success,false);
  assert.equal(vpsPollSchema.safeParse({...report(),error:"raw password error"}).success,false);
  assert.equal(vpsPollSchema.safeParse({...report(),password:"not-allowed"}).success,false);
});
test("one-shot execution requires explicit demo and news/session review", () => {
  assert.equal(vpsCommandSchema.safeParse({kind:"PROBE",confirmDemo:true}).success,true);
  assert.equal(vpsCommandSchema.safeParse({kind:"DEMO_ENTRY",confirmDemo:true,sessionAndNewsReviewed:false}).success,false);
  assert.equal(vpsCommandSchema.safeParse({kind:"DEMO_ENTRY",confirmDemo:true,sessionAndNewsReviewed:true}).success,true);
  assert.equal(vpsCommandSchema.safeParse({kind:"BUY",confirmDemo:true,volume:100}).success,false);
});
test("worker HTTP rejects absent/chart tokens without touching storage",async()=>{
  const pool={connect:()=>assert.fail("unauthorized must not query DB")} as unknown as pg.Pool;
  for(const token of ["","cbmon_"+"a".repeat(64)]) {
    const response=await vpsPoll(new Request("https://app.invalid/api/cb/vps/poll",{method:"POST",headers:{"x-cb-worker-token":token},body:"{}"}),pool);assert.equal(response.status,401);
  }
});
test("poll binds secret to owner account and rejects crossed account before writing",async()=>{
  let committed=false,updated=false;
  const db={query:async(sql:string)=>{
    if(sql.includes("FROM public.cb_vps_workers w"))return {rows:[{user_id:"owner-a",account_number:"999",server:"Other",symbol:"XAUUSD",generation:1}]};
    if(sql==="COMMIT")committed=true;if(sql.startsWith("UPDATE"))updated=true;return {rows:[]};
  },release:()=>{}};
  const response=await vpsPoll(new Request("https://app.invalid/api/cb/vps/poll",{method:"POST",headers:{"x-cb-worker-token":newVpsCredential().token},body:JSON.stringify(report())}),{connect:async()=>db} as unknown as pg.Pool);
  assert.equal(response.status,409);assert.equal(committed,false);assert.equal(updated,false);
});
test("healthy worker report records offline status honestly and returns no command while stopped",async()=>{
  const statements:string[]=[];
  const db={query:async(sql:string,params?:unknown[])=>{statements.push(sql);
    if(sql.includes("FROM public.cb_vps_workers w"))return {rows:[{user_id:"owner-a",account_number:"123",server:"ExactDemo",symbol:"XAUUSD",generation:1,stopped:true}]};
    if(sql.startsWith("UPDATE public.cb_vps_workers")) {const value=JSON.parse(params![0] as string);assert.equal(value.mt5Connected,false);}
    return {rows:[]};},release:()=>{}};
  const response=await vpsPoll(new Request("https://app.invalid/api/cb/vps/poll",{method:"POST",headers:{"x-cb-worker-token":newVpsCredential().token},body:JSON.stringify(report())}),{connect:async()=>db} as unknown as pg.Pool);
  const value=await response.json();assert.equal(response.status,200);assert.equal(value.command,null);assert.equal(value.stopped,true);assert.ok(statements.includes("COMMIT"));
});
test("owner cannot queue a command for an offline worker",async()=>{
  const db={query:async(sql:string)=>({rows:sql.includes("SELECT * FROM public.cb_vps_workers")?[{received_at:null}]:[]}),release:()=>{}};
  const response=await vpsOwner(new Request("https://app.invalid/api/cb/owner/vps/command",{method:"POST",body:JSON.stringify({kind:"PROBE",confirmDemo:true})}),{connect:async()=>db} as unknown as pg.Pool,"owner-a");
  assert.equal(response.status,409);
});
test("VPS schema is server-only, migration matches, and chart source is preserved",()=>{
  const sql=readFileSync(new URL("../lib/db/migrations/20261221_outbound_vps.sql",import.meta.url),"utf8");assert.equal(sql.split("BEGIN;\n")[1].split("\nCOMMIT;")[0],VPS_DDL);
  for(const table of ["cb_vps_workers","cb_vps_commands"]){assert.ok(sql.includes(`ALTER TABLE public.${table} ENABLE ROW LEVEL SECURITY`));assert.ok(sql.includes(`REVOKE ALL ON public.${table} FROM anon,authenticated`));}
  const worker=readFileSync(new URL("../workers/mt5-monitor/outbound_worker.py",import.meta.url),"utf8");assert.ok(!worker.includes("HTTPServer"));assert.ok(!worker.includes("password="));
});

test("browser status expires cached online data without a successful refresh",()=>{
  const at=new Date(1000).toISOString();assert.equal(vpsReportFresh(at,2000),true);assert.equal(vpsReportFresh(at,46000),false);assert.equal(vpsReportFresh(at,999),false);assert.equal(vpsReportFresh(undefined,2000),false);
});

test("co-owner with empty/stale worker row resolves live verified co-owner worker for same account while non-owners stay isolated", async () => {
  const freshNow = new Date().toISOString();
  const fakePool = {
    query: async (sql: string, params?: unknown[]) => {
      if (sql.includes("WHERE user_id=$1") && params?.[0] === "owner-b") {
        return { rows: [{ user_id: "owner-b", account_number: "486509839", server: "Exness-MT5Trial10", symbol: "XAUUSD", received_at: null }] };
      }
      if (sql.includes("JOIN auth.users u ON u.id=w.user_id")) {
        return { rows: [{ user_id: "owner-a", received_at: freshNow }] };
      }
      return { rows: [] };
    },
  };
  assert.equal(await resolveOwnerWorkerUserId(fakePool, "owner-b", true), "owner-a");
  assert.equal(await resolveOwnerWorkerUserId(fakePool, "member-c", false), "member-c");
});
