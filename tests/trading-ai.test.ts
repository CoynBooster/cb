import { test } from "node:test";
import assert from "node:assert/strict";
import { analyzeTradingContext, tradingAiStatus, validateContext } from "../artifacts/coyn-booster/src/lib/trading-ai.server";
const now = 1800000000000;
const env = { CB_TRADING_AI_PROVIDER: "openai", CB_TRADING_AI_MODEL: "synthetic-model", OPENAI_API_KEY: "synthetic-unit-test-credential" };
const input = () => ({ symbol: "GOLD.test", timeframe: "M1", strategyId: "unapproved-label-only", bars: Array.from({ length: 30 }, (_, i) => ({ time: now / 1000 - (30-i)*60, open: 2000, high: 2001, low: 1999, close: 2000 })) });
const reply = () => ({ model: "synthetic-returned-model", choices: [{ message: { content: JSON.stringify({ action: "WAIT", reason: "No approved entry rules were provided.", confluences: [], invalidation: "Missing reviewed strategy." }) } }], usage: { prompt_tokens: 10, completion_tokens: 20 } });

test("AI status names exact configured model/endpoint without exposing key or claiming live execution", () => {
  const status = tradingAiStatus(env);
  assert.equal(status.primary?.model, "synthetic-model");
  assert.equal(status.primary?.endpoint, "https://api.openai.com/v1/chat/completions");
  assert.equal(status.connectionVerified, false); assert.equal(status.executionEnabled, false);
  assert.ok(!JSON.stringify(status).includes(env.OPENAI_API_KEY));
  assert.equal(tradingAiStatus({}).primary, null);
  assert.equal(tradingAiStatus({ ...env, CB_TRADING_AI_MODEL: "" }).configured, false);
});

test("context requires aligned fresh closed chronological bars, not fabricated accepted order input", () => {
  assert.equal(validateContext(input(), now).bars.length, 30);
  for (const mutate of [(x: ReturnType<typeof input>) => { x.bars[29].time = now/1000; }, (x: ReturnType<typeof input>) => { x.bars[10].time += 1; }, (x: ReturnType<typeof input>) => { x.bars[0].close = 3000; }]) {
    const value = input(); mutate(value); assert.throws(() => validateContext(value, now));
  }
  assert.throws(() => validateContext(input(), now+300000));
  assert.throws(() => validateContext({ ...input(), accepted: true }, now));
});

test("valid model output records returned identity/usage but never authorizes an order", async () => {
  let calls=0;
  const result = await analyzeTradingContext(input(), env, async (url, init) => {
    calls++; assert.equal(String(url), "https://api.openai.com/v1/chat/completions"); assert.equal(init?.redirect, "error");
    const request = JSON.parse(String(init?.body)); assert.equal(request.model, env.CB_TRADING_AI_MODEL);
    assert.ok(!String(init?.body).includes(env.OPENAI_API_KEY));
    return Response.json(reply());
  }, now);
  assert.equal(calls,1); assert.equal(result.action,"WAIT"); assert.equal(result.orderAuthorized,false);
  assert.equal("returnedModel" in result && result.returnedModel,"synthetic-returned-model");
});

test("invalid/failed provider uses only explicitly configured fallback and fails closed", async () => {
  const calls: string[]=[];
  const result=await analyzeTradingContext(input(), { ...env, CB_TRADING_AI_FALLBACK_PROVIDER:"gemini",CB_TRADING_AI_FALLBACK_MODEL:"synthetic-gemini",GEMINI_API_KEY:"synthetic-key-only" }, async (url) => {
    calls.push(String(url));
    if(calls.length===1)return new Response("must not echo private content",{status:429});
    return Response.json(reply());
  },now);
  assert.equal(calls.length,2);
  assert.equal("requested" in result && result.requested?.provider,"gemini");
  const invalid=await analyzeTradingContext(input(),env,async()=>Response.json({model:"x",choices:[{message:{content:'{"action":"BUY","orderAuthorized":true}'}}]}),now);
  assert.equal(invalid.action,"WAIT");assert.equal(invalid.orderAuthorized,false);
  assert.ok(!JSON.stringify(invalid).includes("private content"));
  await assert.rejects(analyzeTradingContext(input(),{},async()=>{assert.fail("unconfigured must not fetch");},now));
});
