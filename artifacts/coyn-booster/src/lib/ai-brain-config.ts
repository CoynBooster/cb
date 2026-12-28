/**
 * Shared OpenRouter AI Brain catalog and selection types.
 *
 * Truthfulness rules:
 * - Never copy TeraFX prices ($75/$150/$300/$350) or unverified custom names ("Gemini Hydrogen Super").
 * - Role descriptions are guidance about intended use — NOT proven trading capabilities.
 * - Live API pricing is labelled "pricing unavailable" until retrieved from OpenRouter or configured server-side.
 * - Never expose raw API keys to browser code; only safe masked hints and status booleans.
 */

export type AiModelRole =
  | "primary_analyst"
  | "independent_reviewer"
  | "risk_reviewer"
  | "context_reviewer";

export type AiReviewMode =
  | "primary_only"
  | "disagreement_or_uncertain"
  | "always_on_entry";

export type ModelVerificationState =
  | "not_selected"
  | "selected"
  | "key_configured"
  | "available"
  | "test_passed"
  | "unavailable"
  | "rate_limited"
  | "error";

export interface AllowlistedAiModel {
  /** Exact server-side OpenRouter model ID (namespace/slug). */
  id: string;
  /** Human-readable official model family name. */
  displayName: string;
  /** Upstream provider namespace label. */
  providerName: string;
  /** Suggested default role (guidance only — not a guarantee of capability). */
  suggestedRole: AiModelRole;
  /** Intended-use summary (guidance only — not proof of profitability). */
  roleGuidance: string;
  /** Official pricing reference page. */
  pricingUrl: string;
  /** Server-configured live cost per 1M tokens when retrieved; null displays "pricing unavailable". */
  pricingUsdPerMillion: { input: number; output: number } | null;
}

export const AI_ROLE_LABELS: Record<AiModelRole, string> = {
  primary_analyst: "Primary analyst",
  independent_reviewer: "Independent reviewer",
  risk_reviewer: "Risk reviewer",
  context_reviewer: "Context reviewer",
};

export const AI_REVIEW_MODE_LABELS: Record<AiReviewMode, string> = {
  primary_only: "Primary model only (lowest API cost)",
  disagreement_or_uncertain: "Review uncertain or high-impact setups",
  always_on_entry: "Review every candidate entry before WAIT/trade check",
};

/**
 * Server-allowlisted model catalog.
 * Only IDs in this list may be persisted or invoked through the AI Brain coordinator.
 * Verify exact model ID availability on your OpenRouter account via the server test button.
 */
export const OPENROUTER_ALLOWLISTED_MODELS: ReadonlyArray<AllowlistedAiModel> = [
  {
    id: "google/gemma-4-31b-it:free",
    displayName: "Google Gemma 4 31B (OpenRouter free)",
    providerName: "Google",
    suggestedRole: "primary_analyst",
    roleGuidance: "Free-tier model subject to availability and rate limits; verify before use.",
    pricingUrl: "https://openrouter.ai/google/gemma-4-31b-it:free",
    pricingUsdPerMillion: null,
  },
  {
    id: "openai/gpt-5.5",
    displayName: "OpenAI GPT-5.5",
    providerName: "OpenAI",
    suggestedRole: "primary_analyst",
    roleGuidance: "Intended for structured market-context analysis and candidate evaluation (guidance only).",
    pricingUrl: "https://openrouter.ai/openai",
    pricingUsdPerMillion: null,
  },
  {
    id: "anthropic/claude-sonnet-4.6",
    displayName: "Anthropic Claude Sonnet 4.6",
    providerName: "Anthropic",
    suggestedRole: "risk_reviewer",
    roleGuidance: "Intended for independent risk review and invalidation checks (guidance only).",
    pricingUrl: "https://openrouter.ai/anthropic",
    pricingUsdPerMillion: null,
  },
  {
    id: "x-ai/grok-4.5",
    displayName: "xAI Grok 4.5",
    providerName: "xAI",
    suggestedRole: "context_reviewer",
    roleGuidance: "Intended for optional context review when enabled (guidance only; no live news feed guaranteed unless connected).",
    pricingUrl: "https://openrouter.ai/x-ai/grok-4.5",
    pricingUsdPerMillion: null,
  },
  {
    id: "google/gemini-2.5-flash",
    displayName: "Google Gemini 2.5 Flash",
    providerName: "Google",
    suggestedRole: "independent_reviewer",
    roleGuidance: "Intended for fast, lower-cost secondary review of structured market data (guidance only).",
    pricingUrl: "https://openrouter.ai/google",
    pricingUsdPerMillion: null,
  },
  {
    id: "google/gemini-2.5-pro",
    displayName: "Google Gemini 2.5 Pro",
    providerName: "Google",
    suggestedRole: "independent_reviewer",
    roleGuidance: "Intended for deeper multi-timeframe structured context review (guidance only).",
    pricingUrl: "https://openrouter.ai/google",
    pricingUsdPerMillion: null,
  },
];

export const ROUTERLAB_GPT_MODEL: AllowlistedAiModel = {
  id: "gpt-6-luna-trial",
  displayName: "GPT 6 Luna (RouterLab trial)",
  providerName: "OpenAI",
  suggestedRole: "primary_analyst",
  roleGuidance: "RouterLab trial model for structured market analysis; availability must be tested.",
  pricingUrl: "https://routerlab.ch/",
  pricingUsdPerMillion: null,
};

export const AI_BRAIN_MODELS: ReadonlyArray<AllowlistedAiModel> = [
  ROUTERLAB_GPT_MODEL,
  ...OPENROUTER_ALLOWLISTED_MODELS,
];
export const ALLOWLISTED_MODEL_IDS = new Set(AI_BRAIN_MODELS.map((m) => m.id));

export interface AiBrainSelection {
  enabled: boolean;
  primaryModelId: string | null;
  reviewerModelIds: string[];
  modelRoles: Record<string, AiModelRole>;
  reviewMode: AiReviewMode;
  dailySpendCapUsd: number;
  monthlySpendCapUsd: number;
  lowBalanceWarnUsd: number;
  requestTimeoutMs: number;
  maxRetries: number;
  updatedAt?: string | null;
}

export const DEFAULT_AI_BRAIN_SELECTION: AiBrainSelection = {
  enabled: false,
  primaryModelId: null,
  reviewerModelIds: [],
  modelRoles: {},
  reviewMode: "primary_only",
  dailySpendCapUsd: 2.0,
  monthlySpendCapUsd: 20.0,
  lowBalanceWarnUsd: 1.0,
  requestTimeoutMs: 15_000,
  maxRetries: 1,
  updatedAt: null,
};

export interface AiBrainPublicStatus {
  gateway: "openrouter" | "routerlab";
  gatewayBaseUrl: string;
  selection: AiBrainSelection;
  allowlist: ReadonlyArray<AllowlistedAiModel>;
  keyConfigured: boolean;
  keyMaskedHint: string;
  legacyStrategiesEnabled: boolean;
  demoOnly: true;
  billingNotice: string;
  usage: {
    dailySpendUsd: number;
    monthlySpendUsd: number;
    reportedBalanceUsd: number | null;
    lowBalanceWarning: boolean;
    dailyCapReached: boolean;
    monthlyCapReached: boolean;
    callsToday: number;
  };
  modelStates: Record<
    string,
    {
      state: ModelVerificationState;
      lastCheckedAt: string | null;
      lastTestPassedAt: string | null;
      lastErrorCode: string | null;
      lastLatencyMs: number | null;
      lastCalls: number;
      lastReportedCostUsd: number | null;
    }
  >;
}

/** Returns only a safe non-secret hint (last 4 characters), never exposing the key body. */
export function maskSecretHint(secret: string | undefined | null): string {
  const trimmed = secret?.trim() ?? "";
  if (!trimmed) return "Not configured";
  if (trimmed.length <= 8) return "Configured (••••)";
  return `••••${trimmed.slice(-4)}`;
}
