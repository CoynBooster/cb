import { test } from "node:test";
import assert from "node:assert/strict";
import { savedAccountState } from "../artifacts/coyn-booster/src/lib/saved-account-state";
const now=1800000000000;
const binding={account_number:"123456",server:"FixtureDemo",symbol:"GOLD.test",received_at:new Date(now).toISOString()};
const snapshot={accountNumber:"123456",server:"FixtureDemo",isDemo:true,currency:"USD",balance:500,equity:501,freeMargin:490,usedMargin:11,floatingProfit:1,positions:[],history:[],wins:0,losses:0,netClosedProfit:0};
test("saved account survives offline and reload without presenting stale balances as current",()=>{
 const chart={...binding,snapshot};
 const before=savedAccountState(chart,undefined,now);assert.equal(before.connected,true);
 const after=savedAccountState(chart,undefined,now+61000);
 assert.equal(after.connected,false);assert.equal(after.monitoringConfigured,true);assert.equal(after.server,binding.server);assert.equal(after.accountNumber,binding.account_number);assert.equal(after.accountIdLastFour,"3456");assert.equal(after.activeSymbol,"GOLD.test");assert.equal(after.balance,null);assert.equal(after.botRunning,false);
 assert.deepEqual(savedAccountState(chart,undefined,now+61000),after);
});
test("Python worker data supplies member workspace without a separate live chart EA",()=>{
 const worker={...binding,report:{mt5Connected:true,snapshot}};
 const value=savedAccountState(undefined,worker,now);assert.equal(value.connected,true);assert.equal(value.balance,500);assert.equal(value.server,binding.server);assert.equal(value.bridgeMode,"outbound-worker");assert.equal(value.botRunning,false);
 const offline=savedAccountState(undefined,worker,now+46000);assert.equal(offline.connected,false);assert.equal(offline.server,binding.server);assert.equal(offline.balance,null);
});
test("wrong account report or disconnected terminal cannot expose current broker figures",()=>{
 for(const report of [{mt5Connected:true,snapshot:{...snapshot,accountNumber:"999"}},{mt5Connected:false,snapshot}]){
  const value=savedAccountState(undefined,{...binding,report},now);assert.equal(value.connected,false);assert.equal(value.balance,null);assert.equal(value.accountNumber,binding.account_number);
 }
});
test("fresh chart fallback does not mix worker and chart account identity",()=>{
 const chart={...binding,snapshot};
 const worker={...binding,account_number:"777",server:"OtherDemo",received_at:null,report:null};
 const value=savedAccountState(chart,worker,now);assert.equal(value.accountNumber,"123456");assert.equal(value.server,"FixtureDemo");assert.equal(value.balance,500);
 const later=savedAccountState(chart,worker,now+61000);assert.equal(later.accountNumber,"777");assert.equal(later.balance,null);
});
test("no saved record yields honest empty state and no implied execution",()=>{
 const value=savedAccountState();assert.equal(value.monitoringConfigured,false);assert.equal(value.accountNumber,null);assert.equal(value.server,null);assert.equal(value.botRunning,false);assert.equal(value.realTradingAllowed,false);
 assert.ok(!JSON.stringify(value).includes("token"));
});
