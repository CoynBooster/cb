import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {normalizeWorkspaceTheme,readWorkspaceTheme,saveWorkspaceTheme,WORKSPACE_THEME_KEY} from '../artifacts/coyn-booster/src/lib/workspace-theme';
const read=(name:string)=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
const ui='artifacts/coyn-booster/src/components/cb/';
test('appearance defaults use Ocean Blue and reject arbitrary stored class names',()=>{
 for(const v of [null,undefined,'red','evil-theme','<script>',{}])assert.equal(normalizeWorkspaceTheme(v),'blue');
 assert.equal(normalizeWorkspaceTheme('brand'),'blue');
 assert.equal(readWorkspaceTheme({getItem:()=>null}),'blue');
});
test('theme preference persists only nonsecret blue brand theme and migrates legacy crimson choice',()=>{
 const values=new Map<string,string>();const storage={getItem:(key:string)=>values.get(key)??null,setItem:(key:string,value:string)=>{values.set(key,value);}};
 assert.equal(saveWorkspaceTheme(storage,'brand'),true);assert.equal(values.get(WORKSPACE_THEME_KEY),'blue');assert.equal(readWorkspaceTheme(storage),'blue');
 saveWorkspaceTheme(storage,'blue');assert.equal(readWorkspaceTheme(storage),'blue');assert.equal(values.size,1);
});
test('private browsing storage denial does not break dashboard theme',()=>{
 const storage={getItem:()=>{throw Error('denied');},setItem:()=>{throw Error('denied');}};
 assert.equal(readWorkspaceTheme(storage),'blue');assert.equal(saveWorkspaceTheme(storage,'brand'),false);
});
test('member/admin use shared appearance control and preserve session sign-out',()=>{
 for(const name of ['MemberWorkspace.tsx','ControlConsole.tsx']){
  const s=read(ui+name);assert.match(s,/useWorkspaceAppearance\(\)/);assert.match(s,/<WorkspaceAppearance/);assert.match(s,/<AccountActions preview=\{preview\}/);
 }
 const source=read(ui+'WorkspaceAppearance.tsx');assert.match(source,/aria-pressed/);assert.match(source,/storage/);assert.match(source,/window.removeEventListener/);
 assert.ok(!source.includes('memberFetch'));assert.ok(!source.includes('SUPABASE'));assert.ok(!source.includes('API_KEY'));
});
test('trading controls precede collapsed settings and scanner uses actual reported decisions',()=>{
 const s=read(ui+'MemberWorkspace.tsx');assert.ok(s.indexOf('<BotControlDeck')<s.indexOf('className="cb-trading-settings"'));
 assert.match(s,/<summary>Trading settings/);assert.match(s,/aria-label="Open positions"/);assert.match(s,/tickwireEngine\?\.session\?\.lastSignalSummary/);
 assert.doesNotMatch(s,/setScanPulse|setScanCountdown|Next Scan|"94%"|"58%"/);
 const deck=read(ui+'BotControlDeck.tsx');assert.match(deck,/disabled=\{p.busy \|\| p.preview \|\| p.running\}/);
});
test('blue theme does not override red danger/loss or green running indicators',()=>{
 const css=read(ui+'workspace.css');const blue=css.slice(css.indexOf('.cw-theme-blue{'));
 assert.match(blue,/--cb-accent:#38bdf8/);assert.doesNotMatch(blue,/\.cw-theme-blue[^{}]*\.(?:cw-danger|cb-negative|bg-emerald-400)\s*\{/);
});
test('admin no longer mounts obsolete Windows setup or simulator; providers and source remain preserved',()=>{
 const s=read(ui+'ControlConsole.tsx');
 for(const old of ['<VpsConnection','<AdminWorkerTools','<AdminMonitorSetup','<SandboxEnginePanel','<MonitorOverview'])assert.ok(!s.includes(old),old);
 for(const keep of ['<TickwireReadOnlyStatus','<OwnerManagement','<TradingAiStatus'])assert.ok(s.includes(keep),keep);
 assert.ok(!s.includes('<TickwireDemoExecutionPanel'),'kill-switch worker panel hidden from admin UI');
 const hook=read('artifacts/coyn-booster/src/lib/scalper-engine/pre-trade-hook.ts');assert.ok(hook.includes('input.killSwitchActive'),'backend kill-switch safety check preserved in pre-trade hook');
 assert.ok(read(ui+'AdminWorkerTools.tsx').includes('/api/cb/owner/vps/reconcile'));
});
test('AI model cards display loaded exact IDs without invented prices, purchases or fake selectors',()=>{
 const s=read(ui+'TradingAiStatus.tsx');assert.match(s,/Configured analysis models/);assert.match(s,/No configuration loaded/);assert.match(s,/Successful model review/);
 assert.ok(!s.includes('ai?.primaryModel ?? "gpt-6-luna-trial"'));assert.ok(!s.includes('Continue to payment'));assert.ok(!s.includes('Gemini Hydrogen Super'));
});

test('only explicit model namespaces get provider artwork; custom gateway aliases stay unverified',async()=>{
 const {modelIdentity}=await import('../artifacts/coyn-booster/src/lib/model-identity');
 assert.equal(modelIdentity('openai/gpt-example').mark,'openai');
 assert.equal(modelIdentity('anthropic/claude-example').mark,'claude');
 assert.equal(modelIdentity('google/gemini-example').mark,'gemini');
 assert.equal(modelIdentity('x-ai/grok-example').badge,'xAI');
 for(const id of [undefined,'','gpt-6-luna-trial','Gemini Hydrogen Super','fake/openai','<script>'])assert.equal(modelIdentity(id).mark,null);
});
test('local logo files preserve sources and no remote logo request is needed',()=>{
 const mark=read(ui+'ModelProviderMark.tsx');assert.ok(!mark.includes('https://'));assert.ok(!mark.includes('API_KEY'));
 for(const name of ['openai','claude','gemini']){
  const svg=read(`artifacts/coyn-booster/public/model-providers/${name}.svg`);assert.match(svg,/<svg/);assert.doesNotMatch(svg,/<script|onload=|https?:\/\/(?!www.w3.org)/i);
 }
 assert.match(read('artifacts/coyn-booster/public/model-providers/ATTRIBUTION.md'),/Trademarks/);
});


test('member reference-style deck is reported-data only with no optimistic running or raw ledger-error passthrough',()=>{
 const s=read(ui+'MemberWorkspace.tsx'),deck=read(ui+'BotControlDeck.tsx');
 assert.match(s,/<BotControlDeck/);assert.match(s,/cb-position-actions/);assert.match(s,/Manage connected accounts/);
 assert.doesNotMatch(s,/Optimistic instant state switch|throw new Error\(v.error \|\| "Engine request/);
 assert.match(s,/memberTradingFeedback\(v.errorCode\)/);assert.match(deck,/No settled results/);
 assert.match(deck,/Floating P/);assert.match(deck,/Open trades/);assert.match(deck,/Closed win rate/);
 assert.doesNotMatch(deck,/90%|Gemini Hydrogen|Math.random|fetch\(/);
});
