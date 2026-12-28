import { SESSION_DDL } from "./scalping-session.server";
import { EXECUTION_MODE_DDL, EXECUTION_MODE_PROFILES, effectiveOrderLimit, executionModeSchema, getOwnerExecutionMode, getTradePolicy, setOwnerExecutionMode, tradePolicyPatchSchema, updateTradePolicy } from "./execution-mode.server";
import { brokerLotProblem } from "./normalize-broker-lot";
import {
  SUBSCRIPTIONS_DDL,
  confirmPaystackCallback,
  consumeTrialSeconds,
  getDisplayPlans,
  getMemberPlanStatus,
  getSiteControls,
  setMemberTier,
  startPaystackProCheckout,
  updateSiteControls,
} from "./subscriptions-policy.server";
import { savedAccountState } from "./saved-account-state";
import { buildLiveScannerPayload } from "./live-scanner.server";
import { resolveOwnerWorkerUserId, VPS_DDL, vpsPoll, vpsOwner } from "./vps-api.server";
import { tradingAiStatus, validateContext, analyzeTradingContext } from "./trading-ai.server";
import {
  aiBrainGateway,
  buildAiBrainPublicStatus,
  checkOpenRouterModelAvailability,
  testAiBrainModel,
} from "./ai-brain.server";
import {
  loadAiBrainState,
  recordAiBrainUsage,
  saveAiBrainModelChecks,
  saveAiBrainSelection,
} from "./ai-brain-store.server";
import { brokerLoginSchema, brokerWorkerConfiguration, verifyBoundBrokerAccount } from "./broker-verification.server";
import { checkTickwireReadOnly } from "./tickwire-readonly.server";
import { checkFxapisReadiness, tickwireSelected } from "./fxapis-readiness.server";
import {
  fetchClosedSessionResult,
  fetchDemoCurrentPrice,
  fetchDemoSymbolSpec,
  flattenAllDemoPositions,
  getTickwireExecutionConfigStatus,
  reconcileDemoAccount,
  runBrokerDemoAcceptanceTest,
} from "./tickwire-execution.server";
import {
  acquireOrRenewTickwireLease,
  clearTickwireKillSwitch,
  getTickwireLease,
  getTickwireSession,
  listTargetCertificates,
  listTickwireEvents,
  listTickwireIntents,
  listUnresolvedTickwireIntents,
  recordTickwireEvent,
  resetTickwireStats,
  TICKWIRE_LEDGER_DDL,
  tickwireAccountRef,
  updateTickwireSession,
} from "./tickwire-ledger.server";
import { routerlabPublicStatus } from "./routerlab-trading.server";
import {
  AccountError,
  accountIdSchema,
  activateWebhook,
  addAccount,
  listAccounts,
  listWebhookEvents,
  newAccountSchema,
  processWebhookEvent,
  publicWebhookUrl,
  resolveTickwireEnv,
  selectAccount,
  setAccountDeployment,
  synchronizeConfiguredAccount,
  tickwireAccountBindingConflict,
  TICKWIRE_ACCOUNTS_DDL,
} from "./tickwire-accounts.server";
import { ensureTickwireStream } from "./tickwire-stream.server";
import type { SanitizedTickwireWebhookEvent } from "./tickwire-webhook.server";
import { lastRejectedWebhook } from "./tickwire-webhook.server";
import {
  ensureTickwireWorkerLoop,
  getProcessWorkerId,
  runTickwireWorkerCycle,
  stopTickwireWorkerLoop,
} from "./tickwire-worker.server";
import type { BabyPipsSessionId } from "./babypips-timezones";
import { AI_BRAIN_MODELS, OPENROUTER_ALLOWLISTED_MODELS, ALLOWLISTED_MODEL_IDS, ROUTERLAB_GPT_MODEL } from "./ai-brain-config";
import { SLIPPAGE_WARNING } from "./symbol-policy";
import {
  isRobotPositionComment,
  matchBrokerSymbolCandidates,
  positionSideLabel,
  type StartupStepEvent,
  type StartupStreamEvent,
  type WorkspaceAccountDto,
  type WorkspaceStateDto,
} from "./bot-workspace";
import {
  clearMemberVerifiedSymbol,
  fetchBrokerSymbolList,
  readCachedOpenRouterPricingMap,
  fetchRecentClosedTrades,
  inspectRequestedSymbol,
  isWellFormedSymbolInput,
  loadMemberWorkflow,
  saveMemberModelSelection,
  saveMemberWorkflowStep,
  saveVerifiedBrokerSymbol,
  verifyExactBrokerSymbol,
} from "./bot-workspace.server";
const ALL_BABYPIPS_SESSION_IDS: BabyPipsSessionId[] = ["SYDNEY", "TOKYO", "LONDON", "NEW_YORK"];
import { freshMonitor, hashMonitorToken, matchesMonitorBinding, monitorBindingSchema, monitorHeartbeatSchema, newMonitorToken } from "./chart-monitor.server";
import { isVerifiedSiteOwner } from "./site-owners";
import { supabaseProductionCa } from "./supabase-ca.server";
import { createClient } from "@supabase/supabase-js";
import pg from "pg";
import { z } from "zod";

let pool: pg.Pool | undefined;
function database() {
  const connectionString = process.env.POSTGRES_URL || process.env.DATABASE_URL;
  if (!connectionString) throw new Error("Website database is not configured.");
  const parsed = new URL(connectionString);
  const supabaseHost = parsed.hostname.endsWith(".supabase.com") || parsed.hostname.endsWith(".supabase.co");
  if (supabaseHost) {
    for (const key of ["sslmode", "sslcert", "sslkey", "sslrootcert"]) parsed.searchParams.delete(key);
  }
  return pool ??= new pg.Pool({ connectionString: parsed.toString(),
    ...(supabaseHost ? { ssl: { ca: supabaseProductionCa, rejectUnauthorized: true } } : {}),
    max: 3, connectionTimeoutMillis: 8000, idleTimeoutMillis: 10000 });
}
let schemaReady: Promise<void> | undefined;
async function ensureWebsiteSchema() {
  if (!schemaReady) schemaReady = (async () => {
    // Fresh team-owned database only. No legacy tables/records are changed.
    await database().query(`CREATE TABLE IF NOT EXISTS public.cb_site_support (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL,
      subject text NOT NULL, message text NOT NULL,
      status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','in_progress','resolved')),
      created_at timestamptz NOT NULL DEFAULT now());
      ALTER TABLE public.cb_site_support ENABLE ROW LEVEL SECURITY;
      REVOKE ALL ON public.cb_site_support FROM anon, authenticated;
      CREATE INDEX IF NOT EXISTS cb_site_support_owner ON public.cb_site_support(user_id, created_at);
      CREATE TABLE IF NOT EXISTS public.cb_site_settings (id integer PRIMARY KEY CHECK(id=1), maintenance boolean NOT NULL DEFAULT false);
      INSERT INTO public.cb_site_settings(id) VALUES(1) ON CONFLICT DO NOTHING;
      ALTER TABLE public.cb_site_settings ENABLE ROW LEVEL SECURITY;
      REVOKE ALL ON public.cb_site_settings FROM anon,authenticated;
      CREATE TABLE IF NOT EXISTS public.cb_site_admins (user_id uuid PRIMARY KEY);
      ALTER TABLE public.cb_site_admins ENABLE ROW LEVEL SECURITY;
      REVOKE ALL ON public.cb_site_admins FROM anon,authenticated;
      CREATE TABLE IF NOT EXISTS public.cb_site_chart_monitors (
        user_id uuid PRIMARY KEY, account_number text NOT NULL, server text NOT NULL, symbol text NOT NULL,
        token_hash text NOT NULL UNIQUE, snapshot jsonb, received_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now());
      ALTER TABLE public.cb_site_chart_monitors ENABLE ROW LEVEL SECURITY;
      REVOKE ALL ON public.cb_site_chart_monitors FROM anon,authenticated;
      CREATE TABLE IF NOT EXISTS public.cb_site_ai_requests (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(), status text NOT NULL DEFAULT 'reserved',
        result jsonb);
      ALTER TABLE public.cb_site_ai_requests ENABLE ROW LEVEL SECURITY;
      REVOKE ALL ON public.cb_site_ai_requests FROM anon,authenticated;
      CREATE INDEX IF NOT EXISTS cb_site_ai_owner_time ON public.cb_site_ai_requests(user_id, created_at);`);
    await database().query(VPS_DDL);
    await database().query(SESSION_DDL);
    await database().query(EXECUTION_MODE_DDL);
    await database().query(SUBSCRIPTIONS_DDL);
  })().catch((error) => { schemaReady = undefined; throw error; });
  await schemaReady;
}
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "cache-control": "no-store" } });

let tickwireTables: Promise<unknown> | undefined;
/** Schema changes take table locks, so run them once per process, not on every status poll. */
function ensureTickwireTables() {
  tickwireTables ??= database()
    .query(TICKWIRE_ACCOUNTS_DDL)
    .then(() => database().query(TICKWIRE_LEDGER_DDL))
    .catch((error) => { tickwireTables = undefined; throw error; });
  return tickwireTables;
}

async function selectedTickwireEnv() {
  await ensureTickwireTables();
  return resolveTickwireEnv(database(), process.env);
}

/** Keeps the single market-data socket pointed at the selected account. */
async function superviseTickwireStream() {
  const env = await selectedTickwireEnv();
  let pairs: string[] = [];
  if (env.TICKWIRE_ACCOUNT_ID && env.CB_TICKWIRE_EXPECTED_LOGIN && env.CB_TICKWIRE_EXPECTED_SERVER) {
    pairs = Object.keys((await getTickwireSession(database(), "stream", env)).pairConfig ?? {});
  }
  return ensureTickwireStream(env, [...new Set(["XAUUSD", "BTCUSD", ...pairs])]);
}

let streamTimer: ReturnType<typeof setInterval> | undefined;
function startTickwireStreamSupervisor() {
  if (!tickwireSelected(process.env)) return;
  if (streamTimer) return;
  const tick = () => void superviseTickwireStream().catch(() => {});
  streamTimer = setInterval(tick, 5_000);
  streamTimer.unref?.();
  tick();
}

export async function handleTickwireWebhook(event: SanitizedTickwireWebhookEvent) {
  await ensureTickwireTables();
  return processWebhookEvent(database(), process.env, event);
}

async function tickwireAccountRoutes(request: Request, path: string, env: Record<string, string | undefined>, permanentOwner: boolean) {
  if (!tickwireSelected(env)) return json({ error: "Tickwire account management is disabled by the selected provider." }, 409);
  const action = path.slice("/api/cb/owner/tickwire/".length);
  try {
    if (request.method === "GET" && action === "accounts") {
      return json({ accounts: await listAccounts(database(), process.env), canManage: permanentOwner });
    }
    if (request.method === "GET" && action === "stream") {
      startTickwireStreamSupervisor();
      const stream = await superviseTickwireStream();
      return json(stream?.snapshot() ?? { status: "disconnected", lastError: "Tickwire account or read-only key is not configured.", symbols: [] });
    }
    if (request.method === "GET" && action === "webhook") {
      return json({
        url: publicWebhookUrl(env),
        secretConfigured: (env.TICKWIRE_WEBHOOK_SECRET?.trim().length ?? 0) >= 16,
        events: await listWebhookEvents(database()),
        lastRejected: lastRejectedWebhook(),
      });
    }
    if (request.method !== "POST") return json({ error: "Not found." }, 404);
    if (!permanentOwner) return json({ error: "Only the top owner can change trading accounts or webhooks." }, 403);
    const body = await request.json().catch(() => null);
    if (action === "webhook") return json(await activateWebhook(process.env));
    if (action === "accounts") {
      const input = newAccountSchema.safeParse(body);
      if (!input.success) return json({ error: "Enter the MT5 login number, password and exact server name." }, 400);
      return json(await addAccount(process.env, input.data));
    }
    const input = z
      .object({ accountId: accountIdSchema, confirmOpenPositions: z.boolean().optional() })
      .strict()
      .safeParse(body);
    if (!input.success) return json({ error: "Choose an account." }, 400);
    const { accountId, confirmOpenPositions } = input.data;
    const configuredAccountId = process.env.TICKWIRE_ACCOUNT_ID?.trim() || "";
    if (configuredAccountId && accountId !== configuredAccountId) {
      return json({
        error: "Select only the Tickwire account currently configured by the server. Synchronize the account binding first.",
        errorCode: "ACCOUNT_BINDING_CONFLICT",
      }, 409);
    }
    if (action === "select") {
      await selectAccount(database(), process.env, accountId, confirmOpenPositions);
      await superviseTickwireStream();
      return json({ ok: true });
    }
    if (action === "connect") {
      const nextEnv = await selectAccount(database(), process.env, accountId, confirmOpenPositions);
      await setAccountDeployment(database(), nextEnv, accountId, "deploy", confirmOpenPositions);
      await superviseTickwireStream();
      return json({ ok: true });
    }
    if (action === "disconnect") {
      const resolved = await resolveTickwireEnv(database(), process.env);
      const conflict = tickwireAccountBindingConflict(process.env, resolved);
      if (conflict) return json({
        error: "The server-configured and selected Tickwire accounts do not match. Synchronize the account binding before disconnecting.",
        errorCode: "ACCOUNT_BINDING_CONFLICT",
      }, 409);
      if (accountId !== resolved.TICKWIRE_ACCOUNT_ID) return json({
        error: "The requested account changed before disconnect. Recheck the selected account and retry.",
        errorCode: "ACCOUNT_BINDING_CONFLICT",
      }, 409);
      await setAccountDeployment(database(), resolved, accountId, "undeploy", confirmOpenPositions);
      return json({ ok: true });
    }
    return json({ error: "Not found." }, 404);
  } catch (error) {
    if (error instanceof AccountError) return json({ error: error.message, ...error.details }, error.status);
    throw error;
  }
}
const ticketSchema = z.object({ subject: z.string().trim().min(5).max(120), message: z.string().trim().min(15).max(4000) }).strict();

export async function startTickwireDemoEngine(
  owner: string,
  twEnv: Record<string, string | undefined>,
  rawBody: Record<string, unknown>,
  options?: { verifiedSymbol?: string | null; workspaceFlow?: boolean },
): Promise<Response> {
  if (!tickwireSelected(twEnv) || !tickwireSelected(process.env)) {
    return json({ error: "FXAPIS execution is not implemented. No trade was sent.", errorCode: "PROVIDER_DISABLED" }, 409);
  }
  try {
        const bindingConflict = tickwireAccountBindingConflict(process.env, twEnv);
        if (bindingConflict) {
          return json({
            error: "The server-configured Tickwire account and the selected workspace account do not match. Synchronize the account binding before starting.",
            errorCode: "ACCOUNT_BINDING_CONFLICT",
          }, 409);
        }
        const latestResolvedEnv = await resolveTickwireEnv(database(), process.env);
        if (
          tickwireAccountBindingConflict(process.env, latestResolvedEnv) ||
          latestResolvedEnv.TICKWIRE_ACCOUNT_ID !== twEnv.TICKWIRE_ACCOUNT_ID
        ) {
          return json({
            error: "The Tickwire account changed while Start was being prepared. Recheck the account binding and retry.",
            errorCode: "ACCOUNT_BINDING_CONFLICT",
          }, 409);
        }
        await database().query(TICKWIRE_LEDGER_DDL);
        const current = await getTickwireSession(database(), owner, twEnv);
        const cfg = getTickwireExecutionConfigStatus(twEnv, current, { verifiedSymbol: options?.verifiedSymbol });
        if (current.running) {
          return json({ error: "The bot is already running. Stop it before starting a new session.", errorCode: "SESSION_RUNNING" }, 409);
        }
        if (!cfg.autonomousExecutionReady) {
          return json({
            error: cfg.blockers[0] || "Demo execution prerequisites are incomplete.",
            errorCode: "EXECUTOR_NOT_ACCEPTED",
          }, 409);
        }
        const executionReview = await listUnresolvedTickwireIntents(database(), twEnv);
        if (executionReview.count > 0) {
          return json({ error: "Previous execution requests require broker reconciliation in Administration.", errorCode: "EXECUTION_REVIEW_REQUIRED" }, 409);
        }
        const body = rawBody;
        const reconciled = await reconcileDemoAccount(twEnv);
        if (!reconciled.ok || !reconciled.account) {
          return json({ error: reconciled.message, errorCode: reconciled.errorCode }, 502);
        }
        if (current.killSwitchActive || current.unknownReconcileRequired || current.dailyLockedUntilUtcDay) {
          const cleared = await clearTickwireKillSwitch(database(), owner, reconciled.positions.length, twEnv, reconciled.pendingOrderCount);
          if (!cleared.ok) {
            return json({ error: cleared.message, errorCode: cleared.errorCode ?? "KILL_SWITCH_ACTIVE" }, 409);
          }
        }
        const validSym = (s: unknown): s is string => typeof s === "string" && /^[A-Za-z0-9._\-\s]{2,32}$/.test(s.trim());
        const sanitizePairLots = (raw: unknown): Record<string, number> | undefined => {
          if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
          if (Object.keys(raw).length === 0) return {};
          const out: Record<string, number> = {};
          for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
            const sym = k.trim();
            const n = Number(v);
            if (validSym(sym) && Number.isFinite(n) && n >= 0.001) {
              out[sym] = Number(n.toFixed(4));
            }
          }
          return Object.keys(out).length > 0 ? out : undefined;
        };
        const sanitizePairConfig = (raw: unknown): Record<string, { lot: number; orders: number; enabled: boolean; auto?: boolean }> | undefined => {
          if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
          if (Object.keys(raw).length === 0) return {};
          const out: Record<string, { lot: number; orders: number; enabled: boolean; auto?: boolean }> = {};
          for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
            const sym = k.trim();
            if (!validSym(sym) || !v || typeof v !== "object") continue;
            const obj = v as Record<string, unknown>;
            const lot = Number(obj.lot);
            const orders = Number(obj.orders);
            if (Number.isFinite(lot) && lot >= 0.001) {
              out[sym] = {
                lot: Number(lot.toFixed(4)),
                orders: Number.isFinite(orders) && orders >= 1 ? Math.min(200, Math.round(orders)) : 1,
                enabled: obj.enabled !== false,
                ...(obj.auto === true ? { auto: true } : {}),
              };
            }
          }
          return Object.keys(out).length > 0 ? out : undefined;
        };
        const policy = await getTradePolicy(database());
        const orderLimit = effectiveOrderLimit(policy);
        // 0 in the saved session means "no configured limit".
        const maxTotalOpenOrders = Number.isFinite(orderLimit) ? orderLimit : 0;
        const requestedPairConfig = sanitizePairConfig(body.pairConfig) ?? current.pairConfig;
        const effectivePairSource = options?.workspaceFlow && options.verifiedSymbol
          ? { [options.verifiedSymbol]: { lot: current.pairConfig?.[options.verifiedSymbol]?.lot || 0.01, orders: 1, enabled: true, auto: true } }
          : undefined;
        const requestedPairLots = sanitizePairLots(body.pairLots);
        const pairConfigSource = effectivePairSource ?? requestedPairConfig ?? (requestedPairLots
          ? Object.fromEntries(Object.entries(requestedPairLots).map(([sym, lot]) => [sym, { lot, orders: 1, enabled: true }]))
          : { [current.symbol || "XAUUSD"]: { lot: current.maxLotSize || 0.01, orders: 1, enabled: true } });
        if (Object.keys(pairConfigSource).length === 0) {
          return json({ error: "Add at least one broker-verified pair before starting.", errorCode: "NO_PAIRS_SELECTED" }, 400);
        }
        if (!Object.values(pairConfigSource).some((entry) => entry.enabled)) {
          return json({ error: "Enable at least one pair before starting.", errorCode: "NO_ACTIVE_PAIRS" }, 400);
        }
        const verifiedPairConfig: Record<string, { lot: number; orders: number; enabled: boolean; auto?: boolean }> = {};
        for (const [sym, entry] of Object.entries(pairConfigSource)) {
          if (entry.enabled === false) {
            verifiedPairConfig[sym] = { ...entry, orders: 1, enabled: false };
            continue;
          }
          if (!cfg.symbols.includes(sym) && !policy.switches.allowAnyBrokerSymbol && options?.verifiedSymbol !== sym) {
            return json({
              error: `The demo engine has not enabled ${sym}. Turn on "Allow any broker symbol" in Admin, or add it to the server symbol list.`,
              errorCode: "SYMBOL_NOT_ENABLED",
            }, 409);
          }
          const spec = await fetchDemoSymbolSpec(twEnv, sym);
          if (!spec.ok) {
            return json({
              error: `Could not verify the broker's volume rules for ${sym}. The bot was not started.`,
              errorCode: "BROKER_SYMBOL_SPEC_UNAVAILABLE",
            }, 409);
          }
          const safeOrders = options?.workspaceFlow ? 1 : Math.max(1, Math.min(200, Math.floor(Number(entry.orders) || 1)));
          if (entry.auto || (options?.workspaceFlow && sym === options.verifiedSymbol)) {
            // The lot is calculated at each entry; the broker minimum is only the placeholder shown.
            verifiedPairConfig[sym] = { lot: spec.spec.minVolume, orders: safeOrders, enabled: true, auto: true };
            continue;
          }
          const problem = brokerLotProblem(entry.lot, spec.spec.minVolume, spec.spec.maxVolume, spec.spec.volumeStep);
          if (problem) return json({ error: `${sym}: ${problem}`, errorCode: "INVALID_LOT" }, 409);
          verifiedPairConfig[sym] = { lot: entry.lot, orders: safeOrders, enabled: true };
        }
        const pairConfig = verifiedPairConfig;
        const pairLots = Object.fromEntries(
          Object.entries(pairConfig).map(([sym, config]) => [sym, config.lot]),
        );
        const maxTotalRiskUsd = 0;
        const cooldownMinutes = current.cooldownMinutes || 5;
        const dailyLossLimitUsd = 0;
        const aiAutoManage = true;
        const trailTrigger1R = current.trailTrigger1R || 1.0;
        const trailTrigger2R = current.trailTrigger2R || 2.0;
        const riskMode = orderLimit > 1 ? "HIGH_RISK_BASKET" : "LOW_RISK";
        const pairKeys = Object.keys(pairLots);
        const symbol = options?.verifiedSymbol ?? (validSym(body.symbol)
          ? body.symbol.trim()
          : pairKeys[0] || current.symbol || cfg.symbols[0] || "XAUUSD");
        const watchlist = Array.isArray(body.watchlist)
          ? Array.from(
              new Set(
                [...pairKeys, ...body.watchlist]
                  .filter(validSym)
                  .map((s) => s.trim()),
              ),
            )
          : Array.from(new Set([...pairKeys, ...(current.watchlist || [])]));
        const rawLot = Number(body.maxLotSize);
        const maxLotSize = Number.isFinite(rawLot) && rawLot >= 0.001 ? Number(rawLot.toFixed(4)) : current.maxLotSize || 0.01;
        const rawTarget = Number(body.profitTargetUsd);
        const profitTargetUsd = Number.isFinite(rawTarget) && rawTarget >= 0 ? Math.round(rawTarget * 100) / 100 : current.profitTargetUsd || 0;
        const timezone = "Africa/Johannesburg";
        const trade24Hours = !policy.switches.sessionFilter;
        const enabledSessions: BabyPipsSessionId[] = ["LONDON", "NEW_YORK"];
        const saved = await updateTickwireSession(database(), owner, (cur) => ({
          running: true,
          ...(options?.workspaceFlow ? { restrictRiskCaps: true } : {}),
          killSwitchActive: false,
          dailyLockedUntilUtcDay: null,
          dailyMaxDrawdownPct: Math.max(0.2, cur.dailyMaxDrawdownPct || 0.2),
          riskMode,
          symbol,
          watchlist,
          pairLots,
          pairConfig,
          maxLotSize,
          maxTotalOpenOrders,
          maxTotalRiskUsd,
          cooldownMinutes,
          cooldownUntil: null,
          cooldownReason: null,
          dailyLossLimitUsd,
          aiAutoManage,
          trailTrigger1R,
          trailTrigger2R,
          profitTargetUsd,
          timezone,
          trade24Hours,
          enabledSessions,
          sessionStartedAt: new Date().toISOString(),
          // Always snapshot fresh starting balance for this new session so old profits never trigger fake target certificates
          startingBalance: reconciled.account!.balance,
          highWaterMark: reconciled.account!.balance,
          protectedProfitFloor: 0,
          lastReconciledAt: new Date().toISOString(),
          lastReason: `Started Tickwire demo worker (${riskMode}, ${pairKeys.join(", ") || symbol}, target ${profitTargetUsd > 0 ? `$${profitTargetUsd}` : "off"}).`,
        }), latestResolvedEnv);
        await recordTickwireEvent(database(), owner, "owner", "WORKER_STARTED", saved.lastReason!, undefined, twEnv);
        await acquireOrRenewTickwireLease(database(), getProcessWorkerId(), 120_000, saved.lastReason ?? "Demo worker started.", twEnv).catch(() => {});
        ensureTickwireWorkerLoop(database(), process.env);
        void runTickwireWorkerCycle(database(), twEnv, getProcessWorkerId()).catch(() => {});
        const lease = await getTickwireLease(database(), twEnv);
        return json({
          session: saved,
          lease,
          firstCycle: { status: "NO_SIGNAL", summary: "Initial scan started." },
          account: reconciled.account,
          positions: reconciled.positions,
          pendingOrderCount: reconciled.pendingOrderCount,
        });
      
  } catch (error) {
    if (error instanceof AccountError) return json({ error: error.message, ...error.details }, error.status);
    throw error;
  }
}

export async function stopTickwireDemoEngine(owner: string, twEnv: Record<string, string | undefined>): Promise<Response> {
  try {

        await database().query(TICKWIRE_LEDGER_DDL);
        stopTickwireWorkerLoop(database(), twEnv);
        const saved = await updateTickwireSession(database(), owner, () => ({
          running: false,
          lastReason: "Tickwire demo worker stopped. No new entries will be placed.",
        }), twEnv);
        await recordTickwireEvent(database(), owner, "owner", "WORKER_STOPPED", saved.lastReason!, undefined, twEnv);
        const lease = await getTickwireLease(database(), twEnv);
        return json({ session: saved, lease });
      
  } catch (error) {
    if (error instanceof AccountError) return json({ error: error.message, ...error.details }, error.status);
    throw error;
  }
}

export async function siteApi(request: Request): Promise<Response> {
  const path = new URL(request.url).pathname;
  if (path === "/api/cb/auth/settings" && request.method === "GET") {
    try {
      const base = process.env.SUPABASE_URL, key = process.env.SUPABASE_PUBLISHABLE_KEY;
      if (!base || !key) throw new Error("Missing auth configuration");
      const response = await fetch(new URL("/auth/v1/settings", base), { headers: { apikey: key }, signal: AbortSignal.timeout(8000) });
      if (!response.ok) throw new Error("Auth settings unavailable");
      const value = await response.json();
      return json({ googleEnabled: value.external?.google === true, emailConfirmationRequired: value.mailer_autoconfirm !== true });
    } catch { return json({ googleEnabled: false, emailConfirmationRequired: true, unavailable: true }, 503); }
  }
  if (path === "/api/cb/site/status" && request.method === "GET") {
    let db = false;
    try { await database().query("SELECT 1"); await ensureWebsiteSchema(); db = true; } catch (error) {
      const code = error && typeof error === "object" && "code" in error ? String(error.code).replace(/[^A-Z0-9_]/g, "").slice(0, 60) : "UNKNOWN";
      console.error("Website database connectivity check failed", code);
    }
    return json({ website: true, authConfigured: Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_PUBLISHABLE_KEY), databaseReachable: db, tradingEnabled: false }, db ? 200 : 503);
  }
  if (path === "/api/cb/site/availability" && request.method === "GET") {
    try {
      await ensureWebsiteSchema();
      const [r, controls] = await Promise.all([
        database().query("SELECT maintenance FROM public.cb_site_settings WHERE id=1"),
        getSiteControls(database()),
      ]);
      return json({
        maintenance: r.rows[0]?.maintenance === true,
        maintenanceAllowPro: controls.maintenanceAllowPro,
        maintenanceMessage: controls.maintenanceMessage,
        subscriptionsPaused: controls.subscriptionsPaused,
        freeTrialEnabled: controls.freeTrialEnabled,
      });
    }
    catch { return json({ maintenance: false, unavailable: true }, 503); }
  }
  if (path === "/api/cb/vps/poll") {
    if (!/^cbvps_[a-f0-9]{64}$/.test(request.headers.get("x-cb-worker-token") || "")) return json({ error: "Invalid worker credential." }, 401);
    try { await ensureWebsiteSchema(); return await vpsPoll(request, database()); }
    catch { return json({ error: "Worker storage unavailable." }, 503); }
  }
  if (path === "/api/cb/bridge/heartbeat" && request.method === "POST") {
    const token = request.headers.get("x-cb-bridge-token") || "";
    if (!/^cbmon_[a-f0-9]{64}$/.test(token)) return json({ error: "Invalid monitoring token." }, 401);
    const raw = await request.text();
    if (new TextEncoder().encode(raw).length > 262144) return json({ error: "Snapshot too large." }, 413);
    let value: unknown; try { value = JSON.parse(raw); } catch { return json({ error: "Invalid snapshot JSON." }, 400); }
    const parsed = monitorHeartbeatSchema.safeParse(value);
    if (!parsed.success) return json({ error: "A complete DEMO monitoring snapshot is required." }, 400);
    try {
      await ensureWebsiteSchema();
      const hash = hashMonitorToken(token);
      const found = await database().query("SELECT m.user_id,m.account_number,m.server,m.received_at,u.banned_until FROM public.cb_site_chart_monitors m JOIN auth.users u ON u.id=m.user_id WHERE m.token_hash=$1", [hash]);
      const binding = found.rows[0];
      if (!binding || binding.banned_until && Date.parse(binding.banned_until) > Date.now()) return json({ error: "Monitoring token revoked or unavailable." }, 401);
      if (binding.received_at && Date.now() - new Date(binding.received_at).getTime() < 2000) return json({ error: "Wait before sending another snapshot." }, 429);
      if (!matchesMonitorBinding(binding, parsed.data)) return json({ error: "Snapshot does not match the bound demo account and exact server." }, 409);
      const result = await database().query("UPDATE public.cb_site_chart_monitors SET snapshot=$1::jsonb,received_at=now() WHERE user_id=$2 AND token_hash=$3 RETURNING user_id", [JSON.stringify(parsed.data), binding.user_id, hash]);
      if (!result.rows.length) return json({ error: "Token changed. Reconnect with a newly issued token." }, 401);
      return json({ ok: true, botRunning: false, pendingCommand: "", executionEnabled: false });
    } catch { return json({ error: "Monitoring storage is temporarily unavailable." }, 503); }
  }
  const auth = request.headers.get("authorization");
  if (!auth?.startsWith("Bearer ")) return json({ error: "Sign in to use your workspace." }, 401);
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return json({ error: "Website authentication is not configured." }, 503);
  const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await client.auth.getUser(auth.slice(7));
  if (error || !data.user) return json({ error: "Your session is invalid or expired. Sign in again." }, 401);
  if (data.user.banned_until && Date.parse(data.user.banned_until) > Date.now()) return json({ error: "This website account is suspended. Contact support." }, 403);
  const owner = data.user.id;
  const permanentOwner = isVerifiedSiteOwner(data.user);
  let delegatedAdmin = false;
  try { await ensureWebsiteSchema(); delegatedAdmin = (await database().query("SELECT 1 FROM public.cb_site_admins WHERE user_id=$1", [owner])).rows.length > 0; }
  catch { return json({ error: "Account permissions could not be verified." }, 503); }
  const siteOwner = permanentOwner || delegatedAdmin;
  if (path === "/api/cb/account/access" && request.method === "GET") {
    const plan = await getMemberPlanStatus(database(), owner, siteOwner);
    return json({ role: permanentOwner ? "owner" : delegatedAdmin ? "admin" : "member", tier: plan.tier });
  }
  if (path.startsWith("/api/cb/owner/")) {
    if (!siteOwner) return json({ error: "Verified owner access is required. Sign in with Google using an authorized owner address." }, 403);
    try {
      if (path === "/api/cb/owner/fxapis-readiness" && request.method === "GET") {
        if (!permanentOwner) return json({ error: "Only the top owner can inspect FXAPIS readiness." }, 403);
        const status = await checkFxapisReadiness(process.env);
        return json(status, status.ok ? 200 : 503);
      }
      await ensureWebsiteSchema();
      const twEnv = path.startsWith("/api/cb/owner/tickwire") ? await selectedTickwireEnv() : process.env;
      if (path.startsWith("/api/cb/owner/tickwire/")) {
        return await tickwireAccountRoutes(request, path, twEnv, permanentOwner);
      }
      if (path === "/api/cb/owner/tickwire-status" && request.method === "GET") {
        if (!tickwireSelected(twEnv)) return json({
          state: "blocked", checkedAt: new Date().toISOString(), errorCode: "PROVIDER_DISABLED",
          message: "Tickwire is not the selected execution provider.", accountVerified: false, symbols: [],
        }, 409);
        const status = await checkTickwireReadOnly(twEnv);
        return json(status, status.state === "blocked" ? 502 : 200);
      }
      if (path === "/api/cb/owner/tickwire-engine" && request.method === "GET") {
        const baseConfig = getTickwireExecutionConfigStatus(twEnv);
        if (!tickwireSelected(twEnv)) {
          return json({ config: baseConfig, session: null, lease: null, intents: [], events: [],
            notice: "Tickwire execution is disabled by this deployment; old session and broker positions are not confirmed stopped or closed." });
        }
        if (!baseConfig.accountBindingConfigured) {
          return json({ config: baseConfig, session: null, lease: null, intents: [], events: [] });
        }
        await database().query(TICKWIRE_LEDGER_DDL);
        const session = await getTickwireSession(database(), owner, twEnv);
        const since = session.statsResetAt ?? null;
        const [lease, intents, events, certificates, closedResult, executionReview] = await Promise.all([
          getTickwireLease(database(), twEnv),
          listTickwireIntents(database(), owner, 25, twEnv),
          listTickwireEvents(database(), owner, 40, twEnv, since),
          listTargetCertificates(database(), true, twEnv, since),
          session.sessionStartedAt
            ? fetchClosedSessionResult(twEnv, session.sessionStartedAt, Date.now()).catch(() => null)
            : Promise.resolve(null),
          listUnresolvedTickwireIntents(database(), twEnv),
        ]);
        const config = getTickwireExecutionConfigStatus(twEnv, session);
        // Never auto-start the worker loop from a read-only GET; only explicit Start activates trading.
        // Entries come from the bot log; wins and losses only from the broker's closed-trade history.
        let buys = 0;
        let sells = 0;
        const wins = closedResult?.wins ?? 0;
        const losses = closedResult?.losses ?? 0;
        const strategyCounts = new Map<string, number>();
        for (const ev of events) {
          const msg = String(ev.message || "");
          if (ev.eventType === "ORDER_SUBMITTED" || ev.eventType === "ORDER_ACKNOWLEDGED") {
            if (/\bBUY\b/i.test(msg)) buys += 1;
            else if (/\bSELL\b/i.test(msg)) sells += 1;
            const stratMatch = msg.match(/strategies:\s*([^,)]+)/i) || msg.match(/\(([^)]+)\)/);
            if (stratMatch && stratMatch[1]) {
              for (const part of stratMatch[1].split("+")) {
                const name = part.trim();
                if (name.length >= 2 && name.length <= 36 && !/score|R:R|BUY|SELL|SL=/i.test(name)) {
                  strategyCounts.set(name, (strategyCounts.get(name) || 0) + 1);
                }
              }
            }
          }
        }
        const totalTrades = buys + sells;
        const settled = wins + losses;
        const tradeSummary = {
          totalTrades,
          buys,
          sells,
          wins,
          losses,
          winRatePct: settled > 0 ? Math.round((wins / settled) * 100) : 0,
        };
        const strategyLeaderboard = Array.from(strategyCounts.entries())
          .map(([name, count]) => ({ name, count }))
          .sort((a, b) => b.count - a.count)
          .slice(0, 8);
        const modeRes = await database()
          .query(`SELECT mode FROM public.cb_owner_execution_modes ORDER BY updated_at DESC LIMIT 1`)
          .catch(() => ({ rows: [] as { mode?: string }[] }));
        const executionMode = modeRes.rows[0]?.mode === "hft_tick" ? "hft_tick" : "standard";
        return json({ config, session, lease, intents, events, executionReview, tradeSummary, strategyLeaderboard, certificates, executionMode });
      }
      if (path === "/api/cb/owner/tickwire-engine/symbol-spec" && request.method === "GET") {
        const sym = new URL(request.url).searchParams.get("symbol")?.trim() || "";
        if (!sym || !/^[A-Za-z0-9._\-\s]{2,32}$/.test(sym)) {
          return json({ ok: false, error: "Invalid symbol" }, 400);
        }
        const [specRes, priceRes, recRes] = await Promise.all([
          fetchDemoSymbolSpec(twEnv, sym),
          fetchDemoCurrentPrice(twEnv, sym),
          reconcileDemoAccount(twEnv),
        ]);
        const fallbackContractSize = sym.toUpperCase().startsWith("XAU")
          ? 100
          : sym.toUpperCase().startsWith("BTC") || sym.toUpperCase().startsWith("ETH")
            ? 1
            : sym.toUpperCase().startsWith("US") || sym.toUpperCase().startsWith("NAS")
              ? 1
              : 100_000;
        const leverage = recRes.ok && recRes.account?.leverage ? recRes.account.leverage : 500;
        const currency = recRes.ok && recRes.account?.currency ? recRes.account.currency : "USD";
        if (!specRes.ok) {
          return json({
            ok: false,
            symbol: sym,
            minVolume: 0.01,
            maxVolume: 100,
            volumeStep: 0.01,
            contractSize: fallbackContractSize,
            bid: priceRes.ok ? priceRes.price.bid : 0,
            ask: priceRes.ok ? priceRes.price.ask : 0,
            leverage,
            currency,
            message: specRes.message,
          });
        }
        return json({
          ok: true,
          symbol: sym,
          minVolume: specRes.spec.minVolume,
          maxVolume: specRes.spec.maxVolume,
          volumeStep: specRes.spec.volumeStep,
          digits: specRes.spec.digits,
          point: specRes.spec.point,
          contractSize: specRes.spec.contractSize ?? fallbackContractSize,
          bid: priceRes.ok ? priceRes.price.bid : 0,
          ask: priceRes.ok ? priceRes.price.ask : 0,
          spreadPrice: priceRes.ok ? priceRes.price.spreadPrice : 0,
          leverage,
          currency,
        });
      }
      if (path === "/api/cb/owner/tickwire-engine/close-all" && request.method === "POST") {
        const latestEnv = await resolveTickwireEnv(database(), process.env);
        const bindingConflict = tickwireAccountBindingConflict(process.env, latestEnv);
        if (bindingConflict) return json({
          error: "The server-configured and selected Tickwire accounts do not match. Synchronize the account binding before closing trades.",
          errorCode: "ACCOUNT_BINDING_CONFLICT",
        }, 409);
        if (latestEnv.TICKWIRE_ACCOUNT_ID !== twEnv.TICKWIRE_ACCOUNT_ID) return json({
          error: "The selected Tickwire account changed. Recheck the account binding before closing trades.",
          errorCode: "ACCOUNT_BINDING_CONFLICT",
        }, 409);
        await database().query(TICKWIRE_LEDGER_DDL);
        const flatten = await flattenAllDemoPositions(latestEnv, `manual-closeall-${Date.now()}`, fetch, true);
        const cleanDetail = flatten.ok
          ? flatten.message
          : flatten.message.replace(/^Kill switch engaged locally,\s*but\s*/i, "Broker close-all timed out: ");
        const msg = `Close All Trades: ${cleanDetail}`;
        await recordTickwireEvent(database(), owner, "owner", "MANUAL_CLOSE_ALL", msg, undefined, latestEnv);
        const saved = await updateTickwireSession(database(), owner, () => ({
          lastSignalSummary: msg,
          lastReason: msg,
        }), latestEnv);
        return json({ ok: flatten.ok, message: cleanDetail, session: saved });
      }
      if (path === "/api/cb/owner/tickwire-engine/accept-demo" && request.method === "POST") {
        const latestEnv = await resolveTickwireEnv(database(), process.env);
        const bindingConflict = tickwireAccountBindingConflict(process.env, latestEnv);
        if (bindingConflict) return json({
          error: "The server-configured and selected Tickwire accounts do not match. Synchronize the account binding before running the demo acceptance test.",
          errorCode: "ACCOUNT_BINDING_CONFLICT",
        }, 409);
        if (latestEnv.TICKWIRE_ACCOUNT_ID !== twEnv.TICKWIRE_ACCOUNT_ID) return json({
          error: "The selected Tickwire account changed. Recheck the account binding before running the demo acceptance test.",
          errorCode: "ACCOUNT_BINDING_CONFLICT",
        }, 409);
        await database().query(TICKWIRE_LEDGER_DDL);
        const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
        const cfg = getTickwireExecutionConfigStatus(latestEnv);
        const symbol =
          typeof body.symbol === "string" && cfg.symbols.includes(body.symbol.trim())
            ? body.symbol.trim()
            : cfg.symbols[0] || "XAUUSD";
        const result = await runBrokerDemoAcceptanceTest(latestEnv, database(), owner, symbol);
        const session = await getTickwireSession(database(), owner, latestEnv);
        const nextConfig = getTickwireExecutionConfigStatus(latestEnv, session);
        if (!result.ok) {
          return json({ error: result.message, errorCode: result.errorCode, steps: result.steps, session, config: nextConfig }, 409);
        }
        return json({ ok: true, steps: result.steps, message: result.message, session, config: nextConfig });
      }
      if (path === "/api/cb/owner/tickwire-engine/start" && request.method === "POST") {
        const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
        const latestEnv = await resolveTickwireEnv(database(), process.env);
        const bindingConflict = tickwireAccountBindingConflict(process.env, latestEnv);
        if (bindingConflict || latestEnv.TICKWIRE_ACCOUNT_ID !== twEnv.TICKWIRE_ACCOUNT_ID) {
          return json({
            error: "The selected Tickwire account changed. Recheck the account binding before starting.",
            errorCode: "ACCOUNT_BINDING_CONFLICT",
          }, 409);
        }
        return startTickwireDemoEngine(owner, latestEnv, body);
      }
      if (path === "/api/cb/owner/tickwire-engine/preferences" && request.method === "POST") {
        await database().query(TICKWIRE_LEDGER_DDL);
        const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
        const current = await getTickwireSession(database(), owner, twEnv);
        if (
          current.running &&
          (Object.prototype.hasOwnProperty.call(body, "pairConfig") || Object.prototype.hasOwnProperty.call(body, "pairLots"))
        ) {
          return json({ error: "Stop the demo session before changing its pair list.", errorCode: "SESSION_RUNNING" }, 409);
        }
        const policy = await getTradePolicy(database());
        const orderLimit = effectiveOrderLimit(policy);
        const maxTotalOpenOrders = Number.isFinite(orderLimit) ? orderLimit : 0;
        const validSym = (s: unknown): s is string => typeof s === "string" && /^[A-Za-z0-9._\-\s]{2,32}$/.test(s.trim());
        const pairLots = (() => {
          const raw = body.pairLots;
          if (!raw || typeof raw !== "object" || Array.isArray(raw)) return current.pairLots;
          if (Object.keys(raw).length === 0) return {};
          const out: Record<string, number> = {};
          for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
            const sym = k.trim();
            const n = Number(v);
            if (validSym(sym) && Number.isFinite(n) && n >= 0.001) {
              out[sym] = Number(n.toFixed(4));
            }
          }
          return Object.keys(out).length > 0 ? out : current.pairLots;
        })();
        const riskMode = orderLimit > 1 ? "HIGH_RISK_BASKET" : "LOW_RISK";
        const symbol =
          validSym(body.symbol)
            ? body.symbol.trim()
            : current.symbol;
        const watchlist = Array.isArray(body.watchlist)
          ? Array.from(
              new Set(
                body.watchlist
                  .filter(validSym)
                  .map((s) => s.trim()),
              ),
            )
          : current.watchlist || [];
        const rawLot = Number(body.maxLotSize);
        const maxLotSize =
          Number.isFinite(rawLot) && rawLot >= 0.001
            ? Number(rawLot.toFixed(4))
            : current.maxLotSize;
        const rawTarget = Number(body.profitTargetUsd);
        // Lock Profit Target while bot is actively running — cannot change mid-session
        const profitTargetUsd =
          !current.running && Number.isFinite(rawTarget) && rawTarget >= 0
            ? Math.round(rawTarget * 100) / 100
            : current.profitTargetUsd || 0;
        const timezone = "Africa/Johannesburg";
        const trade24Hours = !policy.switches.sessionFilter;
        const enabledSessions: BabyPipsSessionId[] = ["LONDON", "NEW_YORK"];
        const pairConfig = (() => {
          const raw = body.pairConfig;
          if (!raw || typeof raw !== "object" || Array.isArray(raw)) return current.pairConfig;
          if (Object.keys(raw).length === 0) return {};
          const out: Record<string, { lot: number; orders: number; enabled: boolean; auto?: boolean }> = {};
          for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
            const sym = k.trim();
            if (!validSym(sym) || !v || typeof v !== "object") continue;
            const obj = v as Record<string, unknown>;
            const lot = Number(obj.lot);
            const orders = Number(obj.orders);
            if (Number.isFinite(lot) && lot >= 0.001) {
              out[sym] = {
                lot: Number(lot.toFixed(4)),
                orders: Number.isFinite(orders) && orders >= 1 ? Math.min(200, Math.round(orders)) : 1,
                enabled: obj.enabled !== false,
                ...(obj.auto === true ? { auto: true } : {}),
              };
            }
          }
          return Object.keys(out).length > 0 ? out : current.pairConfig;
        })();
        const maxTotalRiskUsd = 0;
        const cooldownMinutes = 5;
        const dailyLossLimitUsd = 0;
        const aiAutoManage = true;
        const trailTrigger1R = current.trailTrigger1R || 1.0;
        const trailTrigger2R = current.trailTrigger2R || 2.0;
        const saved = await updateTickwireSession(database(), owner, () => ({
          riskMode,
          symbol,
          watchlist,
          pairLots,
          pairConfig,
          maxLotSize,
          maxTotalOpenOrders,
          maxTotalRiskUsd,
          cooldownMinutes,
          dailyLossLimitUsd,
          aiAutoManage,
          trailTrigger1R,
          trailTrigger2R,
          profitTargetUsd,
          timezone,
          trade24Hours,
          enabledSessions,
        }), twEnv);
        return json({ ok: true, session: saved });
      }
      if (path === "/api/cb/owner/tickwire-engine/reset-stats" && request.method === "POST") {
        await database().query(TICKWIRE_LEDGER_DDL);
        const reset = await resetTickwireStats(database(), owner, twEnv);
        if (!reset.ok) {
          return json({ error: "Stop the bot before resetting stats.", errorCode: "SESSION_RUNNING", session: reset.session }, 409);
        }
        return json({ ok: true, session: reset.session });
      }
      if (path === "/api/cb/owner/tickwire-engine/stop" && request.method === "POST") {
        return stopTickwireDemoEngine(owner, twEnv);
      }
      if (path === "/api/cb/owner/tickwire-engine/flatten" && request.method === "POST") {
        const latestEnv = await resolveTickwireEnv(database(), process.env);
        const bindingConflict = tickwireAccountBindingConflict(process.env, latestEnv);
        if (bindingConflict) return json({
          error: "The server-configured and selected Tickwire accounts do not match. Synchronize the account binding before flattening.",
          errorCode: "ACCOUNT_BINDING_CONFLICT",
        }, 409);
        if (latestEnv.TICKWIRE_ACCOUNT_ID !== twEnv.TICKWIRE_ACCOUNT_ID) return json({
          error: "The selected Tickwire account changed. Recheck the account binding before flattening.",
          errorCode: "ACCOUNT_BINDING_CONFLICT",
        }, 409);
        await database().query(TICKWIRE_LEDGER_DDL);
        stopTickwireWorkerLoop(database(), latestEnv);
        const current = await getTickwireSession(database(), owner, latestEnv);
        const cfg = getTickwireExecutionConfigStatus(latestEnv, current);
        if (!cfg.tradingKeyConfigured) {
          const message = "Tickwire entries stopped locally, but TICKWIRE_TRADING_API_KEY is not configured. Manage open positions in MT5.";
          const saved = await updateTickwireSession(database(), owner, () => ({
            running: false, killSwitchActive: true, lastReason: message,
          }), latestEnv);
          await recordTickwireEvent(database(), owner, "owner", "FLATTEN_UNAVAILABLE", message, undefined, latestEnv);
          return json({ error: message, errorCode: "TRADING_KEY_MISSING", session: saved }, 409);
        }
        const flatten = await flattenAllDemoPositions(latestEnv, String(Date.now()), fetch, true);
        const saved = await updateTickwireSession(database(), owner, () => ({
          running: false,
          killSwitchActive: true,
          unknownReconcileRequired: !flatten.ok,
          lastReason: flatten.message,
        }), latestEnv);
        await recordTickwireEvent(database(), owner, "owner", flatten.ok ? "FLATTEN_VERIFIED" : "FLATTEN_INCOMPLETE", flatten.message, undefined, latestEnv);
        const lease = await getTickwireLease(database(), latestEnv);
        return json({ ok: flatten.ok, flatten, session: saved, lease }, flatten.ok ? 200 : 502);
      }
      if (path === "/api/cb/owner/tickwire-engine/reconcile" && request.method === "POST") {
        const reconciled = await reconcileDemoAccount(twEnv);
        if (!reconciled.ok || !reconciled.account) {
          return json({ error: reconciled.message, errorCode: reconciled.errorCode }, 502);
        }
        await database().query(TICKWIRE_LEDGER_DDL);
        const saved = await updateTickwireSession(database(), owner, () => ({
          lastReconciledAt: new Date().toISOString(),
          lastReason: reconciled.message,
        }), twEnv);
        await recordTickwireEvent(database(), owner, "owner", "RECONCILE", reconciled.message, undefined, twEnv);
        return json({ session: saved, account: reconciled.account, positions: reconciled.positions, pendingOrderCount: reconciled.pendingOrderCount });
      }
      if (path === "/api/cb/owner/tickwire-engine/reset-kill-switch" && request.method === "POST") {
        await database().query(TICKWIRE_LEDGER_DDL);
        const reconciled = await reconcileDemoAccount(twEnv);
        if (!reconciled.ok) {
          return json({ error: reconciled.message, errorCode: reconciled.errorCode }, 502);
        }
        const cleared = await clearTickwireKillSwitch(database(), owner, reconciled.positions.length, twEnv, reconciled.pendingOrderCount);
        if (!cleared.ok) {
          return json({ error: cleared.message, errorCode: cleared.errorCode, session: cleared.session }, 409);
        }
        await recordTickwireEvent(database(), owner, "owner", "KILL_SWITCH_RESET", cleared.message, undefined, twEnv);
        return json({ ok: true, session: cleared.session, message: cleared.message });
      }
      if (path === "/api/cb/owner/vps" || path.startsWith("/api/cb/owner/vps/")) return await vpsOwner(request, database(), owner, permanentOwner);
      if (path === "/api/cb/owner/monitor") {
        if (request.method === "GET") {
          const r = await database().query("SELECT account_number,server,symbol,received_at FROM public.cb_site_chart_monitors WHERE user_id=$1", [owner]);
          const row = r.rows[0]; return json({ configured: Boolean(row), accountNumber: row?.account_number ?? "", server: row?.server ?? "", symbol: row?.symbol ?? "XAUUSD", online: freshMonitor(row?.received_at), receivedAt: row?.received_at ?? null });
        }
        if (request.method === "POST") {
          const parsed = monitorBindingSchema.safeParse(await request.json().catch(() => null));
          if (!parsed.success) return json({ error: "Enter numeric account number, exact server and symbol." }, 400);
          const fresh = newMonitorToken();
          await database().query(`INSERT INTO public.cb_site_chart_monitors(user_id,account_number,server,symbol,token_hash) VALUES($1,$2,$3,$4,$5)
            ON CONFLICT(user_id) DO UPDATE SET account_number=excluded.account_number,server=excluded.server,symbol=excluded.symbol,token_hash=excluded.token_hash,snapshot=NULL,received_at=NULL`, [owner, parsed.data.accountNumber, parsed.data.server, parsed.data.symbol, fresh.hash]);
          return json({ token: fresh.token, configured: true, online: false, heartbeatUrl: "https://www.coynbooster.site/api/cb/bridge/heartbeat" });
        }
        if (request.method === "DELETE") { await database().query("DELETE FROM public.cb_site_chart_monitors WHERE user_id=$1", [owner]); return json({ revoked: true }); }
        return json({ error: "Method not allowed." }, 405);
      }
      if (path === "/api/cb/owner/ai-models" && request.method === "GET") {
        if (!siteOwner) return json({ error: "Administrator access required." }, 403);
        const state = await loadAiBrainState(database());
        return json(buildAiBrainPublicStatus({ selection: state.selection, usage: state.usage, modelChecks: state.modelChecks, env: process.env }));
      }
      if (path === "/api/cb/owner/ai-models" && request.method === "PUT") {
        if (!siteOwner) return json({ error: "Administrator access required." }, 403);
        const payload = await request.json().catch(() => null);
        try {
          if (payload && typeof payload === "object" &&
              (payload.primaryModelId === ROUTERLAB_GPT_MODEL.id ||
               (Array.isArray(payload.reviewerModelIds) && payload.reviewerModelIds.includes(ROUTERLAB_GPT_MODEL.id)))) {
            const currentSession = await getTickwireSession(database(), owner, await selectedTickwireEnv());
            if (currentSession.running) return json({ error: "Stop the demo bot before selecting RouterLab. Start it again when you are ready." }, 409);
          }
          const selection = await saveAiBrainSelection(database(), payload);
          const state = await loadAiBrainState(database());
          return json(buildAiBrainPublicStatus({ selection, usage: state.usage, modelChecks: state.modelChecks, env: process.env }));
        } catch (err) {
          return json({ error: err instanceof Error ? err.message : "Invalid AI model configuration." }, 400);
        }
      }
      if (path === "/api/cb/owner/ai-models/check" && request.method === "POST") {
        if (!siteOwner) return json({ error: "Administrator access required." }, 403);
        const check = await checkOpenRouterModelAvailability(process.env);
        const checkedAt = new Date().toISOString();
        const state = await loadAiBrainState(database());
        if (check.ok) {
          const availableSet = new Set(check.availableIds);
          const patch: Record<string, { available: boolean; lastCheckedAt: string; lastErrorCode: string | null }> = {};
          for (const model of OPENROUTER_ALLOWLISTED_MODELS) {
            patch[model.id] = { available: availableSet.has(model.id), lastCheckedAt: checkedAt, lastErrorCode: availableSet.has(model.id) ? null : "model_unavailable" };
          }
          await saveAiBrainModelChecks(database(), patch);
        }
        const refreshed = await loadAiBrainState(database());
        return json({ ...buildAiBrainPublicStatus({ selection: refreshed.selection, usage: refreshed.usage, modelChecks: refreshed.modelChecks, env: process.env }), errorCode: check.errorCode });
      }
      if (path === "/api/cb/owner/ai-models/test" && request.method === "POST") {
        if (!siteOwner) return json({ error: "Administrator access required." }, 403);
        const body = (await request.json().catch(() => null)) as { modelId?: string } | null;
        const modelId = typeof body?.modelId === "string" ? body.modelId.trim() : "";
        if (!modelId) return json({ error: "modelId is required." }, 400);
        const testResult = await testAiBrainModel(modelId, process.env);
        const nowIso = new Date().toISOString();
        await saveAiBrainModelChecks(database(), {
          [modelId]: {
            available: testResult.ok ? true : testResult.errorCode === "model_unavailable" ? false : undefined,
            lastCheckedAt: nowIso,
            ...(testResult.ok ? { lastTestPassedAt: nowIso } : {}),
            lastErrorCode: testResult.errorCode,
            lastLatencyMs: testResult.latencyMs,
            lastReportedCostUsd: testResult.reportedCostUsd,
          },
        });
        await recordAiBrainUsage(database(), {
          modelId,
          role: "connectivity_test",
          ok: testResult.ok,
          errorCode: testResult.errorCode,
          latencyMs: testResult.latencyMs,
          reportedCostUsd: testResult.reportedCostUsd,
        }).catch(() => {});
        const refreshed = await loadAiBrainState(database());
        return json({ ...buildAiBrainPublicStatus({ selection: refreshed.selection, usage: refreshed.usage, modelChecks: refreshed.modelChecks, env: process.env }), testResult });
      }
      if (path === "/api/cb/owner/trading-ai" && request.method === "GET") {
        const recent = await database().query("SELECT id,created_at,status,result FROM public.cb_site_ai_requests WHERE user_id=$1 ORDER BY created_at DESC LIMIT 10", [owner]);
        let routerlabReviews: { id: string; created_at: string; status: string; result: unknown }[] = [];
        let callsUsed = 0;
        let ledgerAvailable = true;
        try {
          await ensureTickwireTables();
          const usage = await database().query(
            `SELECT COALESCE(SUM(CASE WHEN status='reserved' THEN 2
                      ELSE LEAST(2,GREATEST(0,COALESCE(NULLIF(result->>'calls','')::integer,0))) END),0)::int AS calls
             FROM public.cb_tickwire_ai_reviews WHERE created_at>now()-interval '1 hour'
               AND result->>'scope'='routerlab_candidate_review'`,
          );
          callsUsed = Number(usage.rows[0]?.calls) || 0;
          const selected = await selectedTickwireEnv();
          try {
            const accountRef = tickwireAccountRef(selected);
            const rows = await database().query(
              "SELECT id,created_at,status,result FROM public.cb_tickwire_ai_reviews WHERE account_ref=$1 ORDER BY created_at DESC LIMIT 10",
              [accountRef],
            );
            routerlabReviews = rows.rows;
          } catch {
            // A new account has no account-scoped review history yet.
          }
        } catch {
          ledgerAvailable = false;
        }
        const routerlab = routerlabPublicStatus(process.env, routerlabReviews[0] ?? null, {
          callsUsed,
          ledgerAvailable,
        });
        return json({ ...tradingAiStatus(process.env), routerlab, routerlabReviews, recentRequests: recent.rows });
      }
      if (path === "/api/cb/owner/trading-ai/context" && request.method === "POST") {
        if (!tradingAiStatus(process.env).configured) return json({ error: "Trading AI provider/exact model is not configured. No inference was sent." }, 503);
        const raw = await request.text();
        if (new TextEncoder().encode(raw).length > 65536) return json({ error: "Context too large." }, 413);
        let input: ReturnType<typeof validateContext>;
        try { input = validateContext(JSON.parse(raw), Date.now()); }
        catch { return json({ error: "Supply 30–120 fresh complete aligned M1 or M5 candles, symbol and strategy ID. No analysis sent." }, 400); }
        const conn = await database().connect();
        let id: string;
        try {
          await conn.query("BEGIN");
          await conn.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [`ai-context:${owner}`]);
          const count = await conn.query("SELECT count(*)::int AS n FROM public.cb_site_ai_requests WHERE user_id=$1 AND created_at>now()-interval '1 hour'", [owner]);
          if (count.rows[0].n >= 10) { await conn.query("ROLLBACK"); return json({ error: "Context budget reached: ten reserved requests per hour. No inference sent." }, 429); }
          const row = await conn.query("INSERT INTO public.cb_site_ai_requests(user_id) VALUES($1) RETURNING id", [owner]);
          id = row.rows[0].id; await conn.query("COMMIT");
        } catch { await conn.query("ROLLBACK"); return json({ error: "AI usage reservation unavailable. No inference sent." }, 503); }
        finally { conn.release(); }
        // Reservations are not refunded on timeouts/unknown outcomes: provider billing may have occurred.
        try {
          const result = await analyzeTradingContext(input, process.env);
          await database().query("UPDATE public.cb_site_ai_requests SET status='completed',result=$1::jsonb WHERE id=$2 AND user_id=$3", [JSON.stringify(result), id, owner]);
          return json({ requestId: id, ...result });
        } catch {
          await database().query("UPDATE public.cb_site_ai_requests SET status='failed' WHERE id=$1 AND user_id=$2", [id, owner]);
          return json({ error: "Context analysis failed. Trading remains blocked; usage reservation retained." }, 503);
        }
      }
      const serviceKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
      const admin = serviceKey ? createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
      if (path === "/api/cb/owner/maintenance") {
        if (request.method === "GET") {
          const [r, controls] = await Promise.all([
            database().query("SELECT maintenance FROM public.cb_site_settings WHERE id=1"),
            getSiteControls(database()),
          ]);
          return json({ maintenance: r.rows[0]?.maintenance === true, ...controls });
        }
        if (request.method === "PATCH") {
          const input = z.object({
            maintenance: z.boolean().optional(),
            maintenanceAllowPro: z.boolean().optional(),
            maintenanceMessage: z.string().trim().min(5).max(280).optional(),
            subscriptionsPaused: z.boolean().optional(),
            freeTrialEnabled: z.boolean().optional(),
            freeTrialMinutes: z.number().int().min(5).max(600).optional(),
            freeTrialCooldownHours: z.number().int().min(1).max(48).optional(),
          }).strict().safeParse(await request.json().catch(() => null));
          if (!input.success) return json({ error: "Invalid site control setting." }, 400);
          if (typeof input.data.maintenance === "boolean") {
            await database().query("UPDATE public.cb_site_settings SET maintenance=$1 WHERE id=1", [input.data.maintenance]);
          }
          const controls = await updateSiteControls(database(), input.data);
          const r = await database().query("SELECT maintenance FROM public.cb_site_settings WHERE id=1");
          return json({ maintenance: r.rows[0]?.maintenance === true, ...controls });
        }
      }
      if (path === "/api/cb/owner/execution-mode") {
        if (request.method === "GET") {
          const current = await getOwnerExecutionMode(database(), await resolveOwnerWorkerUserId(database(), owner, permanentOwner));
          return json({ ...current, profiles: EXECUTION_MODE_PROFILES, adminOnly: true });
        }
        if (request.method === "PATCH") {
          const input = executionModeSchema.safeParse(await request.json().catch(() => null));
          if (!input.success) return json({ error: "Select either Standard Scalping or HFT Tick Mode." }, 400);
          const saved = await setOwnerExecutionMode(database(), await resolveOwnerWorkerUserId(database(), owner, permanentOwner), input.data.mode);
          return json({ ...saved, profiles: EXECUTION_MODE_PROFILES, adminOnly: true });
        }
      }
      if (path === "/api/cb/owner/trade-policy") {
        if (!permanentOwner) return json({ error: "Only the verified owner can manage global demo trading policy." }, 403);
        if (request.method === "GET") {
          return json(await getTradePolicy(database()));
        }
        if (request.method === "PATCH") {
          const input = tradePolicyPatchSchema.safeParse(await request.json().catch(() => null));
          if (!input.success) return json({ error: "Invalid trade policy values." }, 400);
          return json(await updateTradePolicy(database(), input.data));
        }
      }
      if (path === "/api/cb/owner/overview" && request.method === "GET" && admin) {
        const users = await admin.auth.admin.listUsers({ page: 1, perPage: 1 });
        if (users.error) throw users.error;
        const tickets = await database().query("SELECT count(*)::int AS total, count(*) FILTER(WHERE status<>'resolved')::int AS open FROM public.cb_site_support");
        const setting = await database().query("SELECT maintenance FROM public.cb_site_settings WHERE id=1");
        return json({ members: users.data.total, supportTickets: tickets.rows[0].total, openTickets: tickets.rows[0].open,
          maintenance: setting.rows[0]?.maintenance === true, tradingEnabled: false, aiRequests: null, aiTokens: null, aiCost: null,
          billing: "coming_soon", adminPlan: "unlimited_website_access" });
      }
      if (path === "/api/cb/owner/members" && request.method === "GET" && admin) {
        const page = Math.max(1, Math.min(1000, Number(new URL(request.url).searchParams.get("page")) || 1));
        const result = await admin.auth.admin.listUsers({ page, perPage: 50 });
        if (result.error) throw result.error;
        const [adminsRes, plansRes] = await Promise.all([
          database().query("SELECT user_id FROM public.cb_site_admins"),
          database().query("SELECT user_id, tier FROM public.cb_site_member_plans"),
        ]);
        const admins = new Set(adminsRes.rows.map((r) => r.user_id));
        const tiers = new Map(plansRes.rows.map((r) => [r.user_id, r.tier === "pro" ? "pro" : "free"]));
        return json({ members: result.data.users.map((u) => ({ id: u.id, email: u.email, createdAt: u.created_at, bannedUntil: u.banned_until, owner: isVerifiedSiteOwner(u), admin: admins.has(u.id), tier: isVerifiedSiteOwner(u) || admins.has(u.id) ? "pro" : (tiers.get(u.id) ?? "free") })), page, total: result.data.total, canDelegate: permanentOwner });
      }
      const memberPlanMatch = path.match(/^\/api\/cb\/owner\/members\/([0-9a-f-]{36})\/plan$/i);
      if (memberPlanMatch && request.method === "PATCH" && admin) {
        const input = z.object({ tier: z.enum(["free", "pro"]) }).strict().safeParse(await request.json().catch(() => null));
        if (!input.success || !z.string().uuid().safeParse(memberPlanMatch[1]).success) return json({ error: "Invalid plan update." }, 400);
        const target = await admin.auth.admin.getUserById(memberPlanMatch[1]);
        if (target.error || !target.data.user) return json({ error: "Member not found." }, 404);
        await setMemberTier(database(), memberPlanMatch[1], input.data.tier);
        return json({ updated: true, tier: input.data.tier });
      }
      if (path === "/api/cb/owner/invite" && request.method === "POST" && admin) {
        const input = z.object({ email: z.string().email().max(254) }).strict().safeParse(await request.json().catch(() => null));
        if (!input.success) return json({ error: "Enter a valid email." }, 400);
        const result = await admin.auth.admin.inviteUserByEmail(input.data.email, { redirectTo: "https://www.coynbooster.site/home" });
        if (result.error) return json({ error: "Invitation could not be sent. Check email delivery/provider limits." }, 422);
        return json({ invited: true });
      }
      const roleMatch = path.match(/^\/api\/cb\/owner\/roles\/([0-9a-f-]{36})$/i);
      if (roleMatch && request.method === "PATCH" && admin) {
        if (!permanentOwner) return json({ error: "Only a verified top owner can change administrator roles." }, 403);
        const input = z.object({ admin: z.boolean() }).strict().safeParse(await request.json().catch(() => null));
        if (!input.success || !z.string().uuid().safeParse(roleMatch[1]).success) return json({ error: "Invalid role update." }, 400);
        const target = await admin.auth.admin.getUserById(roleMatch[1]);
        if (target.error || !target.data.user) return json({ error: "Member not found." }, 404);
        if (target.data.user.id === owner || isVerifiedSiteOwner(target.data.user)) return json({ error: "Top owner access cannot be modified here." }, 403);
        if (input.data.admin) await database().query("INSERT INTO public.cb_site_admins(user_id) VALUES($1) ON CONFLICT DO NOTHING", [roleMatch[1]]);
        else await database().query("DELETE FROM public.cb_site_admins WHERE user_id=$1", [roleMatch[1]]);
        return json({ updated: true });
      }
      const memberMatch = path.match(/^\/api\/cb\/owner\/members\/([0-9a-f-]{36})$/i);
      if (memberMatch && request.method === "PATCH" && admin) {
        const input = z.object({ suspended: z.boolean() }).strict().safeParse(await request.json().catch(() => null));
        if (!input.success || !z.string().uuid().safeParse(memberMatch[1]).success) return json({ error: "Invalid member update." }, 400);
        const target = await admin.auth.admin.getUserById(memberMatch[1]);
        if (target.error || !target.data.user) return json({ error: "Member not found." }, 404);
        const email = target.data.user.email?.toLowerCase();
        if (target.data.user.id === owner || email === "coynbooster@gmail.com" || email === "karabojosephmaledu@gmail.com") return json({ error: "Owner accounts cannot be suspended here." }, 403);
        const result = await admin.auth.admin.updateUserById(memberMatch[1], { ban_duration: input.data.suspended ? "876000h" : "none" });
        if (result.error) return json({ error: "Member suspension update failed." }, 422);
        return json({ updated: true });
      }
      if (path === "/api/cb/owner/tickets" && request.method === "GET") {
        const result = await database().query('SELECT id,subject,message,status,created_at AS "createdAt" FROM public.cb_site_support ORDER BY created_at DESC LIMIT 100');
        return json({ tickets: result.rows });
      }
      const match = path.match(/^\/api\/cb\/owner\/tickets\/([0-9a-f-]{36})$/i);
      if (match && request.method === "PATCH") {
        const parsed = z.object({ status: z.enum(["open", "in_progress", "resolved"]) }).strict().safeParse(await request.json().catch(() => null));
        if (!parsed.success || !z.string().uuid().safeParse(match[1]).success) return json({ error: "Invalid ticket update." }, 400);
        const result = await database().query('UPDATE public.cb_site_support SET status=$1 WHERE id=$2 RETURNING id,status', [parsed.data.status, match[1]]);
        return result.rows.length ? json({ ticket: result.rows[0] }) : json({ error: "Ticket not found." }, 404);
      }
      return json({ error: "Owner operation not implemented." }, 404);
    } catch { return json({ error: "Owner support storage is unavailable." }, 503); }
  }

  try {
    await ensureWebsiteSchema();
    const [result, controls] = await Promise.all([
      database().query("SELECT maintenance FROM public.cb_site_settings WHERE id=1"),
      getSiteControls(database()),
    ]);
    if (result.rows[0]?.maintenance && !siteOwner) {
      const plan = await getMemberPlanStatus(database(), owner, false, controls);
      if (!(controls.maintenanceAllowPro && plan.tier === "pro")) {
        return json({ error: controls.maintenanceMessage, maintenance: true }, 503);
      }
    }
  } catch { return json({ error: "Workspace availability could not be verified." }, 503); }
  if (path === "/api/cb/billing/status" && request.method === "GET") {
    try {
      const controls = await getSiteControls(database());
      const plan = await getMemberPlanStatus(database(), owner, siteOwner, controls);
      return json({ plan, controls, plans: getDisplayPlans() });
    } catch { return json({ error: "Billing status is temporarily unavailable." }, 503); }
  }
  if (path === "/api/cb/client/trade-policy" && request.method === "GET") {
    try {
      const policy = await getTradePolicy(database());
      return json({
        defaultLotSize: policy.defaultLotSize,
        highLotWarningThreshold: policy.highLotWarningThreshold,
        currencyTargets: policy.currencyTargets,
      });
    } catch { return json({ error: "Trade policy is temporarily unavailable." }, 503); }
  }
  if (path === "/api/cb/billing/checkout" && request.method === "POST") {
    try {
      if (!data.user.email) return json({ error: "Account email is required for Paystack checkout." }, 400);
      const body = await request.json().catch(() => ({}));
      const planParse = z.object({ planId: z.enum(["lite", "pro", "unlimited"]).optional() }).safeParse(body ?? {});
      const planId = planParse.success ? planParse.data.planId : "pro";
      const origin = new URL(request.url).origin;
      const checkout = await startPaystackProCheckout({ db: database(), userId: owner, email: data.user.email, origin, planId });
      return json(checkout);
    } catch (err) {
      return json({ error: err instanceof Error ? err.message : "Could not start Paystack ZAR checkout." }, 400);
    }
  }
  if (path === "/api/cb/billing/verify" && request.method === "POST") {
    try {
      const parsed = z.object({ reference: z.string().trim().min(4).max(160) }).strict().safeParse(await request.json().catch(() => null));
      if (!parsed.success) return json({ error: "Invalid Paystack reference." }, 400);
      const confirmed = await confirmPaystackCallback(database(), owner, parsed.data.reference);
      return json(confirmed);
    } catch (err) {
      return json({ error: err instanceof Error ? err.message : "Payment verification failed." }, 400);
    }
  }
  if (path === "/api/cb/billing/trial/tick" && request.method === "POST") {
    try {
      const parsed = z.object({ seconds: z.number().int().min(1).max(300) }).strict().safeParse(await request.json().catch(() => null));
      if (!parsed.success) return json({ error: "Invalid trial usage tick." }, 400);
      const plan = await consumeTrialSeconds(database(), owner, parsed.data.seconds, siteOwner);
      return json({ plan });
    } catch { return json({ error: "Could not record free trial usage." }, 503); }
  }
  if (path.startsWith("/api/cb/workspace/")) return handleWorkspaceRoutes(request, path, owner, siteOwner, permanentOwner);
  if (path === "/api/cb/client/connection-options" && request.method === "GET") {
    const configuration = siteOwner ? brokerWorkerConfiguration(process.env) : null;
    const assigned = configuration
      ? await database().query("SELECT account_number,server,symbol FROM public.cb_site_chart_monitors WHERE user_id=$1", [owner])
      : { rows: [] };
    const binding = assigned.rows[0] ?? null;
    return json({ passwordVerificationConfigured: Boolean(configuration && binding),
      verificationBinding: binding, passwordPersisted: false,
      personalDemoOnly: true, monitoringTokenPreserved: true, executionEnabled: false });
  }
  if (path === "/api/cb/client/connect" && request.method === "POST") {
    if (!siteOwner) return json({ error: "Personal demo rollout requires verified administrator access." }, 403);
    const configuration = brokerWorkerConfiguration(process.env);
    if (!configuration) return json({ error: "The Windows password-verification service is not configured. The existing chart token still works." }, 503);
    const declared = Number(request.headers.get("content-length") || 0);
    if (declared > 8192) return json({ error: "Request too large." }, 413);
    const raw = await request.text();
    if (new TextEncoder().encode(raw).length > 8192) return json({ error: "Request too large." }, 413);
    let value: unknown; try { value = JSON.parse(raw); } catch { return json({ error: "Invalid connection request." }, 400); }
    const input = brokerLoginSchema.safeParse(value);
    if (!input.success) return json({ error: "Enter the bound demo login, password, exact server and symbol. Real trading is disabled." }, 400);
    const db = await database().connect();
    try {
      // NOWAIT avoids concurrent password attempts or queuing secrets behind another verification.
      await db.query("BEGIN");
      const binding = await db.query("SELECT account_number,server,symbol FROM public.cb_site_chart_monitors WHERE user_id=$1 FOR UPDATE NOWAIT", [owner]);
      if (!binding.rows[0]) { await db.query("ROLLBACK"); return json({ error: "Complete private account binding first. No token has been changed." }, 409); }
      const verified = await verifyBoundBrokerAccount(input.data, owner, binding.rows[0], configuration);
      await db.query("COMMIT"); return json(verified);
    } catch {
      await db.query("ROLLBACK");
      return json({ error: "Verification was not confirmed. Check worker installation, exact bound demo account/server/symbol and password privately. Your token is unchanged." }, 422);
    } finally { db.release(); }
  }
  if (path === "/api/cb/brokers" && request.method === "GET") return json({ servers: [] });
  if (path === "/api/cb/client/state" && request.method === "GET") {
    const workerOwner = await resolveOwnerWorkerUserId(database(), owner, permanentOwner);
    const monitor = await database().query("SELECT account_number,server,symbol,snapshot,received_at FROM public.cb_site_chart_monitors WHERE user_id=$1", [workerOwner]);
    const worker = await database().query("SELECT account_number,server,symbol,report,received_at FROM public.cb_vps_workers WHERE user_id=$1", [workerOwner]);
    return json(savedAccountState(monitor.rows[0], worker.rows[0]));
  }
  if (path === "/api/cb/scanner/live" && request.method === "GET") {
    const workerOwner = await resolveOwnerWorkerUserId(database(), owner, permanentOwner);
    const worker = await database().query("SELECT account_number,server,symbol,report,received_at FROM public.cb_vps_workers WHERE user_id=$1", [workerOwner]);
    return json(buildLiveScannerPayload(worker.rows[0]));
  }

  if (path === "/api/cb/support/tickets") {
    try {
      await ensureWebsiteSchema();
      if (request.method === "GET") {
        const result = await database().query("SELECT id,subject,status,created_at AS \"createdAt\" FROM public.cb_site_support WHERE user_id=$1 ORDER BY created_at DESC LIMIT 50", [owner]);
        return json({ tickets: result.rows });
      }
      if (request.method === "POST") {
        const parsed = ticketSchema.safeParse(await request.json().catch(() => null));
        if (!parsed.success) return json({ error: "Enter a subject of 5–120 characters and a description of 15–4,000 characters. Do not include secrets." }, 400);
        const db = await database().connect();
        try {
          await db.query("BEGIN");
          await db.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [`support:${owner}`]);
          const count = await db.query("SELECT count(*)::int AS n FROM public.cb_site_support WHERE user_id=$1 AND created_at>now()-interval '1 hour'", [owner]);
          if (count.rows[0].n >= 5) { await db.query("ROLLBACK"); return json({ error: "Limit reached: five support tickets per hour." }, 429); }
          const result = await db.query("INSERT INTO public.cb_site_support(user_id,subject,message) VALUES($1,$2,$3) RETURNING id,subject,status,created_at AS \"createdAt\"", [owner, parsed.data.subject, parsed.data.message]);
          await db.query("COMMIT"); return json({ ticket: result.rows[0] }, 201);
        } catch (error) { await db.query("ROLLBACK"); throw error; }
        finally { db.release(); }
      }
      return json({ error: "Method not allowed." }, 405);
    } catch { return json({ error: "Support storage is unavailable. Your request was not confirmed; please retry later." }, 503); }
  }
  if (path.startsWith("/api/cb/certificates")) return json({ error: "Trading-session migration is not complete; no certificate is available from this new account." }, 503);
  return json({ error: "Broker execution is not connected. No account or trade was changed." }, 503);
}

// Disarm the selected persisted Tickwire session on production server boot.
if (
  process.env.NODE_ENV === "production" &&
  (!tickwireSelected(process.env) || (process.env.TICKWIRE_TRADING_API_KEY && process.env.TICKWIRE_ACCOUNT_ID)) &&
  (process.env.POSTGRES_URL || process.env.DATABASE_URL)
) {
  const bootTimer = setTimeout(() => {
    void (async () => {
      try {
        // Admin switches must exist before a resumed worker reads them.
        await ensureWebsiteSchema();
        await database().query(TICKWIRE_LEDGER_DDL);
        startTickwireStreamSupervisor();
        const env = await selectedTickwireEnv();
        if (!env.TICKWIRE_ACCOUNT_ID || !env.CB_TICKWIRE_EXPECTED_LOGIN || !env.CB_TICKWIRE_EXPECTED_SERVER) return;
        const session = await getTickwireSession(database(), "boot", env);
        if (session.running) {
          const reason = tickwireSelected(env)
            ? "Bot disarmed automatically after server restart. Tap Start Bot when ready."
            : "Tickwire session disarmed after restart; the selected provider does not support execution. Check open positions in MT5.";
          await updateTickwireSession(
            database(),
            "boot",
            () => ({
              running: false,
              lastReason: reason,
            }),
            env,
          );
          await recordTickwireEvent(
            database(),
            null,
            "boot",
            "WORKER_STOPPED",
            reason,
            undefined,
            env,
          ).catch(() => {});
        }
      } catch {
        // Non-fatal: owner can still start manually when ready
      }
    })();
  }, 4_000);
  if (typeof bootTimer.unref === "function") bootTimer.unref();
}

// ---------------------------------------------------------------------------
// Guided reference-style demo bot workspace endpoints (/api/cb/workspace/*)
// ---------------------------------------------------------------------------

const accountSummaryCache = new Map<string, { atMs: number; list: Awaited<ReturnType<typeof listAccounts>> }>();

async function getCachedTickwireAccounts(pool: pg.Pool, env: Record<string, string | undefined>) {
  const key = `${env.TICKWIRE_ACCOUNT_ID ?? "default"}:${env.TICKWIRE_API_KEY ? "key" : "nokey"}`;
  const hit = accountSummaryCache.get(key);
  if (hit && Date.now() - hit.atMs < 8_000) return hit.list;
  const list = await listAccounts(pool, process.env).catch(() => []);
  accountSummaryCache.set(key, { atMs: Date.now(), list });
  return list;
}

function toAccountDto(a: Awaited<ReturnType<typeof listAccounts>>[number]): WorkspaceAccountDto {
  return {
    accountId: a.id,
    name: a.name,
    holderName: a.holderName,
    login: a.login,
    server: a.server,
    broker: null,
    currency: a.currency,
    balance: a.balance,
    equity: a.equity,
    freeMargin: a.freeMargin,
    margin: null,
    connectionStatus: a.connectionStatus,
    kind: a.kind,
    selected: a.selected,
  };
}

async function buildWorkspaceState(owner: string, siteOwner: boolean, permanentOwner: boolean): Promise<WorkspaceStateDto> {
  const pool = database();
  const [wf, plan, aiState] = await Promise.all([
    loadMemberWorkflow(pool, owner),
    getMemberPlanStatus(pool, owner, siteOwner),
    loadAiBrainState(pool),
  ]);
  const brainPublic = buildAiBrainPublicStatus({
    selection: aiState.selection,
    usage: aiState.usage,
    modelChecks: aiState.modelChecks,
    env: process.env,
  });
  const pricing = readCachedOpenRouterPricingMap(OPENROUTER_ALLOWLISTED_MODELS.map((m) => m.id));

  const modelStates: WorkspaceStateDto["models"]["modelStates"] = {};
  const memberSelected = new Set([wf.primaryModelId, ...wf.reviewerModelIds].filter(Boolean));
  for (const m of AI_BRAIN_MODELS) {
    const check = aiState.modelChecks[m.id];
    const isSelected = memberSelected.has(m.id);
    let state: string = "not_selected";
    if (check?.lastTestPassedAt) state = "test_passed";
    else if (check?.lastErrorCode === "rate_limited") state = "rate_limited";
    else if (check?.available === false && check?.lastCheckedAt) state = "unavailable";
    else if (check?.available === true) state = "available";
    else if (isSelected && aiBrainGateway(m.id, process.env).apiKey) state = "key_configured";
    else if (isSelected) state = "selected";
    modelStates[m.id] = {
      state,
      lastCheckedAt: check?.lastCheckedAt ?? null,
      lastTestPassedAt: check?.lastTestPassedAt ?? null,
      lastErrorCode: check?.lastErrorCode ?? null,
    };
  }
  const modelsDto: WorkspaceStateDto["models"] = {
    primaryModelId: wf.primaryModelId,
    reviewerModelIds: wf.reviewerModelIds,
    allowlist: AI_BRAIN_MODELS.map((m) => ({
      id: m.id,
      displayName: m.displayName,
      providerName: m.providerName,
      suggestedRole: m.suggestedRole,
      roleGuidance: m.roleGuidance,
      pricingUrl: m.pricingUrl,
    })),
    pricing,
    keyConfigured: brainPublic.keyConfigured,
    modelStates,
    billingNotice: brainPublic.billingNotice,
  };

  const emptyBot: WorkspaceStateDto["bot"] = {
    running: false,
    lastSignalSummary: null,
    lastCycleAt: null,
    lastReason: null,
    symbol: null,
    openPositions: [],
    positionsReported: false,
    floatingProfit: null,
    balance: null,
    equity: null,
    freeMargin: null,
    currency: "USD",
    server: null,
    login: null,
    wins: null,
    losses: null,
    netClosedProfit: null,
    closedTrades: [],
    closedHistoryAvailable: false,
    brokerDemoAccepted: false,
    tradingKeyConfigured: false,
    readinessBlockers: [],
    safetyReviewCount: 0,
  };

  if (!siteOwner) {
    return {
      canControlBroker: false,
      canManageAccounts: false,
      notice: "Demo broker execution on this server is managed by the verified owner. Your AI model choices are saved to your account.",
      accountBindingConflict: null,
      models: modelsDto,
      account: null,
      accounts: [],
      brokerConnected: false,
      accountError: null,
      verifiedSymbol: wf.verifiedSymbol,
      step: wf.primaryModelId ? "connect" : "models",
      bot: emptyBot,
      access: { tier: plan.tier, role: siteOwner ? "owner" : "member" },
    };
  }

  if (!tickwireSelected(process.env)) {
    const fxapis = process.env.CB_TRADING_PROVIDER === "fxapis";
    return {
      providerMode: fxapis ? "fxapis_readonly" : "unavailable",
      canControlBroker: false,
      canManageAccounts: permanentOwner,
      notice: fxapis
        ? "FXAPIS is selected for read-only checks only. Trading is not switched over. Tickwire execution is disabled in this deployment; earlier sessions and positions are not confirmed stopped or closed."
        : "The configured provider is unsupported. Trading is disabled in this deployment; earlier sessions and positions are not confirmed stopped or closed.",
      accountBindingConflict: null,
      models: modelsDto,
      account: null,
      accounts: [],
      brokerConnected: false,
      accountError: null,
      verifiedSymbol: null,
      step: "connect",
      bot: { ...emptyBot, currency: "", readinessBlockers: ["Execution is disabled; no provider switch to trading has been completed."] },
      access: { tier: plan.tier, role: "owner" },
    };
  }

  const twEnv = await selectedTickwireEnv();
  const accountBindingConflict = tickwireAccountBindingConflict(process.env, twEnv);
  const [accountsRaw, session, execReview] = await Promise.all([
    getCachedTickwireAccounts(pool, twEnv),
    getTickwireSession(pool, owner, twEnv),
    listUnresolvedTickwireIntents(pool, twEnv).catch(() => ({ count: 0, items: [] })),
  ]);
  const cfg = getTickwireExecutionConfigStatus(twEnv, session, { verifiedSymbol: wf.verifiedSymbol });
  const selectedRaw = accountsRaw.find((a) => a.selected) ?? null;
  const accountDto = selectedRaw ? toAccountDto(selectedRaw) : null;

  const brokerConnected = Boolean(selectedRaw && selectedRaw.connectionStatus === "CONNECTED");
  const [rec, closedFetch, closedSummary] = await Promise.all([
    brokerConnected ? reconcileDemoAccount(twEnv).catch(() => null) : null,
    brokerConnected && wf.verifiedSymbol ? fetchRecentClosedTrades(twEnv).catch(() => null) : null,
    brokerConnected
      ? fetchClosedSessionResultCached(twEnv, session.sessionStartedAt ?? new Date(Date.now() - 7 * 86_400_000).toISOString()).catch(() => null)
      : null,
  ]);

  let wins: number | null = null;
  let losses: number | null = null;
  if (closedSummary) {
    wins = closedSummary.wins;
    losses = closedSummary.losses;
  }

  const positions = rec?.ok ? rec.positions.map((p) => ({
    id: p.id,
    symbol: p.symbol,
    side: positionSideLabel(p.type),
    volume: p.volume,
    openPrice: p.openPrice,
    currentPrice: p.currentPrice,
    profit: p.profit,
    stopLoss: p.stopLoss,
    takeProfit: p.takeProfit,
    ownedByBot: isRobotPositionComment(p.comment),
  })) : [];

  const positionsReported = Boolean(rec?.ok);
  const floatingProfit = positionsReported
    ? Math.round(positions.reduce((sum, p) => sum + p.profit, 0) * 100) / 100
    : rec?.account
      ? Math.round((rec.account.equity - rec.account.balance) * 100) / 100
      : null;

  // Use the persisted broker connection status (not a single transient quote/reconcile timeout)
  // so the user's step does not bounce back to Broker/Symbol on a slow MT5 response.
  const accountConnected = Boolean(accountDto && accountDto.connectionStatus === "CONNECTED");
  const step: WorkspaceStateDto["step"] = session.running
    ? "ready"
    : !wf.primaryModelId
      ? "models"
      : !accountConnected
        ? "connect"
        : wf.verifiedSymbol
          ? "ready"
          : "symbol";

  return {
    providerMode: "tickwire",
    canControlBroker: true,
    canManageAccounts: permanentOwner,
    notice: null,
    accountBindingConflict,
    models: modelsDto,
    account: accountDto ? { ...accountDto, broker: rec?.ok ? rec.account?.broker ?? null : accountDto.broker, margin: rec?.ok && rec.account ? rec.account.margin : null } : null,
    accounts: accountsRaw.map(toAccountDto),
    brokerConnected: accountConnected,
    accountError: brokerConnected && rec && !rec.ok ? rec.message : null,
    verifiedSymbol: wf.verifiedSymbol,
    step,
    bot: {
      running: session.running === true,
      lastSignalSummary: session.lastSignalSummary ?? null,
      lastCycleAt: session.lastCycleAt ?? null,
      lastReason: session.lastReason ?? null,
      symbol: session.symbol ?? wf.verifiedSymbol ?? null,
      openPositions: positions,
      positionsReported,
      floatingProfit,
      balance: rec?.ok && rec.account ? rec.account.balance : accountDto?.balance ?? null,
      equity: rec?.ok && rec.account ? rec.account.equity : accountDto?.equity ?? null,
      freeMargin: rec?.ok && rec.account ? rec.account.freeMargin : accountDto?.freeMargin ?? null,
      currency: rec?.ok && rec.account ? rec.account.currency : accountDto?.currency ?? "USD",
      server: rec?.ok && rec.account ? rec.account.server : accountDto?.server ?? null,
      login: rec?.ok && rec.account ? String(rec.account.login) : accountDto?.login ?? null,
      wins,
      losses,
      netClosedProfit: closedSummary ? closedSummary.netProfit : null,
      closedTrades: closedFetch?.ok ? closedFetch.rows : [],
      closedHistoryAvailable: Boolean(closedFetch?.ok),
      brokerDemoAccepted: cfg.autonomousExecutionReady,
      tradingKeyConfigured: cfg.tradingKeyConfigured,
      readinessBlockers: cfg.blockers,
      safetyReviewCount: Number(execReview?.count ?? 0),
    },
    access: { tier: plan.tier, role: siteOwner ? "owner" : "member" },
  };
}


const closedSummaryCache = new Map<string, { atMs: number; value: Awaited<ReturnType<typeof fetchClosedSessionResult>> }>();
async function fetchClosedSessionResultCached(twEnv: Record<string, string | undefined>, sinceIso: string) {
  const key = `${tickwireAccountRef(twEnv)}:${sinceIso}`;
  const hit = closedSummaryCache.get(key);
  if (hit && Date.now() - hit.atMs < 20_000) return hit.value;
  const value = await fetchClosedSessionResult(twEnv, sinceIso, Date.now()).catch(() => null);
  closedSummaryCache.set(key, { atMs: Date.now(), value });
  return value;
}

const workspaceModelBodySchema = z
  .object({
    primaryModelId: z.string().min(3).max(120),
    reviewerModelIds: z.array(z.string().min(3).max(120)).max(4),
  })
  .strict();

async function handleWorkspaceRoutes(
  request: Request,
  path: string,
  owner: string,
  siteOwner: boolean,
  permanentOwner: boolean,
): Promise<Response> {
  const pool = database();
  try {
    if (path === "/api/cb/workspace/state" && request.method === "GET") {
      return json(await buildWorkspaceState(owner, siteOwner, permanentOwner));
    }

    if (path === "/api/cb/workspace/models" && request.method === "PUT") {
      const parsed = workspaceModelBodySchema.safeParse(await request.json().catch(() => null));
      if (!parsed.success) return json({ error: "Choose a primary model and up to 4 optional reviewer models." }, 400);
      const { primaryModelId, reviewerModelIds } = parsed.data;
      if (!ALLOWLISTED_MODEL_IDS.has(primaryModelId) || reviewerModelIds.some((id) => !ALLOWLISTED_MODEL_IDS.has(id))) {
        return json({ error: "Model ID is not on the server allowlist." }, 400);
      }
      if (reviewerModelIds.includes(primaryModelId) || new Set(reviewerModelIds).size !== reviewerModelIds.length) {
        return json({ error: "Reviewer models must be distinct and different from the primary model." }, 400);
      }
      if (siteOwner && [primaryModelId, ...reviewerModelIds].includes(ROUTERLAB_GPT_MODEL.id)) {
        const accountEnv = await selectedTickwireEnv();
        const session = await getTickwireSession(pool, owner, accountEnv);
        if (session.running) return json({ error: "Stop the demo bot before selecting RouterLab. Start it again when you are ready." }, 409);
      }
      await saveMemberModelSelection(pool, owner, primaryModelId, reviewerModelIds);
      if (siteOwner) {
        const current = (await loadAiBrainState(pool)).selection;
        const modelRoles = { ...current.modelRoles, [primaryModelId]: "primary_analyst" as const };
        for (const rid of reviewerModelIds) {
          const meta = AI_BRAIN_MODELS.find((m) => m.id === rid);
          modelRoles[rid] = meta && meta.suggestedRole !== "primary_analyst" ? meta.suggestedRole : "independent_reviewer";
        }
        await saveAiBrainSelection(pool, {
          ...current,
          enabled: true,
          primaryModelId,
          reviewerModelIds,
          modelRoles,
        });
      }
      return json(await buildWorkspaceState(owner, siteOwner, permanentOwner));
    }

    // Remaining workspace endpoints control the pinned demo broker/execution and are owner-scoped.
    if (!siteOwner) return json({ error: "Broker connection is limited to the verified workspace owner." }, 403);
    if (path === "/api/cb/workspace/broker" && request.method === "POST" && !tickwireSelected(process.env)) {
      return json({ error: "Tickwire account management is disabled by the selected provider." }, 409);
    }
    const twEnv = await selectedTickwireEnv();

    if (path === "/api/cb/workspace/broker" && request.method === "POST") {
      if (!permanentOwner) return json({ error: "Only the verified top owner can connect or disconnect trading accounts." }, 403);
      const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
      const action = String(body.action ?? "");
      try {
        if (action === "syncEnvironmentAccount") {
          const confirmationSchema = z.object({
            previousAccountRef: z.string().regex(/^[a-f0-9]{64}$/),
            configuredAccountId: accountIdSchema,
          });
          const confirmation = body.confirmOpenPositions === true ? confirmationSchema.safeParse(body) : null;
          if (confirmation && !confirmation.success) return json({ error: "Account confirmation is invalid. Review the accounts and try again." }, 400);
          const nextEnv = await synchronizeConfiguredAccount(pool, process.env, confirmation?.data ?? null);
          await clearMemberVerifiedSymbol(pool, owner, "symbol");
          accountSummaryCache.clear();
          return json({ ok: true, accountId: nextEnv.TICKWIRE_ACCOUNT_ID, message: "The workspace binding now matches the new server-configured Tickwire account." });
        }
        if (action === "addAndConnect" || action === "add") {
          const parsed = newAccountSchema.safeParse({
            ...(typeof body.name === "string" && body.name.trim() ? { name: body.name.trim() } : {}),
            login: String(body.login ?? "").trim(),
            password: String(body.password ?? ""),
            server: String(body.server ?? "").trim(),
          });
          if (!parsed.success) return json({ error: "Enter a valid MT5 login number, password, and exact server name." }, 400);
          const existingList = await listAccounts(pool, process.env);
          const already = existingList.find((a) => a.login === parsed.data.login && a.server === parsed.data.server);
          let accountId = already?.id ?? "";
          if (!accountId) {
            const added = await addAccount(process.env, parsed.data);
            accountId = added.id || "";
          }
          if (!accountId) return json({ error: "Tickwire did not return an account ID after adding the login." }, 502);
          const configuredAccountId = process.env.TICKWIRE_ACCOUNT_ID?.trim() || "";
          if (configuredAccountId && accountId !== configuredAccountId) {
            return json({
              error: "The Tickwire account ID returned by Tickwire does not match the server-configured replacement account.",
              errorCode: "ACCOUNT_BINDING_CONFLICT",
            }, 409);
          }
          // selectAccount enforces MT5 DEMO identity before any deployment or bot session switch.
          const nextEnv = await selectAccount(pool, process.env, accountId, Boolean(body.confirmOpenPositions));
          await saveMemberWorkflowStep(pool, owner, "symbol");
          if (action === "add") return json({ ok: true, accountId, message: "Demo account added and selected." });
          await setAccountDeployment(pool, nextEnv, accountId, "deploy", Boolean(body.confirmOpenPositions));
          accountSummaryCache.clear();
          return json({ ok: true, accountId, message: "Connecting to MT5 demo terminal…" });
        }
        if (action === "connect") {
          const accountId = accountIdSchema.safeParse(String(body.accountId ?? ""));
          if (!accountId.success) return json({ error: "Choose a valid account." }, 400);
          const configuredAccountId = process.env.TICKWIRE_ACCOUNT_ID?.trim() || "";
          if (configuredAccountId && accountId.data !== configuredAccountId) {
            return json({ error: "Synchronize the workspace to the server-configured Tickwire account before connecting.", errorCode: "ACCOUNT_BINDING_CONFLICT" }, 409);
          }
          // Re-verify MT5 DEMO identity + update binding; never deploy a real account.
          const nextEnv = await selectAccount(pool, process.env, accountId.data, Boolean(body.confirmOpenPositions));
          await setAccountDeployment(pool, nextEnv, accountId.data, "deploy", Boolean(body.confirmOpenPositions));
          await saveMemberWorkflowStep(pool, owner, "symbol");
          accountSummaryCache.clear();
          return json({ ok: true, message: "Connecting to MT5 demo terminal…" });
        }
        if (action === "select") {
          const accountId = accountIdSchema.safeParse(String(body.accountId ?? ""));
          if (!accountId.success) return json({ error: "Choose a valid account." }, 400);
          const configuredAccountId = process.env.TICKWIRE_ACCOUNT_ID?.trim() || "";
          if (configuredAccountId && accountId.data !== configuredAccountId) {
            return json({ error: "Synchronize the workspace to the server-configured Tickwire account before selecting.", errorCode: "ACCOUNT_BINDING_CONFLICT" }, 409);
          }
          await selectAccount(pool, process.env, accountId.data, Boolean(body.confirmOpenPositions));
          await clearMemberVerifiedSymbol(pool, owner, "symbol");
          accountSummaryCache.clear();
          return json({ ok: true });
        }
        if (action === "disconnect") {
          const accounts = await getCachedTickwireAccounts(pool, twEnv);
          const target = String(body.accountId ?? "") || accounts.find((a) => a.selected)?.id || "";
          if (!accountIdSchema.safeParse(target).success) return json({ error: "No connected account to disconnect." }, 400);
          const latestEnv = await resolveTickwireEnv(pool, process.env);
          const conflict = tickwireAccountBindingConflict(process.env, latestEnv);
          if (conflict) return json({
            error: "The server-configured and selected Tickwire accounts do not match. Synchronize the account binding before disconnecting.",
            errorCode: "ACCOUNT_BINDING_CONFLICT",
          }, 409);
          if (target !== latestEnv.TICKWIRE_ACCOUNT_ID) return json({
            error: "The requested account changed before disconnect. Recheck the selected account and retry.",
            errorCode: "ACCOUNT_BINDING_CONFLICT",
          }, 409);
          const targetSummary = accounts.find((a) => a.id === target);
          if (!targetSummary || targetSummary.kind !== "demo") return json({
            error: "Only a verified MT5 demo account can be disconnected through this workspace.",
            errorCode: "DEMO_ACCOUNT_REQUIRED",
          }, 409);
          await stopTickwireDemoEngine(owner, latestEnv);
          await setAccountDeployment(pool, latestEnv, target, "undeploy", Boolean(body.confirmOpenPositions));
          await clearMemberVerifiedSymbol(pool, owner, "connect");
          accountSummaryCache.clear();
          return json({ ok: true, message: "Disconnected. Any open broker positions were left open in MT5 — close them in MT5 if you want them closed." });
        }
        return json({ error: "Unsupported broker action." }, 400);
      } catch (err) {
        if (err instanceof AccountError) return json({ error: err.message, ...err.details }, err.status);
        throw err;
      }
    }

    if (path === "/api/cb/workspace/symbol/verify" && request.method === "POST") {
      const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
      const inputSymbol = typeof body.symbol === "string" ? body.symbol.trim() : "";
      if (!isWellFormedSymbolInput(inputSymbol)) return json({ error: "Enter a symbol name using letters, numbers, spaces, . _ - or # (max 48 characters)." }, 400);
      const candidate = typeof body.candidate === "string" ? body.candidate.trim() : "";
      if (candidate) {
        const list = await fetchBrokerSymbolList(twEnv);
        if (!list.ok) return json({ ok: false, exact: null, candidates: [], verified: null, message: list.message, slippageWarning: SLIPPAGE_WARNING });
        const { exact, candidates } = matchBrokerSymbolCandidates(inputSymbol, list.symbols);
        if (candidate !== exact && !candidates.includes(candidate)) {
          return json({ error: "That candidate is not a safe match for what you typed. Retype the exact broker symbol." }, 400);
        }
        const verified = await verifyExactBrokerSymbol(twEnv, candidate, fetch, list);
        if (!verified.ok) return json({ ok: false, requested: inputSymbol, exact: candidate, candidates: [], verified: null, message: verified.message, slippageWarning: SLIPPAGE_WARNING });
        return json({ ok: true, requested: inputSymbol, exact: candidate, candidates: [], verified: verified.summary, message: `Broker symbol "${candidate}" verified with live specification and fresh quote.`, slippageWarning: SLIPPAGE_WARNING });
      }
      const result = await inspectRequestedSymbol(twEnv, inputSymbol);
      return json({ ...result, requested: inputSymbol, slippageWarning: SLIPPAGE_WARNING });
    }

    if (path === "/api/cb/workspace/symbol/confirm" && request.method === "POST") {
      const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
      const brokerSymbol = typeof body.brokerSymbol === "string" ? body.brokerSymbol.trim() : "";
      if (!isWellFormedSymbolInput(brokerSymbol)) return json({ error: "Confirm a valid broker symbol." }, 400);
      const verified = await verifyExactBrokerSymbol(twEnv, brokerSymbol);
      if (!verified.ok) return json({ error: verified.message }, 409);
      await saveVerifiedBrokerSymbol(pool, owner, brokerSymbol);
      await database().query(TICKWIRE_LEDGER_DDL);
      await updateTickwireSession(pool, owner, () => ({
        symbol: brokerSymbol,
        watchlist: [brokerSymbol],
        pairLots: { [brokerSymbol]: verified.summary.minVolume },
        pairConfig: { [brokerSymbol]: { lot: verified.summary.minVolume, orders: 1, enabled: true, auto: true } },
        lastReason: `Verified broker symbol ${brokerSymbol} confirmed for the next demo session.`,
      }), twEnv);
      return json({ ok: true, verifiedSymbol: brokerSymbol, verified: verified.summary });
    }

    if (path === "/api/cb/workspace/symbol/reset" && request.method === "POST") {
      const session = await getTickwireSession(pool, owner, twEnv);
      if (session.running) return json({ error: "Stop the bot before changing the symbol." }, 409);
      await clearMemberVerifiedSymbol(pool, owner, "symbol");
      return json({ ok: true });
    }

    if (path === "/api/cb/workspace/accept-demo" && request.method === "POST") {
      const latestEnv = await resolveTickwireEnv(pool, process.env);
      const bindingConflict = tickwireAccountBindingConflict(process.env, latestEnv);
      if (bindingConflict) return json({
        error: "The server-configured and selected Tickwire accounts do not match. Synchronize the account binding before running the demo acceptance test.",
        errorCode: "ACCOUNT_BINDING_CONFLICT",
      }, 409);
      if (latestEnv.TICKWIRE_ACCOUNT_ID !== twEnv.TICKWIRE_ACCOUNT_ID) return json({
        error: "The selected Tickwire account changed. Recheck the account binding before running the demo acceptance test.",
        errorCode: "ACCOUNT_BINDING_CONFLICT",
      }, 409);
      const wf = await loadMemberWorkflow(pool, owner);
      const session = await getTickwireSession(pool, owner, latestEnv);
      if (session.running) return json({ error: "Stop the bot before running the 1-trade demo safety check." }, 409);
      if (!wf.verifiedSymbol) return json({ error: "Verify and confirm a symbol first." }, 400);
      const result = await runBrokerDemoAcceptanceTest(latestEnv, pool, owner, wf.verifiedSymbol, fetch, 800, { allowBrokerVerifiedSymbol: true });
      return json({ ok: result.ok, steps: result.steps, message: result.message, errorCode: result.errorCode ?? null, session: await getTickwireSession(pool, owner, latestEnv) }, result.ok ? 200 : 409);
    }

    if (path === "/api/cb/workspace/stop" && request.method === "POST") {
      return stopTickwireDemoEngine(owner, twEnv);
    }

    if (path === "/api/cb/workspace/start" && request.method === "POST") {
      const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
      const bindingConflict = tickwireAccountBindingConflict(process.env, twEnv);
      if (bindingConflict) {
        return json({
          error: "The server-configured Tickwire account and the selected workspace account do not match. Stop the bot and synchronize the account binding before starting.",
          errorCode: "ACCOUNT_BINDING_CONFLICT",
        }, 409);
      }
      const wf = await loadMemberWorkflow(pool, owner);
      const currentSession = await getTickwireSession(pool, owner, twEnv);
      if (currentSession.running) return json({ error: "The bot is already running.", errorCode: "SESSION_RUNNING" }, 409);
      if (!wf.verifiedSymbol) return json({ error: "Verify and confirm a symbol before starting.", errorCode: "NO_VERIFIED_SYMBOL" }, 400);
      const verifiedSymbol = wf.verifiedSymbol;
      const profitTargetUsd = Number.isFinite(Number(body.profitTargetUsd)) && Number(body.profitTargetUsd) >= 0 ? Number(body.profitTargetUsd) : 0;

      const encoder = new TextEncoder();
      const stream = new ReadableStream<Uint8Array>({
        async start(controller) {
          const send = (event: StartupStreamEvent) => controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
          try {
            const latestEnv = await resolveTickwireEnv(pool, process.env);
            const bindingConflict = tickwireAccountBindingConflict(process.env, latestEnv);
            if (bindingConflict || latestEnv.TICKWIRE_ACCOUNT_ID !== twEnv.TICKWIRE_ACCOUNT_ID) {
              send({ type: "done", started: false, message: "The selected Tickwire account changed. Synchronize the account binding before starting.", errorCode: "ACCOUNT_BINDING_CONFLICT" });
              return;
            }
            const [rec, verified, aiState] = await Promise.all([
              reconcileDemoAccount(latestEnv),
              verifyExactBrokerSymbol(latestEnv, verifiedSymbol),
              loadAiBrainState(pool).catch(() => null),
            ]);
            if (!rec.ok || !rec.account) {
              send({ type: "step", step: "broker_connect", label: "Connecting to MT5 server", status: "failed", detail: rec.message } satisfies StartupStepEvent);
              send({ type: "done", started: false, message: rec.message, errorCode: rec.errorCode });
              return;
            }
            send({ type: "step", step: "broker_connect", label: "Connecting to MT5 server", status: "passed", detail: `${rec.account.broker} MT5 demo · #${rec.account.login} · ${rec.account.server}` });

            if (!Number.isFinite(rec.account.balance) || !Number.isFinite(rec.account.equity) || !rec.account.currency) {
              send({ type: "step", step: "account_sync", label: "Syncing account & balance", status: "failed", detail: "Account balance or equity could not be read from the broker." });
              send({ type: "done", started: false, message: "Account sync failed." });
              return;
            }
            send({
              type: "step",
              step: "account_sync",
              label: "Syncing account & balance",
              status: "passed",
              detail: `Balance ${rec.account.balance.toFixed(2)} ${rec.account.currency} · Equity ${rec.account.equity.toFixed(2)} ${rec.account.currency} · Free margin ${rec.account.freeMargin.toFixed(2)}`,
            });

            if (!verified.ok) {
              send({ type: "step", step: "market_data", label: "Loading market data", status: "failed", detail: verified.message });
              send({ type: "done", started: false, message: verified.message });
              return;
            }
            send({
              type: "step",
              step: "market_data",
              label: "Loading market data",
              status: "passed",
              detail: `${verifiedSymbol} · Bid ${verified.summary.bid} / Ask ${verified.summary.ask} · Spread ${verified.summary.spreadPoints} pts · Min lot ${verified.summary.minVolume}`,
            });

            const gateway = aiBrainGateway(aiState?.selection.primaryModelId ?? null, process.env);
            const keyOk = Boolean(gateway.apiKey && gateway.baseUrl);
            const primaryOk = Boolean(aiState?.selection.enabled && aiState.selection.primaryModelId);
            if (keyOk && primaryOk && aiState?.selection.primaryModelId) {
              send({ type: "step", step: "ai_models", label: "Checking AI model readiness", status: "warning", detail: `Primary model ${aiState.selection.primaryModelId} and ${gateway.name} key configured; provider connection is not yet verified. Open positions are managed by non-AI safety rules.` });
            } else {
              const why = !keyOk
                ? `${gateway.name} key or gateway configuration is missing or invalid — bot will monitor and manage open positions only; NO new AI trades will open.`
                : "AI Brain or a primary model is not enabled — bot will monitor only; NO new AI trades will open.";
              send({ type: "step", step: "ai_models", label: "Checking AI model readiness", status: "warning", detail: why });
            }

            const startRes = await startTickwireDemoEngine(owner, latestEnv, { profitTargetUsd }, { verifiedSymbol, workspaceFlow: true });
            const data = (await startRes.json().catch(() => ({}))) as { error?: string; errorCode?: string; session?: { running?: boolean } };
            if (startRes.ok && data.session?.running === true) {
              send({ type: "step", step: "engine_online", label: "Trading engine online", status: "passed", detail: "Demo session confirmed running. Auto lot and risk gates active." });
              send({ type: "done", started: true, message: "Bot started on verified demo account." });
            } else {
              const errMsg = data.error || "Start was not confirmed by the execution engine.";
              send({ type: "step", step: "engine_online", label: "Trading engine online", status: "failed", detail: errMsg });
              send({ type: "done", started: false, message: errMsg, errorCode: data.errorCode });
            }
          } catch {
            send({ type: "done", started: false, message: "Startup interrupted by an unexpected server error. Bot was not started." });
          } finally {
            controller.close();
          }
        },
      });
      return new Response(stream, {
        status: 200,
        headers: {
          "content-type": "application/x-ndjson; charset=utf-8",
          "cache-control": "no-store, no-transform",
          "x-accel-buffering": "no",
        },
      });
    }

    return json({ error: "Unknown workspace endpoint." }, 404);
  } catch (err) {
    if (err instanceof AccountError) return json({ error: err.message }, err.status);
    throw err;
  }
}
