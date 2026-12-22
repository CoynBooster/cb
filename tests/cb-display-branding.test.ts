import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read=(path:string)=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
test('admin display labels use CB without renaming API configuration or misidentifying model',()=>{
 const panel=read('artifacts/coyn-booster/src/routes/_authenticated/cb-control-no-acces.tsx');
 assert.ok(panel.includes('requests recorded by CB. External account credits'));
 assert.ok(!panel.includes('Replit account'));
 const status=read('artifacts/coyn-booster/src/routes/api/admin-settings.ts');
 assert.ok(status.includes('name: "CB analysis integration"'));
 assert.ok(status.includes('envSet("GEMINI_API_KEY", "GOOGLE_GENERATIVE_AI_API_KEY")'));
 assert.ok(status.includes('process.env.GEMINI_MODEL'));
 assert.ok(status.includes('Default model: gemini-2.0-flash'));
});
