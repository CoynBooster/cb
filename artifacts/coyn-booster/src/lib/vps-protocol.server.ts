import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { monitorHeartbeatSchema } from "./chart-monitor.server";

const finite = z.number().finite();
export const vpsBindingSchema = z.object({ accountNumber: z.string().regex(/^[0-9]{1,20}$/),
  server: z.string().trim().min(2).max(128), symbol: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._#!+\-]{0,31}$/), broker: z.literal("Exness") }).strict();
export const commandKinds = ["PROBE", "EVALUATE", "DEMO_ENTRY", "DEMO_TEST_ORDER"] as const;
export const vpsCommandSchema = z.object({ kind: z.enum(commandKinds), confirmDemo: z.literal(true),
  sessionAndNewsReviewed: z.boolean().default(false) }).strict()
  .refine((v) => !["DEMO_ENTRY", "DEMO_TEST_ORDER"].includes(v.kind) || v.sessionAndNewsReviewed, "Demo entry requires explicit current session/news review.");
export const resultSchema = z.object({ commandId: z.string().uuid(),
  status: z.enum(["PROBE_OK", "WAIT", "DRY_RUN", "ACKNOWLEDGED", "UNKNOWN", "BLOCKED", "ERROR", "RECONCILED"]),
  reason: z.enum(["READ_ONLY_OK", "NO_SIGNAL", "RISK_REJECTED", "LOCAL_DISARMED", "EXPIRED", "DUPLICATE_OR_UNCERTAIN", "CHECKED_NO_ORDER", "BROKER_ACK", "UNCERTAIN", "FAILED", "STOPPED", "RECONCILIATION_REQUIRED", "CLOSED_BROKER_HISTORY", "POSITION_OPEN"]),
  order: z.string().regex(/^[0-9]{0,30}$/).default(""), deal: z.string().regex(/^[0-9]{0,30}$/).default(""),
  side: z.enum(["BUY", "SELL"]).optional(), volume: finite.positive().optional(), sl: finite.positive().optional(), tp: finite.positive().optional(),
  legs: z.array(z.object({order:z.string().regex(/^[1-9][0-9]{0,29}$/),deal:z.string().regex(/^[1-9][0-9]{0,29}$/),volume:finite.positive()}).strict()).min(1).max(6).optional(),
  analysisMs: finite.nonnegative().optional(),
  riskBudget: finite.nonnegative().optional(), minimumLotRisk: finite.nonnegative().optional(), requestedLotRisk: finite.nonnegative().optional(),
  riskPercent: finite.positive().max(2).optional(), sizingMode: z.enum(['automatic','fixed']).optional(),
  detail: z.enum(["NO_BREAKOUT", "TREND_OR_RSI_FILTER", "DATA_OR_FRESHNESS_CHECK", "MISSING_COST", "RISK_OR_BROKER_RULE", "EXISTING_EXPOSURE", "ENTRY_VALIDATED", "CONNECTIVITY_TEST"]).optional(),
  analysisReason: z.string().max(240).optional(),
  planReason: z.string().max(240).optional(),
  ema9: finite.nullable().optional(),
  ema21: finite.nullable().optional(),
  rsi14: finite.nullable().optional(),
  lastClose: finite.nullable().optional(),
  priorHigh: finite.nullable().optional(),
  priorLow: finite.nullable().optional(),
  submissionMs: finite.nonnegative().optional(),
  targetCommandId: z.string().uuid().optional(), positionId: z.string().regex(/^[1-9][0-9]{0,29}$/).optional(),
  closedAtMs: finite.positive().optional(), closedVolume: finite.positive().optional(), netProfit: finite.optional(),
}).strict();
const bar = z.object({ time: z.number().int().positive(), open: finite.positive(), high: finite.positive(), low: finite.positive(), close: finite.positive() }).strict();
export const vpsPollSchema = z.object({ version: z.literal(1), ...vpsBindingSchema.shape,
  bootId: z.string().uuid().optional(), capabilities: z.array(z.enum(["bounded-scan-v1","closed-trade-v1","demo-repeat-v1"])).max(3).optional(),
  spreadFilterEnabled: z.boolean().optional(), repeatEnabled: z.boolean().optional(), demoRiskPercent: finite.positive().max(2).optional(), fixedLots: finite.positive().max(1).nullable().optional(),
  mt5Connected: z.boolean(), localOrdersEnabled: z.boolean(), observedStopped: z.boolean().default(true),
  communicationError: z.enum(["NONE", "NETWORK_OR_TERMINAL", "HTTP_REJECTED"]).default("NONE"),
  error: z.enum(["NONE", "TERMINAL_UNAVAILABLE", "ACCOUNT_MISMATCH", "REAL_ACCOUNT_BLOCKED", "MARKET_DATA_UNAVAILABLE", "LOCAL_CONFIGURATION", "RECONCILIATION_REQUIRED"]),
  snapshot: monitorHeartbeatSchema.nullable(),
  market: z.object({ timeMs: finite.nonnegative(), bid: finite.positive(), ask: finite.positive(),
    point: finite.positive(), tickSize: finite.positive(), volumeMin: finite.positive(), volumeMax: finite.positive(), volumeStep: finite.positive(),
    m1: z.array(bar).max(120), tradeAllowed: z.boolean() }).strict().nullable(),
  result: resultSchema.nullable(),
}).strict().superRefine((v, ctx) => {
  if (v.mt5Connected && (!v.snapshot || v.snapshot.accountNumber !== v.accountNumber || v.snapshot.server !== v.server || !v.market || v.market.ask < v.market.bid)) {
    ctx.addIssue({ code: "custom", message: "Connected reports require matching complete demo data." });
  }
});
export function newVpsCredential() { const token = `cbvps_${randomBytes(32).toString("hex")}`; return { token, hash: vpsTokenHash(token) }; }
export const vpsTokenHash = (value: string) => createHash("sha256").update(value).digest("hex");
export function workerFresh(at: string | Date | null, now = Date.now()) {
  const t = at ? new Date(at).getTime() : NaN; return Number.isFinite(t) && now >= t && now - t < 45000;
}
