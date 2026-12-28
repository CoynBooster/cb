/**
 * Shared pure types and symbol-matching helpers for the guided Coyn Booster
 * demo bot flow. Safe to import from browser or server code (no secrets, no I/O).
 */

export type WorkspaceStep = "models" | "connect" | "symbol" | "ready";

export interface VerifiedSymbolSummary {
  brokerSymbol: string;
  minVolume: number;
  maxVolume: number;
  volumeStep: number;
  digits: number;
  point: number;
  contractSize: number | null;
  bid: number;
  ask: number;
  spreadPoints: number;
  quoteTimeMs: number;
}

export interface SymbolVerifyResponse {
  ok: boolean;
  requested: string;
  exact: string | null;
  candidates: string[];
  verified: VerifiedSymbolSummary | null;
  message: string;
  slippageWarning: string;
}

export type StartupStepId = "broker_connect" | "account_sync" | "market_data" | "ai_models" | "engine_online";

export interface StartupStepEvent {
  type: "step";
  step: StartupStepId;
  label: string;
  status: "passed" | "warning" | "failed";
  detail: string;
}

export interface StartupDoneEvent {
  type: "done";
  started: boolean;
  message: string;
  errorCode?: string;
}

export type StartupStreamEvent = StartupStepEvent | StartupDoneEvent;

export const STARTUP_STEP_LABELS: Record<StartupStepId, string> = {
  broker_connect: "Connecting to MT5 server",
  account_sync: "Syncing account & balance",
  market_data: "Loading market data",
  ai_models: "Checking AI model readiness",
  engine_online: "Trading engine online",
};

function symbolParts(raw: string): { compact: string; letters: string; digits: string; tail: string } {
  const compact = raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const firstDigit = compact.search(/\d/);
  const letters = firstDigit === -1 ? compact : compact.slice(0, firstDigit);
  const rest = firstDigit === -1 ? "" : compact.slice(firstDigit);
  const digits = rest.match(/^\d+/)?.[0] ?? "";
  const tail = rest.slice(digits.length);
  return { compact, letters, digits, tail };
}

/**
 * Matches a typed symbol against the connected broker's actual symbol list.
 * - `exact` is returned ONLY for an exact character-for-character broker symbol match.
 * - `candidates` are suggestions for the user to explicitly confirm. Never auto-applied.
 * - FX Vol 20 never suggests SFX Vol 20 or FX Vol 200; FlipX 1 never suggests FlipX 2.
 * - Common broker suffixes (XAUUSDm for XAUUSD, FX Vol 20m for FX Vol 20) are suggested as candidates only.
 */
export function matchBrokerSymbolCandidates(
  requestedRaw: string,
  brokerSymbols: ReadonlyArray<string>,
): { exact: string | null; candidates: string[] } {
  const requested = requestedRaw.trim();
  if (!requested) return { exact: null, candidates: [] };
  const list = Array.from(new Set(brokerSymbols.map((s) => s.trim()).filter(Boolean)));
  const exact = list.includes(requested) ? requested : null;
  const req = symbolParts(requested);

  const scored: Array<{ symbol: string; score: number }> = [];
  for (const sym of list) {
    if (sym === requested) continue;
    const cand = symbolParts(sym);
    if (!req.letters || !cand.letters.startsWith(req.letters)) continue;
    let score = 0;
    if (sym.toLowerCase() === requested.toLowerCase()) score = 100;
    else if (cand.compact === req.compact) score = 95; // spacing/punctuation only ("FXVol20" for "FX Vol 20")
    else if (req.digits) {
      if (cand.digits !== req.digits || cand.tail.length > 5) continue;
      score = 75; // exact family + numeric token with broker suffix (e.g. "FlipX 1" -> "FlipX 1m")
    } else {
      const extraLetters = cand.letters.slice(req.letters.length);
      if (cand.digits || extraLetters.length > 5) continue; // avoid FX Vol -> FX Vol 2 or random cross-family
      score = 60; // broker suffix like XAUUSD -> XAUUSDm
    }
    scored.push({ symbol: sym, score });
  }
  scored.sort((a, b) => b.score - a.score || a.symbol.length - b.symbol.length || a.symbol.localeCompare(b.symbol));
  return { exact, candidates: scored.slice(0, 8).map((entry) => entry.symbol) };
}

export function positionSideLabel(type: string): "BUY" | "SELL" {
  return type === "POSITION_TYPE_SELL" || /SELL/i.test(type) ? "SELL" : "BUY";
}

export function isRobotPositionComment(comment: string | null | undefined): boolean {
  return typeof comment === "string" && comment.toUpperCase().includes("COYN BOOSTER");
}

export interface WorkspaceAccountDto {
  accountId: string;
  name: string;
  holderName: string | null;
  login: string;
  server: string;
  broker: string | null;
  currency: string | null;
  balance: number | null;
  equity: number | null;
  freeMargin: number | null;
  margin?: number | null;
  connectionStatus: string;
  kind: string;
  selected: boolean;
}

export interface WorkspacePositionDto {
  id: string;
  symbol: string;
  side: "BUY" | "SELL";
  volume: number;
  openPrice: number;
  currentPrice: number;
  profit: number;
  stopLoss: number | null;
  takeProfit: number | null;
  ownedByBot: boolean;
}

export interface WorkspaceClosedTradeDto {
  id: string;
  closeTime: string | null;
  symbol: string;
  side: "BUY" | "SELL";
  volume: number;
  profit: number;
}

export interface WorkspaceStateDto {
  providerMode?: "tickwire" | "fxapis_readonly" | "unavailable";
  canControlBroker: boolean;
  canManageAccounts: boolean;
  notice: string | null;
  accountBindingConflict?: {
    configuredAccountId: string;
    selectedAccountId: string;
  } | null;
  models: {
    primaryModelId: string | null;
    reviewerModelIds: string[];
    allowlist: ReadonlyArray<{
      id: string;
      displayName: string;
      providerName: string;
      suggestedRole: string;
      roleGuidance: string;
      pricingUrl: string;
    }>;
    pricing: Record<string, { input: number; output: number } | null>;
    keyConfigured: boolean;
    modelStates: Record<string, { state: string; lastCheckedAt: string | null; lastTestPassedAt: string | null; lastErrorCode: string | null }>;
    billingNotice: string;
  };
  account: WorkspaceAccountDto | null;
  accounts: WorkspaceAccountDto[];
  brokerConnected: boolean;
  accountError: string | null;
  verifiedSymbol: string | null;
  step: WorkspaceStep;
  bot: {
    running: boolean;
    lastSignalSummary: string | null;
    lastCycleAt: string | null;
    lastReason: string | null;
    symbol: string | null;
    openPositions: WorkspacePositionDto[];
    positionsReported: boolean;
    floatingProfit: number | null;
    balance: number | null;
    equity: number | null;
    freeMargin: number | null;
    currency: string;
    server: string | null;
    login: string | null;
    wins: number | null;
    losses: number | null;
    netClosedProfit: number | null;
    closedTrades: WorkspaceClosedTradeDto[];
    closedHistoryAvailable: boolean;
    brokerDemoAccepted: boolean;
    tradingKeyConfigured: boolean;
    readinessBlockers: string[];
    safetyReviewCount: number;
  };
  access: { tier: string; role: string };
}
