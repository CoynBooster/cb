import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { memberBotNotice } from '../artifacts/coyn-booster/src/lib/member-bot-notice';
test('every member status stays short and contains no administration diagnostics',()=>{
 for(const state of [
  {online:true,compatible:true,armed:true},
  {online:true,compatible:true,armed:true,running:true},
  {online:false},{online:true,blocked:true},{unavailable:true},
  {online:true,compatible:false},{online:true,compatible:true,armed:false}
 ]){
  const text=memberBotNotice(state);
  assert.ok(text.length<120);
  assert.doesNotMatch(text,/Windows|VPS|heartbeat|journal|reference|reconcil|order:|deal:|token|ACKNOWLEDGED/i);
 }
 assert.match(memberBotNotice({online:true,blocked:true}),/paused.*support/);
 assert.match(memberBotNotice({online:true,compatible:true,armed:true,running:true}),/Session active/);
});
test('member source cannot render raw backend blocker messages or references; admin retains them',()=>{
 const read=(p:string)=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
 const member=read('artifacts/coyn-booster/src/components/cb/MemberWorkspace.tsx');
 for(const forbidden of ['workerState.startBlock.message','workerState.startBlock.commandId','workerState.startBlock.order','workerState.startBlock.deal','Verify closed test in MT5 history','reconcileClosedTrade','Start requests bounded scanning'])assert.ok(!member.includes(forbidden),forbidden);
 assert.ok(!member.includes('setWorkerNotice(v.notice'));
 const console=read('artifacts/coyn-booster/src/components/cb/ControlConsole.tsx');
 assert.ok(!console.includes('<AdminWorkerTools preview={preview} />'), 'obsolete Windows UX is not mounted');
 assert.ok(console.includes('<TickwireReadOnlyStatus preview={preview} />'));
 const admin=read('artifacts/coyn-booster/src/components/cb/AdminWorkerTools.tsx');
 assert.ok(admin.includes('/api/cb/owner/vps/reconcile'));assert.ok(admin.includes('block.commandId'));
 assert.ok(admin.includes('Verify closed test in MT5 history'));
});

test('connected account uses one summary, not an expandable duplicate balance panel',()=>{
 const member=readFileSync(new URL('../artifacts/coyn-booster/src/components/cb/MemberWorkspace.tsx',import.meta.url),'utf8');
 assert.equal((member.match(/aria-label="Trading account summary"/g)||[]).length,1);
 assert.ok(!member.includes('View Account Info'));
 assert.ok(!member.includes('showAccountInfo'));
 for(const label of ["['Balance'","['Equity'","['Floating P&L'","['Open trades'"])assert.ok(member.includes(label),label);
 assert.ok(member.includes("displayedSnapshot ? String(displayedSnapshot.positions.length) : '—'"));
});
