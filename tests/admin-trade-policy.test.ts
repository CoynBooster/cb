import assert from "node:assert/strict";
import { test } from "node:test";
import {
  DEFAULT_TRADE_POLICY,
  effectiveOrderLimit,
  effectiveRiskLimitAmount,
  effectiveSpreadLimitPoints,
  getTradePolicy,
  tradePolicyPatchSchema,
  updateTradePolicy,
} from "../artifacts/coyn-booster/src/lib/execution-mode.server";
import { estimateStopRiskAmount, normalizeBrokerMinimumLot } from "../artifacts/coyn-booster/src/lib/normalize-broker-lot";

test("global order policy uses the configured cap and has no cap when switched off", () => {
  assert.equal(effectiveOrderLimit({ orderLimitEnabled: true, maxOrders: 2 }), 2);
  assert.equal(effectiveOrderLimit({ orderLimitEnabled: true, maxOrders: 100 }), 100);
  assert.equal(effectiveOrderLimit({ orderLimitEnabled: false, maxOrders: 2 }), Number.POSITIVE_INFINITY);
});

test("global risk policy is equity-based and OFF bypasses only the soft cap", () => {
  assert.equal(effectiveRiskLimitAmount({ riskLimitEnabled: true, riskLimitPercent: 1 }, 1000), 10);
  assert.equal(effectiveRiskLimitAmount({ riskLimitEnabled: true, riskLimitPercent: 2 }, 500), 10);
  assert.equal(effectiveRiskLimitAmount({ riskLimitEnabled: false, riskLimitPercent: 1 }, 1000), null);
  assert.equal(effectiveRiskLimitAmount({ riskLimitEnabled: true, riskLimitPercent: 1 }, Number.NaN), null);
});

test("spread policy selects the asset threshold or bypasses only that threshold", () => {
  const policy = { spreadFilterEnabled: true, maxSpreadPoints: 120, maxCryptoSpreadPoints: 450 };
  assert.equal(effectiveSpreadLimitPoints(policy, "XAUUSD"), 120);
  assert.equal(effectiveSpreadLimitPoints(policy, "BTCUSD"), 450);
  assert.equal(effectiveSpreadLimitPoints({ ...policy, spreadFilterEnabled: false }, "BTCUSD"), Number.MAX_SAFE_INTEGER);
});

test("Admin policy schema rejects values beyond the retained operational limits", () => {
  assert.equal(tradePolicyPatchSchema.safeParse({ maxOrders: 6, riskLimitPercent: 2, spreadFilterEnabled: false }).success, true);
  assert.equal(tradePolicyPatchSchema.safeParse({ maxOrders: 201 }).success, false);
  assert.equal(tradePolicyPatchSchema.safeParse({ riskLimitPercent: 5 }).success, false);
  assert.equal(tradePolicyPatchSchema.safeParse({ breakEvenTriggerUsd: 1, breakEvenLockUsd: 0.5, basketCloseTargets: { XAUUSD: 10, BTCUSD: 5 } }).success, true);
  assert.equal(tradePolicyPatchSchema.safeParse({ breakEvenTriggerUsd: 0 }).success, false);
  assert.equal(tradePolicyPatchSchema.safeParse({ basketCloseTargets: { "XAUUSD;DROP": 10 } }).success, false);
});

test("broker minimum lot normalization follows the broker step and fails closed on invalid specs", () => {
  assert.equal(normalizeBrokerMinimumLot(0.03, 0.02), 0.04);
  assert.equal(normalizeBrokerMinimumLot(0.01, 0.01), 0.01);
  assert.equal(normalizeBrokerMinimumLot(0, 0.01), null);
  assert.equal(normalizeBrokerMinimumLot(0.01, Number.NaN), null);
});

test("fixed and auto lots can be checked against aggregate stop-risk budgets", () => {
  const sixFixedLots = estimateStopRiskAmount({
    stopDistance: 0.03,
    tickSize: 0.01,
    tickValue: 1,
    volumePerOrder: 0.5,
    tickets: 6,
  });
  assert.equal(sixFixedLots, 9);
  assert.ok(sixFixedLots! > 6.39);
  assert.equal(estimateStopRiskAmount({
    stopDistance: 0.03,
    tickSize: 0,
    tickValue: 1,
    volumePerOrder: 0.5,
    tickets: 6,
  }), null);
});

test("Admin switch settings persist as one global policy record", async () => {
  const queries: Array<{ sql: string; params: unknown[] }> = [];
  let saved: Record<string, unknown> = {
    default_lot_size: 0.05,
    max_orders: 3,
    high_lot_warning_threshold: 0.05,
    currency_targets: DEFAULT_TRADE_POLICY.currencyTargets,
    order_limit_enabled: false,
    risk_limit_enabled: false,
    risk_limit_percent: 1.5,
    spread_filter_enabled: false,
    max_spread_points: 90,
    max_crypto_spread_points: 300,
    break_even_trigger_usd: 1,
    break_even_lock_usd: 0.5,
    basket_close_targets: {},
    switches: {},
    updated_at: "2026-12-23T10:00:00.000Z",
  };
  const pool = {
    query: async (sql: string, params: unknown[] = []) => {
      queries.push({ sql, params });
      if (/UPDATE public\.cb_site_trade_policy/.test(sql)) {
        saved = {
          ...saved,
          break_even_trigger_usd: params[10],
          break_even_lock_usd: params[11],
          basket_close_targets: JSON.parse(String(params[12])),
          switches: JSON.parse(String(params[13])),
          updated_at: "2026-12-24T10:00:00.000Z",
        };
      }
      return { rows: [saved] };
    },
  };

  const result = await updateTradePolicy(pool as never, {
    orderLimitEnabled: false,
    riskLimitEnabled: false,
    riskLimitPercent: 1.5,
    spreadFilterEnabled: false,
    maxSpreadPoints: 90,
    maxCryptoSpreadPoints: 300,
    breakEvenTriggerUsd: 2.25,
    breakEvenLockUsd: 0.75,
    basketCloseTargets: { xauusd: 12.5, BTCUSD: 20 },
  });

  assert.equal(queries.length, 2);
  assert.match(queries[1].sql, /UPDATE public\.cb_site_trade_policy/);
  assert.equal(result.orderLimitEnabled, false);
  assert.equal(result.riskLimitEnabled, false);
  assert.equal(result.riskLimitPercent, 1.5);
  assert.equal(result.spreadFilterEnabled, false);
  assert.equal(result.maxSpreadPoints, 90);
  assert.equal(result.maxCryptoSpreadPoints, 300);
  assert.equal(result.breakEvenTriggerUsd, 2.25);
  assert.equal(result.breakEvenLockUsd, 0.75);
  assert.deepEqual(result.basketCloseTargets, { XAUUSD: 12.5, BTCUSD: 20 });

  const loaded = await getTradePolicy({
    query: async () => ({ rows: [saved] }),
  } as never);
  assert.equal(loaded.breakEvenTriggerUsd, 2.25);
  assert.deepEqual(loaded.basketCloseTargets, { XAUUSD: 12.5, BTCUSD: 20 });
});

test("USD monetary policy defaults match the Admin's documented values", () => {
  assert.equal(DEFAULT_TRADE_POLICY.breakEvenTriggerUsd, 1);
  assert.equal(DEFAULT_TRADE_POLICY.breakEvenLockUsd, 0.5);
  assert.deepEqual(DEFAULT_TRADE_POLICY.basketCloseTargets, {});
});
