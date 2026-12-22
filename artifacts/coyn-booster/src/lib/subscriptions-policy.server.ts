import type { Pool } from "pg";
import { PLAN_PRICES_USD, getZarRate, initializeTransaction, verifyTransaction } from "./paystack.server";

export const SUBSCRIPTIONS_DDL = `
CREATE TABLE IF NOT EXISTS public.cb_site_controls (
  id integer PRIMARY KEY CHECK (id = 1),
  maintenance_allow_pro boolean NOT NULL DEFAULT false,
  maintenance_message text NOT NULL DEFAULT 'Coyn Booster is currently under construction. We will be back shortly.',
  subscriptions_paused boolean NOT NULL DEFAULT false,
  free_trial_enabled boolean NOT NULL DEFAULT true,
  free_trial_minutes integer NOT NULL DEFAULT 60 CHECK (free_trial_minutes BETWEEN 5 AND 600),
  free_trial_cooldown_hours integer NOT NULL DEFAULT 5 CHECK (free_trial_cooldown_hours BETWEEN 1 AND 48),
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.cb_site_controls(id) VALUES(1) ON CONFLICT DO NOTHING;
ALTER TABLE public.cb_site_controls ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cb_site_controls FROM anon, authenticated;

CREATE TABLE IF NOT EXISTS public.cb_site_member_plans (
  user_id uuid PRIMARY KEY,
  tier text NOT NULL DEFAULT 'free' CHECK (tier IN ('free', 'pro')),
  trial_used_seconds integer NOT NULL DEFAULT 0 CHECK (trial_used_seconds >= 0),
  trial_cooldown_until timestamptz,
  paystack_reference text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.cb_site_member_plans ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cb_site_member_plans FROM anon, authenticated;
`;

export interface SiteControls {
  maintenanceAllowPro: boolean;
  maintenanceMessage: string;
  subscriptionsPaused: boolean;
  freeTrialEnabled: boolean;
  freeTrialMinutes: number;
  freeTrialCooldownHours: number;
}

export interface MemberPlanStatus {
  tier: "free" | "pro";
  trialUsedSeconds: number;
  trialLimitSeconds: number;
  trialRemainingSeconds: number;
  trialCooldownUntil: string | null;
  trialExhausted: boolean;
  canRunBot: boolean;
  blockReason: string | null;
}

export async function getSiteControls(db: Pool): Promise<SiteControls> {
  const res = await db.query(
    `SELECT maintenance_allow_pro, maintenance_message, subscriptions_paused,
            free_trial_enabled, free_trial_minutes, free_trial_cooldown_hours
     FROM public.cb_site_controls WHERE id = 1`,
  );
  const row = res.rows[0];
  return {
    maintenanceAllowPro: row?.maintenance_allow_pro === true,
    maintenanceMessage:
      typeof row?.maintenance_message === "string" && row.maintenance_message.trim()
        ? row.maintenance_message
        : "Coyn Booster is currently under construction. We will be back shortly.",
    subscriptionsPaused: row?.subscriptions_paused === true,
    freeTrialEnabled: row?.free_trial_enabled !== false,
    freeTrialMinutes: Number(row?.free_trial_minutes) || 60,
    freeTrialCooldownHours: Number(row?.free_trial_cooldown_hours) || 5,
  };
}

export async function updateSiteControls(
  db: Pool,
  patch: Partial<SiteControls>,
): Promise<SiteControls> {
  const cur = await getSiteControls(db);
  const next: SiteControls = {
    maintenanceAllowPro: patch.maintenanceAllowPro ?? cur.maintenanceAllowPro,
    maintenanceMessage:
      typeof patch.maintenanceMessage === "string" && patch.maintenanceMessage.trim()
        ? patch.maintenanceMessage.trim().slice(0, 280)
        : cur.maintenanceMessage,
    subscriptionsPaused: patch.subscriptionsPaused ?? cur.subscriptionsPaused,
    freeTrialEnabled: patch.freeTrialEnabled ?? cur.freeTrialEnabled,
    freeTrialMinutes: Math.min(
      600,
      Math.max(5, Math.round(patch.freeTrialMinutes ?? cur.freeTrialMinutes)),
    ),
    freeTrialCooldownHours: Math.min(
      48,
      Math.max(1, Math.round(patch.freeTrialCooldownHours ?? cur.freeTrialCooldownHours)),
    ),
  };
  await db.query(
    `UPDATE public.cb_site_controls
     SET maintenance_allow_pro=$1,
         maintenance_message=$2,
         subscriptions_paused=$3,
         free_trial_enabled=$4,
         free_trial_minutes=$5,
         free_trial_cooldown_hours=$6,
         updated_at=now()
     WHERE id=1`,
    [
      next.maintenanceAllowPro,
      next.maintenanceMessage,
      next.subscriptionsPaused,
      next.freeTrialEnabled,
      next.freeTrialMinutes,
      next.freeTrialCooldownHours,
    ],
  );
  return next;
}

export async function getMemberPlanStatus(
  db: Pool,
  userId: string,
  isAdmin: boolean,
  controls?: SiteControls,
): Promise<MemberPlanStatus> {
  const cfg = controls ?? (await getSiteControls(db));
  const limitSeconds = cfg.freeTrialMinutes * 60;

  if (isAdmin) {
    return {
      tier: "pro",
      trialUsedSeconds: 0,
      trialLimitSeconds: limitSeconds,
      trialRemainingSeconds: limitSeconds,
      trialCooldownUntil: null,
      trialExhausted: false,
      canRunBot: true,
      blockReason: null,
    };
  }

  await db.query(
    `INSERT INTO public.cb_site_member_plans(user_id) VALUES($1) ON CONFLICT DO NOTHING`,
    [userId],
  );
  const res = await db.query(
    `SELECT tier, trial_used_seconds, trial_cooldown_until
     FROM public.cb_site_member_plans WHERE user_id=$1`,
    [userId],
  );
  const row = res.rows[0];
  const tier: "free" | "pro" = row?.tier === "pro" ? "pro" : "free";

  if (tier === "pro") {
    return {
      tier: "pro",
      trialUsedSeconds: 0,
      trialLimitSeconds: limitSeconds,
      trialRemainingSeconds: limitSeconds,
      trialCooldownUntil: null,
      trialExhausted: false,
      canRunBot: true,
      blockReason: null,
    };
  }

  // Free member: check if cooldown expired so a fresh cycle begins automatically.
  let used = Number(row?.trial_used_seconds) || 0;
  let cooldownUntil: Date | null = row?.trial_cooldown_until
    ? new Date(row.trial_cooldown_until)
    : null;
  const now = new Date();

  if (cooldownUntil && now.getTime() >= cooldownUntil.getTime()) {
    used = 0;
    cooldownUntil = null;
    await db.query(
      `UPDATE public.cb_site_member_plans
       SET trial_used_seconds=0, trial_cooldown_until=NULL, updated_at=now()
       WHERE user_id=$1`,
      [userId],
    );
  }

  if (!cfg.freeTrialEnabled) {
    return {
      tier: "free",
      trialUsedSeconds: used,
      trialLimitSeconds: limitSeconds,
      trialRemainingSeconds: 0,
      trialCooldownUntil: null,
      trialExhausted: true,
      canRunBot: false,
      blockReason: "Free Trial is currently paused by the administrator. Upgrade to Pro to run the robot.",
    };
  }

  const remaining = Math.max(0, limitSeconds - used);
  const inCooldown = Boolean(cooldownUntil && cooldownUntil.getTime() > now.getTime());
  const exhausted = inCooldown || remaining <= 0;

  return {
    tier: "free",
    trialUsedSeconds: used,
    trialLimitSeconds: limitSeconds,
    trialRemainingSeconds: remaining,
    trialCooldownUntil: cooldownUntil ? cooldownUntil.toISOString() : null,
    trialExhausted: exhausted,
    canRunBot: !exhausted,
    blockReason: exhausted
      ? `Free Trial credits used (${cfg.freeTrialMinutes} min). Wait ${cfg.freeTrialCooldownHours} hours for your automatic reset, or upgrade to Pro.`
      : null,
  };
}

export async function consumeTrialSeconds(
  db: Pool,
  userId: string,
  deltaSeconds: number,
  isAdmin: boolean,
): Promise<MemberPlanStatus> {
  const cfg = await getSiteControls(db);
  const current = await getMemberPlanStatus(db, userId, isAdmin, cfg);
  if (isAdmin || current.tier === "pro" || !cfg.freeTrialEnabled || deltaSeconds <= 0) {
    return current;
  }
  const limitSeconds = cfg.freeTrialMinutes * 60;
  const nextUsed = Math.min(limitSeconds, current.trialUsedSeconds + Math.round(deltaSeconds));
  const hitLimit = nextUsed >= limitSeconds;
  const cooldownUntil = hitLimit
    ? new Date(Date.now() + cfg.freeTrialCooldownHours * 3600 * 1000).toISOString()
    : current.trialCooldownUntil;
  await db.query(
    `UPDATE public.cb_site_member_plans
     SET trial_used_seconds=$2, trial_cooldown_until=$3, updated_at=now()
     WHERE user_id=$1`,
    [userId, nextUsed, cooldownUntil],
  );
  return getMemberPlanStatus(db, userId, isAdmin, cfg);
}

export async function setMemberTier(
  db: Pool,
  userId: string,
  tier: "free" | "pro",
  paystackReference?: string | null,
): Promise<void> {
  await db.query(
    `INSERT INTO public.cb_site_member_plans(user_id, tier, paystack_reference, updated_at)
     VALUES($1, $2, $3, now())
     ON CONFLICT (user_id) DO UPDATE
     SET tier=EXCLUDED.tier,
         paystack_reference=COALESCE(EXCLUDED.paystack_reference, public.cb_site_member_plans.paystack_reference),
         updated_at=now()`,
    [userId, tier, paystackReference ?? null],
  );
}

export function getDisplayPlans() {
  const zarRate = getZarRate();
  const proUsd = PLAN_PRICES_USD.pro;
  const proZar = Math.round(proUsd * zarRate);
  return [
    {
      id: "pro" as const,
      name: "Coyn Booster Pro",
      priceUsd: proUsd,
      priceZar: proZar,
      billingCurrency: "ZAR" as const,
      interval: "Monthly",
      features: [
        "Unlimited Coyn Booster robot sessions (no 5-hour cooldown)",
        "Live 6-Family Price-Action Confluence Market Scanner",
        "Custom lot size, risk caps, and optional session profit target",
        "Priority Telegram & Email support",
      ],
    },
  ];
}

export async function startPaystackProCheckout(params: {
  db: Pool;
  userId: string;
  email: string;
  origin: string;
}) {
  const cfg = await getSiteControls(params.db);
  if (cfg.subscriptionsPaused) {
    throw new Error("Subscriptions are temporarily paused by the administrator.");
  }
  const appUrl = (process.env.APP_URL || params.origin || "https://cb-3gcb.onrender.com").replace(/\/+$/, "");
  const reference = `cb_pro_${params.userId.slice(0, 8)}_${Date.now()}`;
  const init = await initializeTransaction({
    email: params.email,
    product: "pro",
    reference,
    callbackUrl: `${appUrl}/payment/callback`,
    metadata: { userId: params.userId, product: "pro", chargedCurrency: "ZAR" },
  });
  if (!init.status || !init.data?.authorization_url) {
    throw new Error(init.message || "Paystack checkout could not be initialized.");
  }
  return {
    authorizationUrl: init.data.authorization_url,
    reference: init.data.reference,
  };
}

export async function confirmPaystackCallback(db: Pool, userId: string, reference: string) {
  const verified = await verifyTransaction(reference);
  if (!verified.status || verified.data?.status !== "success") {
    throw new Error(verified.message || "Payment was not completed.");
  }
  await setMemberTier(db, userId, "pro", reference);
  return { tier: "pro" as const, reference };
}
