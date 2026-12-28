import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

test('admin menu exposes the existing private AI status panel without enabling inference',()=>{
 const source=readFileSync(new URL('../artifacts/coyn-booster/src/components/cb/ControlConsole.tsx',import.meta.url),'utf8');
 const tabs=source.split('const tabs = [')[1].split('] as const')[0];
 assert.match(tabs,/id: "ai", label: "AI Models & API Keys"/);
 assert.match(source,/tab === "ai" && <TradingAiStatus preview=\{preview\}/);
 const panel=readFileSync(new URL('../artifacts/coyn-booster/src/components/cb/TradingAiStatus.tsx',import.meta.url),'utf8');
 assert.match(panel,/Successful model review/);
 assert.match(panel,/Not yet verified/);
 assert.match(panel,/\/api\/cb\/owner\/trading-ai/);
 assert.ok(!panel.includes('process.env'));
 assert.ok(!panel.includes('method: \"POST\"'));
 assert.match(panel,/if \(preview\)/);
});
