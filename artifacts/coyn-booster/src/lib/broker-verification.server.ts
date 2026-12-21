import { z } from "zod";
import { monitorHeartbeatSchema, matchesMonitorBinding } from "./chart-monitor.server";

export const brokerLoginSchema = z.object({
  broker: z.enum(["exness", "deriv", "other"]),
  accountId: z.string().trim().regex(/^[0-9]{1,20}$/),
  password: z.string().min(1).max(128),
  server: z.string().trim().min(2).max(128),
  symbol: z.string().trim().regex(/^[A-Za-z0-9][A-Za-z0-9._#!+\-]{0,31}$/),
  accountMode: z.literal("demo"),
}).strict();
const number = z.number().finite().nonnegative();
export const brokerSpecsSchema = z.object({
  symbol: z.string().min(1).max(32), currency: z.string().min(1).max(16),
  leverage: z.number().int().positive(), tradeAllowed: z.boolean(), expertAllowed: z.boolean(),
  point: number.positive(), tickSize: number.positive(), tickValueLoss: number.positive(),
  volumeMin: number.positive(), volumeMax: number.positive(), volumeStep: number.positive(),
  stopsLevelPoints: number, freezeLevelPoints: number, spreadPoints: number,
  symbols: z.array(z.string().min(1).max(128)).max(2000),
}).strict().refine((v) => v.volumeMin <= v.volumeMax && v.symbols.includes(v.symbol));

export function brokerWorkerConfiguration(env: Record<string, string | undefined>) {
  try {
    const origin = new URL(env.MT5_VPS_BRIDGE_URL || "");
    const secret = env.MT5_VPS_BRIDGE_SECRET || "";
    if (origin.protocol !== "https:" || origin.username || origin.password || origin.search || origin.hash ||
        origin.pathname !== "/" || secret.length < 32) return null;
    return { origin: origin.origin, secret };
  } catch { return null; }
}

/** Does not rotate chart tokens, persist passwords, or expose the worker's response/error body. */
export async function verifyBoundBrokerAccount(
  input: z.infer<typeof brokerLoginSchema>, userId: string,
  binding: { account_number: string; server: string; symbol: string },
  configuration: { origin: string; secret: string }, transport: typeof fetch = fetch,
) {
  const clean = brokerLoginSchema.parse(input);
  if (binding.account_number !== clean.accountId || binding.server !== clean.server || binding.symbol !== clean.symbol) {
    throw new Error("Use the account, exact server and symbol already bound in private connection setup. Your token has not changed.");
  }
  const response = await transport(new URL("/verify", configuration.origin), {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(20000),
    headers: { "content-type": "application/json", "X-CB-Worker-Secret": configuration.secret },
    body: JSON.stringify({ userId, accountId: clean.accountId, password: clean.password,
      server: clean.server, activeSymbol: clean.symbol, accountMode: "demo" }),
  });
  if (!response.ok) throw new Error("The Windows worker could not verify this demo account. Check its installation, terminal binding, password and exact server privately.");
  const text = await response.text();
  if (new TextEncoder().encode(text).length > 1048576) throw new Error("Worker reply exceeds the permitted size.");
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { throw new Error("Worker returned an invalid reply."); }
  const envelope = z.object({ snapshot: monitorHeartbeatSchema, specifications: brokerSpecsSchema }).safeParse(raw);
  if (!envelope.success || !matchesMonitorBinding(binding, envelope.data.snapshot) ||
      envelope.data.specifications.symbol !== clean.symbol || envelope.data.specifications.currency !== envelope.data.snapshot.currency) {
    throw new Error("Worker account or contract specifications do not match the bound demo account.");
  }
  return { verified: true, demo: true, tokenChanged: false, executionEnabled: false,
    accountLastFour: clean.accountId.slice(-4), server: clean.server,
    specifications: envelope.data.specifications, checkedAt: new Date().toISOString() };
}
