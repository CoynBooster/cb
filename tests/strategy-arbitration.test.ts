import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_BOT_SWITCHES, normalizeBotSwitches, botSwitchesSchema } from "../artifacts/coyn-booster/src/lib/bot-switches";
import { resolveStrategyCandidates } from "../artifacts/coyn-booster/src/lib/scalper-engine/strategy-arbitration";

test("new defaults select one strategy and leave the legacy fast setup off", () => {
  const enabled = Object.entries(DEFAULT_BOT_SWITCHES)
    .filter(([key, value]) => key.startsWith("strategy") && value === true)
    .map(([key]) => key);
  assert.deepEqual(enabled, ["strategyCouncil"]);
  assert.equal(DEFAULT_BOT_SWITCHES.strategyFastMicroBreakout, false);
});

test("stored strategy selections normalize and validate independently", () => {
  const switches = normalizeBotSwitches({
    strategyCouncil: false,
    strategySrRetest: true,
    strategyReversal: false,
    strategyMomentum: true,
    strategyFastMicroBreakout: true,
  });
  assert.equal(switches.strategyCouncil, false);
  assert.equal(switches.strategySrRetest, true);
  assert.equal(switches.strategyReversal, false);
  assert.equal(switches.strategyMomentum, true);
  assert.equal(switches.strategyFastMicroBreakout, true);
  assert.equal(
    botSwitchesSchema.safeParse({ strategySrRetest: true, strategyFastMicroBreakout: true }).success,
    true,
  );
});

test("legacy priority-chain switches migrate to one selected strategy", () => {
  const switches = normalizeBotSwitches({
    strategyCouncil: true,
    strategySrRetest: true,
    strategyReversal: true,
    strategyMomentum: true,
    newEntries: true,
  });
  assert.equal(switches.strategyCouncil, true);
  assert.equal(switches.strategySrRetest, false);
  assert.equal(switches.strategyReversal, false);
  assert.equal(switches.strategyMomentum, false);
  assert.equal(switches.strategyFastMicroBreakout, false);
});

test("one enabled candidate operates by itself", () => {
  const result = resolveStrategyCandidates([
    { strategyId: "reversal", side: "BUY" as const, score: 82 },
  ]);
  assert.equal(result.selected?.strategyId, "reversal");
  assert.deepEqual(result.agreeingStrategyIds, ["reversal"]);
  assert.equal(result.conflict, false);
  assert.match(result.reason, /selected alone/);
});

test("same-direction candidates produce one highest-score entry without score inflation", () => {
  const result = resolveStrategyCandidates([
    { strategyId: "momentum", side: "BUY" as const, score: 80 },
    { strategyId: "council", side: "BUY" as const, score: 88 },
  ]);
  assert.equal(result.selected?.strategyId, "council");
  assert.equal(result.selected?.score, 88);
  assert.deepEqual(result.agreeingStrategyIds, ["council", "momentum"]);
  assert.match(result.reason, /One entry only/);
});

test("opposing candidates block rather than submit contradictory entries", () => {
  const result = resolveStrategyCandidates([
    { strategyId: "retest", side: "BUY" as const, score: 90 },
    { strategyId: "reversal", side: "SELL" as const, score: 91 },
  ]);
  assert.equal(result.selected, null);
  assert.equal(result.conflict, true);
  assert.match(result.reason, /No entry sent/);
});

test("empty or malformed candidates do not select an entry", () => {
  assert.equal(resolveStrategyCandidates([]).selected, null);
  const result = resolveStrategyCandidates([
    { strategyId: "bad-score", side: "BUY" as const, score: Number.NaN },
  ]);
  assert.equal(result.selected, null);
});
