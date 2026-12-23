import { memberBotNotice } from "../../lib/member-bot-notice";
import { passwordConnectionIntent } from "../../lib/broker-connection-intent";
import { scanSessionActive, workerConnectionStatus } from "../../lib/vps-health";
import type { ExecutionBlock } from "../../lib/vps-start-status";
import {
  BABYPIPS_DISPLAY_SESSIONS,
  formatBabyPipsSessionHours,
  HOME_TIMEZONES,
  type BabyPipsSessionId,
} from "../../lib/babypips-timezones";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  CircleHelp,
  CreditCard,
  Menu,
  RefreshCw,
  ShieldCheck,
  User,
  X,
  Zap,
} from "lucide-react";
import { AccountActions } from "./AccountActions";
import { CBMark } from "./shared";
import { RollingCoinBackdrop } from "./AnimatedMascot";
import { TargetHitCertificate } from "./TargetHitCertificate";
import { BROKER_DIRECTORY, SEARCHABLE_SYMBOLS } from "../../lib/broker-directory";
import { CBSupportQuickActions } from "./SocialLinks";
import { memberFetch } from "./SiteAuth";
import type { ClientBotState } from "./CBMemberPages";
import type { WorkerCommandLog } from "./RobotLogsPanel";
import "./workspace.css";

export type WorkspaceSection =
  | "dashboard"
  | "plans"
  | "support"
  | "account"
  | "connection"
  | "scanner"
  | "bot"
  | "logs"
  | "settings"
  | "certificates";

type WorkerState = {
  online: boolean;
  serverTimeMs?: number;
  startBlock?: ExecutionBlock | null;
  worker: null | {
    account_number: string;
    server: string;
    symbol: string;
    received_at: string | null;
    report: null | {
      mt5Connected: boolean;
      localOrdersEnabled: boolean;
      repeatEnabled?: boolean; demoRiskPercent?: number; fixedLots?: number|null;
      capabilities?: string[];
      trailStatus?: string;
      basketLimit?: number;
      snapshot?: { balance:number;equity:number;currency:string;freeMargin:number;floatingProfit:number;positions:unknown[] } | null;
    };
  };
  scanSession: null | {
    state: string;
    expires_at: string;
    run_until_stop?: boolean;
    active_entry?:string|null;
    last_reason: string | null;
  };
  commands: WorkerCommandLog[];
};

type BillingState = {
  plan: {
    tier: "free" | "pro";
    trialRemainingSeconds: number;
    trialLimitSeconds: number;
    trialCreditsRemaining: number;
    trialCreditsTotal: number;
    trialCooldownUntil: string | null;
    trialExhausted: boolean;
    canRunBot: boolean;
    blockReason: string | null;
  };
  controls: {
    subscriptionsPaused: boolean;
    freeTrialEnabled: boolean;
    freeTrialMinutes: number;
    freeTrialCooldownHours: number;
  };
  plans: {
    id: "lite" | "pro" | "unlimited";
    name: string;
    priceUsd: number;
    priceZar: number;
    durationLabel: string;
    billingCurrency: string;
    popular?: boolean;
  }[];
};

const BROKERS = ["Exness", "Weltrade", "Deriv", "XM", "IC Markets", "FBS", "Other"] as const;
const SYMBOLS = [
  "XAUUSD",
  "XAGUSD",
  "USOIL",
  "UKOIL",
  "EURUSD",
  "GBPUSD",
  "USDJPY",
  "USDCAD",
  "AUDUSD",
  "NZDUSD",
  "USDCHF",
  "EURJPY",
  "GBPJPY",
  "EURGBP",
  "AUDJPY",
  "EURAUD",
  "BTCUSD",
  "ETHUSD",
  "SOLUSD",
  "XRPUSD",
  "US30",
  "NAS100",
  "USTEC",
  "SPX500",
  "GER40",
  "UK100",
  "AAPL",
  "TSLA",
  "NVDA",
  "FX Vol 20",
  "FX Vol 40",
  "FX Vol 60",
  "FX Vol 80",
  "FX Vol 99",
  "SFX Vol 20",
  "SFX Vol 40",
  "SFX Vol 60",
  "SFX Vol 80",
  "SFX Vol 99",
  "FlipX 1",
  "FlipX 2",
  "FlipX 3",
  "FlipX 4",
  "FlipX 5",
  "GainX 400",
  "GainX 600",
  "GainX 800",
  "GainX 999",
  "GainX 1200",
  "PainX 400",
  "PainX 600",
  "PainX 800",
  "PainX 999",
  "PainX 1200",
  "SwitchX 600",
  "SwitchX 1200",
  "SwitchX 1800",
  "Volatility 10 Index",
  "Volatility 25 Index",
  "Volatility 50 Index",
  "Volatility 75 Index",
  "Volatility 100 Index",
  "Volatility 10 (1s) Index",
  "Volatility 25 (1s) Index",
  "Volatility 50 (1s) Index",
  "Volatility 75 (1s) Index",
  "Volatility 100 (1s) Index",
  "Boom 300 Index",
  "Boom 500 Index",
  "Boom 1000 Index",
  "Crash 300 Index",
  "Crash 500 Index",
  "Crash 1000 Index",
  "Step Index",
  "Jump 10 Index",
  "Jump 25 Index",
  "Jump 50 Index",
  "Jump 75 Index",
  "Jump 100 Index",
  "Range Break 100 Index",
  "Range Break 200 Index",
] as const;
const LOT_SIZES = [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1.0] as const;
const CURRENCY_FLAGS: Record<string, string> = {
  USD: "🇺🇸",
  ZAR: "🇿🇦",
  INR: "🇮🇳",
  NGN: "🇳🇬",
  GBP: "🇬🇧",
  EUR: "🇪🇺",
  JPY: "🇯🇵",
  AUD: "🇦🇺",
  CAD: "🇨🇦",
  CHF: "🇨🇭",
  NZD: "🇳🇿",
  KES: "🇰🇪",
  GHS: "🇬🇭",
  BRL: "🇧🇷",
  AED: "🇦🇪",
  SGD: "🇸🇬",
  MXN: "🇲🇽",
  CNY: "🇨🇳",
};
const FX_FROM_USD: Record<string, number> = {
  USD: 1,
  ZAR: 18.2,
  INR: 84.5,
  NGN: 1585,
  GBP: 0.79,
  EUR: 0.92,
  AUD: 1.53,
  CAD: 1.38,
  CHF: 0.88,
  JPY: 152,
  KES: 129,
  GHS: 15.5,
  BRL: 5.7,
  AED: 3.67,
  NZD: 1.66,
  SGD: 1.34,
  MXN: 19.8,
  CNY: 7.2,
};
function resolveCurrencyTarget(currency: string | null | undefined, targets: Record<string, number>): number {
  const code = (currency || "USD").trim().toUpperCase();
  if (typeof targets[code] === "number" && Number.isFinite(targets[code])) return targets[code];
  const usdBase = typeof targets.USD === "number" && Number.isFinite(targets.USD) ? targets.USD : 5.8;
  const rate = FX_FROM_USD[code] ?? 1;
  return Math.round(usdBase * rate * 100) / 100;
}
function currencyBadge(code?: string | null): string {
  const c = (code || "USD").trim().toUpperCase();
  return `${CURRENCY_FLAGS[c] || "🌐"} ${c}`;
}

const navItems = [
  { id: "dashboard", label: "Bot", icon: Zap },
  { id: "plans", label: "Plans", icon: CreditCard },
  { id: "support", label: "Support", icon: CircleHelp },
  { id: "account", label: "Account", icon: User },
] as const;

export const disconnectedWorkspaceState: ClientBotState = {
  connected: false,
  bridgeMode: "bridge-pending",
  bridgeLive: false,
  bridgeNotice: "No verified broker account connected.",
  liveQuote: null,
  analysis: null,
  accountNumber: null,
  accountIdLastFour: null,
  server: null,
  isDemo: null,
  botRunning: false,
  marketMode: "metals_crypto",
  activeSymbol: "XAUUSD",
  lotSize: 0.01,
  stakeAmount: 1,
  takeProfitUsd: 5,
  currency: null,
  balance: null,
  equity: null,
  freeMargin: null,
  usedMargin: null,
  floatingProfit: null,
  positions: [],
  history: [],
  stats: { wins: 0, losses: 0, winRate: null, netClosedProfit: 0 },
  lastCommandResult: null,
};

type Props = {
  state: ClientBotState | null;
  preview?: boolean;
  user: { id: string; displayName: string; email: string };
  initialSection?: WorkspaceSection;
  onStateUpdated?: (state: ClientBotState) => void;
  onSignOut?: () => void;
  onSaveName?: (name: string) => Promise<void>;
  onManageAccount?: () => void;
};

const api = (path: string) => `${import.meta.env.BASE_URL.replace(/\/$/, "")}/api/cb${path}`;

function normalizeSection(raw?: WorkspaceSection): "dashboard" | "plans" | "support" | "account" {
  if (raw === "plans") return "plans";
  if (raw === "support") return "support";
  if (raw === "account" || raw === "settings") return "account";
  return "dashboard";
}

export function MemberWorkspace({
  state,
  preview = false,
  user,
  initialSection = "dashboard",
  onStateUpdated,
  onSaveName,
  onManageAccount,
}: Props) {
  const account = state ?? disconnectedWorkspaceState;
  const [section, setSection] = useState<"dashboard" | "plans" | "support" | "account">(
    normalizeSection(initialSection),
  );
  const [mobileOpen, setMobileOpen] = useState(false);
  const [ownerAccess, setOwnerAccess] = useState(false);

  // Single-page MT5 form fields
  const [broker, setBroker] = useState<string>("Exness");
  const [login, setLogin] = useState<string>(account.accountNumber || "");
  const [password, setPassword] = useState<string>("");
  const [server, setServer] = useState<string>(account.server || "");
  const [symbol, setSymbol] = useState<string>(account.activeSymbol || "XAUUSD");
  const [lotSize, setLotSize] = useState<number>(account.lotSize && account.lotSize >= 0.01 ? account.lotSize : 0.01);
  const [passwordReady, setPasswordReady] = useState(false);
  const [verificationBinding, setVerificationBinding] = useState<null | { account_number: string; server: string; symbol: string }>(null);
  const [connectBusy, setConnectBusy] = useState(false);
  const [connectMsg, setConnectMsg] = useState("");
  const [switchingAccount, setSwitchingAccount] = useState(false);
  const [automaticSizing, setAutomaticSizing] = useState(true);
  const [riskModalOpen, setRiskModalOpen] = useState(false);
  const [pendingHighLot, setPendingHighLot] = useState<number | null>(null);
  const [highLotAccepted, setHighLotAccepted] = useState(false);
  const [riskCheckAccepted, setRiskCheckAccepted] = useState(false);

  const [multiSymbolMode, setMultiSymbolMode] = useState(false);
  const [multiSymbols, setMultiSymbols] = useState<string[]>([]);
  const [multiSymbolDraft, setMultiSymbolDraft] = useState("");
  const [tradePolicy, setTradePolicy] = useState<{
    defaultLotSize: number;
    maxOrders: number;
    highLotWarningThreshold: number;
    currencyTargets: Record<string, number>;
  }>({
    defaultLotSize: 0.05,
    maxOrders: 1,
    highLotWarningThreshold: 0.05,
    currencyTargets: { USD: 5.8, ZAR: 105, INR: 490, NGN: 9200, GBP: 4.6, EUR: 5.35 },
  });
  const [profitTargetInput, setProfitTargetInput] = useState<string>("5.80");
  const [homeTimezone, setHomeTimezone] = useState<string>("Africa/Johannesburg");
  const [trade24Hours, setTrade24Hours] = useState<boolean>(false);
  const [enabledSessions, setEnabledSessions] = useState<BabyPipsSessionId[]>(["LONDON", "NEW_YORK"]);
  const [lotDraft, setLotDraft] = useState<string>(() =>
    String(account.lotSize && account.lotSize >= 0.01 ? account.lotSize : 0.01),
  );
  const [showAccountTypePicker, setShowAccountTypePicker] = useState<boolean>(false);
  const [selectedBrokerId, setSelectedBrokerId] = useState<string>("exness");
  const [symbolSearchQuery, setSymbolSearchQuery] = useState<string>("");
  const [showSymbolPicker, setShowSymbolPicker] = useState<boolean>(false);
  const [pairLots, setPairLots] = useState<Record<string, number>>(() => {
    try {
      const saved = window.localStorage.getItem(`cb-pair-lots-v1:${user.id}`);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed) && Object.keys(parsed).length > 0) {
          return parsed;
        }
      }
    } catch {}
    return { XAUUSD: 0.01 };
  });
  const [pairConfig, setPairConfig] = useState<Record<string, { lot: number; orders: number; enabled: boolean }>>(() => {
    try {
      const saved = window.localStorage.getItem(`cb-pair-cfg-v1:${user.id}`);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed) && Object.keys(parsed).length > 0) {
          return parsed;
        }
      }
    } catch {}
    return { XAUUSD: { lot: 0.01, orders: 1, enabled: true } };
  });
  const [pairSpecs, setPairSpecs] = useState<Record<string, { minVolume: number; contractSize: number; price: number; leverage: number; point: number }>>({});
  const [pairDraftSymbol, setPairDraftSymbol] = useState<string>("");
  const [pairDraftLot, setPairDraftLot] = useState<string>("0.01");
  const [pairDraftOrders, setPairDraftOrders] = useState<string>("1");
  const [detectedSpec, setDetectedSpec] = useState<{ symbol: string; minVolume: number; volumeStep: number; loading: boolean } | null>(null);
  const [maxTotalOpenOrders, setMaxTotalOpenOrders] = useState<string>("6");
  const [maxTotalRiskUsd, setMaxTotalRiskUsd] = useState<string>("15");
  const [cooldownMinutes, setCooldownMinutes] = useState<string>("5");
  const [dailyLossLimitUsd, setDailyLossLimitUsd] = useState<string>("30");
  const [aiAutoManage, setAiAutoManage] = useState<boolean>(true);
  const [trailTrigger1R, setTrailTrigger1R] = useState<string>("1.0");
  const [trailTrigger2R, setTrailTrigger2R] = useState<string>("2.0");
  const [closeAllBusy, setCloseAllBusy] = useState<boolean>(false);
  const [targetLocked, setTargetLocked] = useState<boolean>(false);
  const [resetBusy, setResetBusy] = useState<boolean>(false);
  const [showTradeLogs, setShowTradeLogs] = useState<boolean>(true);
  const [showCertGallery, setShowCertGallery] = useState<boolean>(false);
  const [scanCountdown, setScanCountdown] = useState<number>(10);
  const [tickwireEngine, setTickwireEngine] = useState<{
    config: { autonomousExecutionReady: boolean; symbols: string[] };
    events?: { id: number; eventType: string; message: string; createdAt: string }[];
    tradeSummary?: { totalTrades: number; buys: number; sells: number; wins: number; losses: number; winRatePct: number };
    executionMode?: "hft_tick" | "standard";
    certificates?: {
      id: number;
      traderName: string;
      symbol: string;
      currency: string;
      startingBalance: number;
      endingBalance: number;
      targetAmount: number;
      profitMade: number;
      wins: number;
      losses: number;
      createdAt: string;
    }[];
    session: {
      running: boolean;
      killSwitchActive: boolean;
      unknownReconcileRequired: boolean;
      riskMode: "LOW_RISK" | "HIGH_RISK_BASKET";
      symbol: string;
      maxLotSize: number;
      profitTargetUsd: number;
      timezone: string;
      trade24Hours: boolean;
      enabledSessions: BabyPipsSessionId[];
      lastSignalSummary: string | null;
      lastReason: string | null;
    } | null;
  } | null>(null);
  const tickwireHydrated = useRef(false);
  const [riskProfile, setRiskProfile] = useState<"low" | "high">("low");
  const [accountProfile, setAccountProfile] = useState<"personal" | "prop">("personal");
  const [propFormat, setPropFormat] = useState<"instant" | "two_step">("two_step");
  const [dailyDrawdownPct, setDailyDrawdownPct] = useState<string>("4");
  const [maxDrawdownPct, setMaxDrawdownPct] = useState<string>("8");
  const [sessionStartEquity, setSessionStartEquity] = useState<number | null>(null);
  const [targetHitBanner, setTargetHitBanner] = useState<string>("");
  const [savedCerts, setSavedCerts] = useState<Array<{ id: string; profit: number; target: number; symbol: string; achievedAt: string }>>([]);
  const [certModal, setCertModal] = useState<null | {
    profit: number;
    target: number;
    startingBalance?: number;
    endingBalance?: number;
    wins?: number;
    losses?: number;
    isPreview: boolean;
    achievedAt: string;
  }>(null);
  const targetStopFired = useRef(false);

  // Live worker & billing state
  const [workerState, setWorkerState] = useState<WorkerState | null>(null);
  const workerRequest = useRef<number | null>(null);
  const workerInFlight = useRef(false);
  const [workerFetchError, setWorkerFetchError] = useState("");
  const [monotonicNow, setMonotonicNow] = useState(0);
  const [workerBusy, setWorkerBusy] = useState(false);
  const [workerNotice, setWorkerNotice] = useState("");
  const [clock, setClock] = useState(0);
  const [billing, setBilling] = useState<BillingState | null>(null);
  const [checkoutBusy, setCheckoutBusy] = useState<string | null>(null);
  const [checkoutError, setCheckoutError] = useState("");

  useEffect(() => {
    if (account.accountNumber) setLogin(account.accountNumber);
    if (account.server) setServer(account.server);
    if (account.activeSymbol) setSymbol(account.activeSymbol);
  }, [account.accountNumber, account.server, account.activeSymbol]);

  useEffect(() => {
    try {
      const savedLot = window.localStorage.getItem(`cb-lot-v1:${user.id}`);
      const savedSym = window.localStorage.getItem(`cb-sym-v1:${user.id}`);
      const savedBroker = window.localStorage.getItem(`cb-broker-v1:${user.id}`);
      const savedTarget = window.localStorage.getItem(`cb-target-v1:${user.id}`);
      const savedRisk = window.localStorage.getItem(`cb-risk-v1:${user.id}`);
      const savedCertRaw = window.localStorage.getItem(`cb-certs-v1:${user.id}`);
      if (savedRisk === "low" || savedRisk === "high") setRiskProfile(savedRisk);
      if (savedLot && Number.isFinite(Number(savedLot)) && Number(savedLot) >= 0.01) {
        setLotSize(Number(savedLot));
        setLotDraft(String(Number(savedLot)));
      }
      const savedTz = window.localStorage.getItem(`cb-tz-v1:${user.id}`);
      if (savedTz && HOME_TIMEZONES.some((t) => t.id === savedTz)) setHomeTimezone(savedTz);
      const saved24h = window.localStorage.getItem(`cb-24h-v1:${user.id}`);
      if (saved24h === "1" || saved24h === "0") setTrade24Hours(saved24h === "1");
      const savedSess = window.localStorage.getItem(`cb-sessions-v1:${user.id}`);
      if (savedSess) {
        const parsed = JSON.parse(savedSess);
        if (Array.isArray(parsed)) setEnabledSessions(parsed as BabyPipsSessionId[]);
      }
      const savedAcctType = window.localStorage.getItem(`cb-account-profile-picked-v1:${user.id}`);
      if (savedAcctType === "personal" || savedAcctType === "prop") {
        setAccountProfile(savedAcctType);
        setShowAccountTypePicker(false);
      } else if (!preview) {
        setShowAccountTypePicker(true);
      }
      if (savedSym) setSymbol(savedSym);
      if (savedBroker) setBroker(savedBroker);
      if (savedTarget !== null) setProfitTargetInput(savedTarget);
      if (savedCertRaw) {
        const parsed = JSON.parse(savedCertRaw);
        if (Array.isArray(parsed)) setSavedCerts(parsed);
      }
      if (window.localStorage.getItem(`cb-high-lot-ok-v1:${user.id}`) === "1") {
        setHighLotAccepted(true);
      }
      if (window.localStorage.getItem(`cb-multi-sym-on-v1:${user.id}`) === "1") {
        setMultiSymbolMode(true);
      }
      const savedMulti = window.localStorage.getItem(`cb-multi-syms-v1:${user.id}`);
      if (savedMulti) {
        const parsedMulti = JSON.parse(savedMulti);
        if (Array.isArray(parsedMulti)) setMultiSymbols(parsedMulti.filter((x) => typeof x === "string" && x.trim()));
      }
    } catch {
      // ignore storage restrictions
    }
  }, [user.id]);

  useEffect(() => {
    if (preview) return;
    let alive = true;
    (async () => {
      try {
        const res = await memberFetch(api("/client/trade-policy"));
        if (!res.ok) return;
        const p = await res.json();
        if (!alive || !p || typeof p.defaultLotSize !== "number") return;
        setTradePolicy({
          defaultLotSize: p.defaultLotSize,
          maxOrders: Number(p.maxOrders) || 1,
          highLotWarningThreshold: Number(p.highLotWarningThreshold) || 0.05,
          currencyTargets: p.currencyTargets || { USD: 5.8, ZAR: 105, INR: 490, NGN: 9200, GBP: 4.6, EUR: 5.35 },
        });
        try {
          if (!window.localStorage.getItem(`cb-lot-v1:${user.id}`)) {
            setLotSize(p.defaultLotSize);
          }
          if (!window.localStorage.getItem(`cb-target-v1:${user.id}`)) {
            const c = workerState?.worker?.report?.snapshot?.currency || account.currency || "USD";
            const t = resolveCurrencyTarget(c, p.currencyTargets || {});
            setProfitTargetInput(String(t));
          }
        } catch {}
      } catch {}
    })();
    return () => { alive = false; };
  }, [preview, user.id]);

  function updateLot(next: number) {
    if (next > tradePolicy.highLotWarningThreshold && !highLotAccepted) {
      setPendingHighLot(next);
      setRiskCheckAccepted(false);
      setRiskModalOpen(true);
      return;
    }
    setLotSize(next);
    try {
      window.localStorage.setItem(`cb-lot-v1:${user.id}`, String(next));
    } catch {
      // ignore
    }
  }

  function updateSymbol(next: string) {
    setSymbol(next);
    try {
      window.localStorage.setItem(`cb-sym-v1:${user.id}`, next);
    } catch {
      // ignore
    }
  }

  function updateBroker(next: string) {
    setBroker(next);
    try {
      window.localStorage.setItem(`cb-broker-v1:${user.id}`, next);
    } catch {
      // ignore
    }
  }

  const refreshBilling = useCallback(async () => {
    if (preview) return;
    try {
      const r = await memberFetch(api("/billing/status"));
      if (r.ok) setBilling(await r.json());
    } catch {
      // non-fatal
    }
  }, [preview]);

  const refreshWorker = useCallback(async () => {
    if (preview || workerInFlight.current) return null;
    workerInFlight.current = true;
    const started = performance.now();
    try {
      const r = await memberFetch(api("/owner/vps"), { signal: AbortSignal.timeout(10000) });
      if (!r.ok) throw new Error(r.status === 403
        ? "Execution-worker status needs administrator access in this personal rollout."
        : `Worker status could not be loaded (HTTP ${r.status}). Saved account details have not been removed.`);
      const value: WorkerState = await r.json();
      workerRequest.current = started;
      setWorkerState(value);
      setMonotonicNow(performance.now());
      setWorkerFetchError("");
      return value;
    } catch (error) {
      setWorkerFetchError(error instanceof Error ? error.message : "Worker status unavailable. Try Refresh; do not replace your token.");
      return null;
    } finally { workerInFlight.current = false; }
  }, [preview]);

  useEffect(() => {
    setClock(Date.now());
    setMonotonicNow(performance.now());
    void refreshWorker();
    void refreshBilling();
    const id = window.setInterval(() => {
      setClock(Date.now());
      setMonotonicNow(performance.now());
      void refreshWorker();
    }, 5000);
    return () => window.clearInterval(id);
  }, [refreshWorker, refreshBilling]);

  useEffect(() => {
    setPassword("");
    setPasswordReady(false);
    setVerificationBinding(null);
    if (preview) return;
    let active = true;
    memberFetch(api("/account/access"))
      .then((r) => r.json())
      .then((value) => {
        if (active) setOwnerAccess(["owner", "admin"].includes(value.role));
      })
      .catch(() => {});
    memberFetch(api("/client/connection-options"))
      .then((r) => r.json())
      .then((value) => {
        if (active) {
          setPasswordReady(value.passwordVerificationConfigured === true);
          setVerificationBinding(value.verificationBinding ?? null);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [preview, user.id]);

  const refreshTickwire = useCallback(async () => {
    if (preview || !ownerAccess) return;
    try {
      const r = await memberFetch(api("/owner/tickwire-engine"));
      if (!r.ok) return;
      const data = await r.json();
      setTickwireEngine({
        config: data.config,
        session: data.session ?? null,
        events: Array.isArray(data.events) ? data.events : [],
        tradeSummary: data.tradeSummary,
        executionMode: data.executionMode === "hft_tick" ? "hft_tick" : "standard",
        certificates: Array.isArray(data.certificates) ? data.certificates : [],
      });
      setScanCountdown(10);
      if (!tickwireHydrated.current && data.session) {
        tickwireHydrated.current = true;
        if (data.session.symbol) updateSymbol(data.session.symbol);
        if (data.session.pairConfig && typeof data.session.pairConfig === "object" && Object.keys(data.session.pairConfig).length > 0) {
          setPairConfig(data.session.pairConfig);
          try { window.localStorage.setItem(`cb-pair-cfg-v1:${user.id}`, JSON.stringify(data.session.pairConfig)); } catch {}
        }
        if (typeof data.session.maxTotalOpenOrders === "number") setMaxTotalOpenOrders(String(data.session.maxTotalOpenOrders));
        if (typeof data.session.maxTotalRiskUsd === "number" && data.session.maxTotalRiskUsd > 0) setMaxTotalRiskUsd(String(data.session.maxTotalRiskUsd));
        if (typeof data.session.cooldownMinutes === "number") setCooldownMinutes(String(data.session.cooldownMinutes));
        if (typeof data.session.dailyLossLimitUsd === "number" && data.session.dailyLossLimitUsd > 0) setDailyLossLimitUsd(String(data.session.dailyLossLimitUsd));
        if (typeof data.session.aiAutoManage === "boolean") setAiAutoManage(data.session.aiAutoManage);
        if (typeof data.session.trailTrigger1R === "number") setTrailTrigger1R(String(data.session.trailTrigger1R));
        if (typeof data.session.trailTrigger2R === "number") setTrailTrigger2R(String(data.session.trailTrigger2R));
        if (data.session.pairLots && typeof data.session.pairLots === "object" && Object.keys(data.session.pairLots).length > 0) {
          setPairLots(data.session.pairLots);
          try { window.localStorage.setItem(`cb-pair-lots-v1:${user.id}`, JSON.stringify(data.session.pairLots)); } catch {}
        } else if (data.session.symbol) {
          const initialLots: Record<string, number> = { [data.session.symbol]: Number(data.session.maxLotSize) || 0.01 };
          for (const s of Array.isArray(data.session.watchlist) ? data.session.watchlist : []) {
            if (typeof s === "string" && s.trim() && !initialLots[s.trim()]) {
              initialLots[s.trim()] = Number(data.session.maxLotSize) || 0.01;
            }
          }
          setPairLots(initialLots);
        }
        if (Array.isArray(data.session.watchlist) && data.session.watchlist.length > 0) {
          setMultiSymbols(data.session.watchlist);
          setMultiSymbolMode(true);
        }
        if (data.session.riskMode === "HIGH_RISK_BASKET") setRiskProfile("high");
        else if (data.session.riskMode === "LOW_RISK") setRiskProfile("low");
        if (typeof data.session.maxLotSize === "number" && data.session.maxLotSize >= 0.001) {
          setLotSize(data.session.maxLotSize);
          setLotDraft(String(data.session.maxLotSize));
          setAutomaticSizing(false);
        }
        if (typeof data.session.profitTargetUsd === "number") {
          setProfitTargetInput(String(data.session.profitTargetUsd));
          if (data.session.profitTargetUsd > 0) setTargetLocked(true);
        }
        if (typeof data.session.timezone === "string" && data.session.timezone) {
          setHomeTimezone(data.session.timezone);
        }
        if (typeof data.session.trade24Hours === "boolean") {
          setTrade24Hours(data.session.trade24Hours);
        }
        if (Array.isArray(data.session.enabledSessions)) {
          setEnabledSessions(data.session.enabledSessions);
        }
      }
    } catch {
      // non-fatal
    }
  }, [preview, ownerAccess]);

  const saveTickwirePrefs = useCallback(
    async (patch: Record<string, unknown>) => {
      if (preview || !ownerAccess || !tickwireEngine?.config?.autonomousExecutionReady) return;
      try {
        const r = await memberFetch(api("/owner/tickwire-engine/preferences"), {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(patch),
        });
        if (r.ok) {
          const data = await r.json();
          if (data.session) {
            setTickwireEngine((prev) => (prev ? { ...prev, session: data.session } : prev));
          }
        }
      } catch {
        // non-fatal
      }
    },
    [preview, ownerAccess, tickwireEngine?.config?.autonomousExecutionReady],
  );

  useEffect(() => {
    if (!ownerAccess || preview) return;
    void refreshTickwire();
    const id = window.setInterval(() => void refreshTickwire(), 10000);
    return () => window.clearInterval(id);
  }, [ownerAccess, preview, refreshTickwire]);

  const connected = !preview && account.connected && account.bridgeLive;
  const w = workerState?.worker;
  const report = w?.report;
  const workerConnection = workerConnectionStatus(workerState, workerRequest.current, monotonicNow, clock, Boolean(workerFetchError));
  const workerOnline = workerConnection.online;
  const tickwireReady = Boolean(ownerAccess && tickwireEngine?.config?.autonomousExecutionReady);
  const isConnected = connected || workerOnline || tickwireReady;
  const botRunning = tickwireReady
    ? Boolean(tickwireEngine?.session?.running)
    : scanSessionActive(workerState?.scanSession,workerOnline,workerState?.serverTimeMs === undefined ? clock : workerState.serverTimeMs + monotonicNow - (workerRequest.current ?? monotonicNow));
  const workerCompatible = report?.capabilities?.includes("bounded-scan-v1") === true;
  const isRealServer = /real/i.test(server) || account.isDemo === false;

  const canStartBot = tickwireReady
    ? !preview &&
      !workerBusy &&
      !botRunning &&
      !tickwireEngine?.session?.killSwitchActive &&
      !tickwireEngine?.session?.unknownReconcileRequired &&
      lotSize >= 0.01
    : !preview &&
      !workerBusy &&
      !botRunning &&
      workerOnline &&
      workerCompatible &&
      Boolean(report?.localOrdersEnabled) &&
      !workerState?.startBlock &&
      lotSize >= 0.01;

  function formatCooldown(untilIso: string | null): string | null {
    if (!untilIso) return null;
    const diff = Math.max(0, Math.floor((Date.parse(untilIso) - clock) / 1000));
    if (diff <= 0) return "Resetting now...";
    const h = Math.floor(diff / 3600);
    const m = Math.floor((diff % 3600) / 60);
    const s = diff % 60;
    return `${String(h).padStart(2, "0")}h ${String(m).padStart(2, "0")}m ${String(s).padStart(2, "0")}s`;
  }

  async function startProCheckout(planId: "lite" | "pro" | "unlimited" = "pro") {
    if (preview) return;
    setCheckoutBusy(planId);
    setCheckoutError("");
    try {
      const r = await memberFetch(api("/billing/checkout"), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ planId }),
      });
      const data = await r.json();
      if (!r.ok || !data.authorizationUrl) throw new Error(data.error || "Could not start Paystack ZAR checkout.");
      window.location.href = data.authorizationUrl;
    } catch (err) {
      setCheckoutError(err instanceof Error ? err.message : "Could not start Paystack checkout.");
      setCheckoutBusy(null);
    }
  }

  async function refreshSavedConnection() {
    if (preview) { setConnectMsg("Layout preview; no connection checked."); return; }
    setConnectBusy(true); setConnectMsg("");
    try {
      const response = await memberFetch(api("/client/state"), { signal: AbortSignal.timeout(10000) });
      if (!response.ok) throw new Error("Could not refresh your account. Your saved account is unchanged.");
      const value = await response.json();
      onStateUpdated?.(value);
      const freshWorker = await refreshWorker();
      setConnectMsg(freshWorker?.online && freshWorker.worker?.report?.mt5Connected
        ? "Saved account status refreshed. No account was switched."
        : value.bridgeLive ? "Account information is available, but trading is not ready. Please contact support."
        : "Account connection is currently unavailable. Your saved account is unchanged.");
    } catch (error) { setConnectMsg("Account status could not be refreshed. Please try again or contact support."); }
    finally { setConnectBusy(false); }
  }

  async function handlePasswordVerification(event: FormEvent) {
    event.preventDefault();
    if (preview) { setPassword(""); setConnectMsg("Layout preview; no password or account was verified."); return; }
    setConnectBusy(true); setConnectMsg("");
    // Detach the input immediately. Request-scoped password is not saved in app
    // storage/logs; JS immutable strings are not a secure-erasure guarantee.
    const submittedPassword = password;
    setPassword("");
    try {
      const payload = passwordConnectionIntent({ configured: passwordReady, broker, login, password: submittedPassword, server, symbol, binding: verificationBinding });
      const response = await memberFetch(api("/client/connect"), {
        method: "POST", headers: { "content-type": "application/json" },
        signal: AbortSignal.timeout(25000), body: JSON.stringify(payload),
      });
      const value = await response.json();
      if (!response.ok || value.verified !== true) throw new Error(value.error || "Password verification was not confirmed. Existing connection unchanged.");
      setConnectMsg(`Account details verified (${value.specifications?.symbol || symbol}). Trading is not automatically activated.`);
    } catch (error) { setConnectMsg("Account verification was not completed. Check your details or contact support. Your saved account is unchanged."); }
    finally { setPassword(""); setConnectBusy(false); }
  }

  const detectBrokerMinLot = useCallback(
    async (rawSym: string) => {
      const cleaned = rawSym.trim();
      if (!cleaned || cleaned.length < 2 || preview || !ownerAccess) return;
      setDetectedSpec({ symbol: cleaned, minVolume: 0.01, volumeStep: 0.01, loading: true });
      try {
        const r = await memberFetch(api(`/owner/tickwire-engine/symbol-spec?symbol=${encodeURIComponent(cleaned)}`));
        if (!r.ok) {
          setDetectedSpec(null);
          return;
        }
        const data = await r.json();
        const minVol = typeof data.minVolume === "number" && data.minVolume > 0 ? data.minVolume : 0.01;
        const step = typeof data.volumeStep === "number" && data.volumeStep > 0 ? data.volumeStep : 0.01;
        const price = Number(data.ask || data.bid || 0);
        const contractSize = Number(data.contractSize || 100);
        const leverage = Number(data.leverage || 500);
        const point = Number(data.point || 0.01);
        setPairSpecs((prev) => ({
          ...prev,
          [cleaned]: { minVolume: minVol, contractSize, price, leverage, point },
        }));
        setDetectedSpec({ symbol: cleaned, minVolume: minVol, volumeStep: step, loading: false });
        setPairDraftLot(String(minVol));
      } catch {
        setDetectedSpec(null);
      }
    },
    [preview, ownerAccess],
  );

  const persistPairConfig = useCallback(
    (nextCfg: Record<string, { lot: number; orders: number; enabled: boolean }>) => {
      setPairConfig(nextCfg);
      const nextLots: Record<string, number> = {};
      for (const [k, v] of Object.entries(nextCfg)) nextLots[k] = v.lot;
      setPairLots(nextLots);
      const keys = Object.keys(nextCfg);
      const enabledKeys = Object.entries(nextCfg).filter(([, v]) => v.enabled).map(([k]) => k);
      if (enabledKeys.length > 1) setAiAutoManage(true);
      if (keys[0]) updateSymbol(keys[0]);
      setMultiSymbols(keys.slice(1));
      try {
        window.localStorage.setItem(`cb-pair-cfg-v1:${user.id}`, JSON.stringify(nextCfg));
        window.localStorage.setItem(`cb-pair-lots-v1:${user.id}`, JSON.stringify(nextLots));
      } catch {}
      void saveTickwirePrefs({
        symbol: enabledKeys[0] || keys[0] || symbol,
        watchlist: enabledKeys.length > 0 ? enabledKeys : keys,
        pairLots: nextLots,
        pairConfig: nextCfg,
        aiAutoManage: enabledKeys.length > 1 ? true : aiAutoManage,
        maxLotSize: keys[0] ? nextCfg[keys[0]].lot : lotSize,
      });
    },
    [user.id, symbol, lotSize, aiAutoManage, saveTickwirePrefs],
  );

  const persistPairLots = useCallback(
    (next: Record<string, number>) => {
      setPairLots(next);
      const keys = Object.keys(next);
      if (keys[0]) updateSymbol(keys[0]);
      setMultiSymbols(keys.slice(1));
      try {
        window.localStorage.setItem(`cb-pair-lots-v1:${user.id}`, JSON.stringify(next));
      } catch {}
      void saveTickwirePrefs({
        symbol: keys[0] || symbol,
        watchlist: keys,
        pairLots: next,
        maxLotSize: keys[0] ? next[keys[0]] : lotSize,
      });
    },
    [user.id, symbol, lotSize, saveTickwirePrefs],
  );

  const previewRows = useMemo(() => {
    return Object.entries(pairConfig)
      .filter(([, cfg]) => cfg.enabled)
      .map(([sym, cfg]) => {
        const sp = pairSpecs[sym];
        const upper = sym.toUpperCase();
        const contractSize =
          sp?.contractSize ??
          (upper.startsWith("XAU") ? 100 : upper.startsWith("BTC") || upper.startsWith("ETH") || upper.startsWith("US") || upper.startsWith("NAS") ? 1 : 100_000);
        const price =
          sp?.price && sp.price > 0
            ? sp.price
            : upper.startsWith("XAU")
              ? 3600
              : upper.startsWith("BTC")
                ? 95000
                : upper.startsWith("US") || upper.startsWith("NAS")
                  ? 21000
                  : 1.08;
        const leverage = sp?.leverage && sp.leverage > 0 ? sp.leverage : 500;
        const slDist = upper.startsWith("XAU") ? 3.0 : upper.startsWith("BTC") ? 150 : upper.startsWith("US") || upper.startsWith("NAS") ? 25 : 0.0012;
        const tpDist = slDist * 2.5;
        const margin = (cfg.orders * cfg.lot * contractSize * price) / leverage;
        const estLoss = cfg.orders * cfg.lot * contractSize * slDist;
        const estWin = cfg.orders * cfg.lot * contractSize * tpDist;
        return { sym, lot: cfg.lot, orders: cfg.orders, margin, estLoss, estWin };
      });
  }, [pairConfig, pairSpecs]);

  const previewTotals = useMemo(
    () =>
      previewRows.reduce(
        (acc, r) => ({
          totalOrders: acc.totalOrders + r.orders,
          totalMargin: acc.totalMargin + r.margin,
          totalLoss: acc.totalLoss + r.estLoss,
          totalWin: acc.totalWin + r.estWin,
        }),
        { totalOrders: 0, totalMargin: 0, totalLoss: 0, totalWin: 0 },
      ),
    [previewRows],
  );

  async function triggerBot(kind: "session" | "stop") {
    if (preview) {
      setWorkerNotice("Layout preview. No action was sent.");
      return;
    }
    setWorkerBusy(true);
    setWorkerNotice("");
    try {
      if (tickwireReady) {
        const endpoint = kind === "session" ? "/owner/tickwire-engine/start" : "/owner/tickwire-engine/stop";
        const enabledEntries = Object.entries(pairConfig).filter(([, v]) => v.enabled);
        const activeConfig = enabledEntries.length > 0 ? pairConfig : { [symbol || "XAUUSD"]: { lot: Math.max(0.01, Number(lotDraft) || lotSize || 0.01), orders: 1, enabled: true } };
        const activePairs: Record<string, number> = {};
        for (const [k, v] of Object.entries(activeConfig)) activePairs[k] = v.lot;
        const pairKeys = Object.entries(activeConfig).filter(([, v]) => v.enabled).map(([k]) => k);
        const parsedLot = activePairs[pairKeys[0]] ?? Math.max(0.01, Number(lotDraft) || lotSize || 0.01);
        const parsedTarget = Math.max(0, Number(profitTargetInput) || 0);
        const parsedMaxRisk = Math.max(0, Number(maxTotalRiskUsd) || 0);
        const parsedMaxOpen = Math.max(1, Math.min(20, Math.round(Number(maxTotalOpenOrders) || 6)));
        const parsedCooldown = Math.max(1, Math.min(120, Math.round(Number(cooldownMinutes) || 5)));
        const parsedDailyLimit = Math.max(0, Number(dailyLossLimitUsd) || 0);
        const parsed1R = Math.max(0.4, Number(trailTrigger1R) || 1.0);
        const parsed2R = Math.max(parsed1R + 0.5, Number(trailTrigger2R) || 2.0);
        if (kind === "session") {
          const liveEquity = Number(displayedSnapshot?.equity ?? displayedSnapshot?.balance ?? 0);
          if (liveEquity > 0 && previewTotals.totalMargin > liveEquity * 0.9) {
            setWorkerNotice(`Blocked Start: estimated margin ($${previewTotals.totalMargin.toFixed(2)}) exceeds available equity ($${liveEquity.toFixed(2)}). Lower lot sizes or orders.`);
            return;
          }
          if (parsedMaxRisk > 0 && previewTotals.totalLoss > parsedMaxRisk * 1.05) {
            setWorkerNotice(`Blocked Start: estimated combined SL risk ($${previewTotals.totalLoss.toFixed(2)}) exceeds your Max Risk ($${parsedMaxRisk.toFixed(2)}).`);
            return;
          }
          if (parsedTarget > 0) setTargetLocked(true);
        }
        const r = await memberFetch(api(endpoint), {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(
            kind === "session"
              ? {
                  symbol: pairKeys[0] || symbol,
                  watchlist: pairKeys,
                  pairLots: activePairs,
                  pairConfig: activeConfig,
                  maxTotalOpenOrders: parsedMaxOpen,
                  maxTotalRiskUsd: parsedMaxRisk,
                  cooldownMinutes: parsedCooldown,
                  dailyLossLimitUsd: parsedDailyLimit,
                  aiAutoManage,
                  trailTrigger1R: parsed1R,
                  trailTrigger2R: parsed2R,
                  riskMode: riskProfile === "high" ? "HIGH_RISK_BASKET" : "LOW_RISK",
                  maxLotSize: parsedLot,
                  profitTargetUsd: parsedTarget,
                  timezone: homeTimezone,
                  trade24Hours,
                  enabledSessions,
                  windowsWorkerStoppedAck: true,
                }
              : {},
          ),
        });
        const v = await r.json();
        if (!r.ok) throw new Error(v.error || "Engine request was not confirmed.");
        if (v.session) {
          setTickwireEngine((prev) => (prev ? { ...prev, session: v.session } : prev));
        }
        setWorkerNotice(kind === "session" ? "Bot started on the live Render demo engine." : "Bot stopped.");
        await refreshTickwire();
        return;
      }
      const r = await memberFetch(api(`/owner/vps/${kind}`), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(
          kind === "session"
            ? {
                requestedLots: automaticSizing ? 1 : lotSize,
                confirmDemo: true,
                sessionAndNewsReviewed: true,
                repeatUntilStop: report?.repeatEnabled === true,
              }
            : {},
        ),
      });
      const v = await r.json();
      if (!r.ok) throw new Error(v.error || "Worker request was not confirmed.");
      if (kind === "session") {
        targetStopFired.current = false;
        const eq = workerOnline ? report?.snapshot?.equity : account.equity;
        setSessionStartEquity(typeof eq === "number" && Number.isFinite(eq) ? eq : null);
      } else {
        setSessionStartEquity(null);
      }
      setWorkerNotice(kind === "session" ? "" : "Stop requested. Existing positions are not closed.");
      await refreshWorker();
    } catch (err) {
      setWorkerNotice(
        tickwireReady && err instanceof Error
          ? err.message
          : "The request was not confirmed. Trading has not been enabled; please contact support.",
      );
      if (tickwireReady) await refreshTickwire();
      else await refreshWorker();
    } finally {
      setWorkerBusy(false);
    }
  }

  function handleBotToggle() {
    if (workerBusy || preview) return;
    if (botRunning) {
      void triggerBot("stop");
      return;
    }
    if (tickwireReady) {
      void triggerBot("session");
      return;
    }
    if (workerState?.startBlock) { setWorkerNotice("Trading is paused pending an account review. Please contact support."); return; }
    if (!canStartBot) {
      setWorkerNotice(memberBotNotice({online:workerOnline,unavailable:Boolean(workerFetchError),compatible:workerCompatible,armed:report?.localOrdersEnabled}));
      return;
    }
    if (!window.confirm(`Start this demo session after reviewing market/news conditions? ${report?.repeatEnabled ? 'New entries may repeat automatically, one position at a time, ONLY after verified closure.' : 'This mode pauses after its first entry.'} Risk budget: ${report?.demoRiskPercent ?? .25}% of equity per trade, not a guaranteed maximum loss during gaps/slippage. Stop prevents new entries, not closure of existing positions.`)) return;
    if (!automaticSizing && lotSize >= 0.1) {
      setRiskModalOpen(true);
      return;
    }
    void triggerBot("session");
  }

  const go = (next: "dashboard" | "plans" | "support" | "account") => {
    setSection(next);
    setMobileOpen(false);
    window.scrollTo({ top: 0, behavior: "auto" });
  };

  const displayedSnapshot = workerOnline ? report?.snapshot : (!w || account.accountNumber === w.account_number) && connected ? account : null;
  useEffect(() => {
    if (!tickwireEngine?.session?.running) {
      setScanCountdown(10);
      return;
    }
    const timer = window.setInterval(() => {
      setScanCountdown((prev) => (prev <= 1 ? 10 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [tickwireEngine?.session?.running]);
  const parsedProfitTarget = Number(profitTargetInput);
  const activeProfitTarget = Number.isFinite(parsedProfitTarget) && parsedProfitTarget > 0 ? parsedProfitTarget : 0;
  const sessionProfit =
    botRunning && sessionStartEquity !== null && displayedSnapshot && typeof displayedSnapshot.equity === "number"
      ? displayedSnapshot.equity - sessionStartEquity
      : null;

  useEffect(() => {
    if (!botRunning || activeProfitTarget <= 0 || sessionProfit === null || targetStopFired.current) return;
    if (sessionProfit >= activeProfitTarget) {
      targetStopFired.current = true;
      const entry = {
        id: `cert-${Date.now()}`,
        profit: sessionProfit,
        target: activeProfitTarget,
        symbol: w?.symbol || symbol,
        achievedAt: new Date().toISOString(),
      };
      setSavedCerts((prev) => {
        const next = [entry, ...prev].slice(0, 20);
        try { window.localStorage.setItem(`cb-certs-v1:${user.id}`, JSON.stringify(next)); } catch {}
        return next;
      });
      setTargetHitBanner(`Target $${activeProfitTarget.toFixed(2)} hit! Go check your Certificates.`);
      void triggerBot("stop");
    }
  }, [botRunning, activeProfitTarget, sessionProfit, w?.symbol, symbol, user.id]);
  const money = (value: number | null) =>
    isConnected && value !== null && Number.isFinite(value)
      ? `${value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${(workerOnline ? report?.snapshot?.currency : account.currency) ?? "USD"}`
      : "—";

  return (
    <div className="cw-shell cw-theme-red">
      {/* Clean Minimal Sidebar (4 items only — zero duplicates) */}
      <aside
        className={`cw-sidebar ${mobileOpen ? "cw-sidebar-open" : ""}`}
        aria-label="Workspace navigation"
      >
        <div className="cw-brand">
          <CBMark compact />
          <div>
            <strong className="whitespace-nowrap">COYN BOOSTER</strong>
          </div>
          <button
            className="cw-mobile-close"
            aria-label="Close navigation"
            onClick={() => setMobileOpen(false)}
          >
            <X size={20} />
          </button>
        </div>

        <p className="cw-nav-label">MENU</p>
        <nav aria-label="Main navigation">
          {ownerAccess && (
            <a
              href="/cb-control-10111-no-access"
              onClick={() => setMobileOpen(false)}
              className="flex min-h-[45px] items-center gap-[11px] rounded-lg border border-red-500/35 bg-red-950/35 px-[13px] py-[11px] text-left text-xs font-bold text-red-200 transition hover:border-red-500/60 hover:bg-red-950/55 hover:text-white"
            >
              <ShieldCheck size={17} className="text-red-400" />
              <span>Administration</span>
            </a>
          )}
          {navItems.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              aria-current={section === id ? "page" : undefined}
              onClick={() => go(id)}
              className={section === id ? "cw-nav-active" : ""}
            >
              <Icon size={17} />
              <span>{label}</span>
            </button>
          ))}
        </nav>

        <div className="cw-sidebar-bottom">
          <div className="cw-preview-card">
            <ShieldCheck size={16} />
            <strong>{isRealServer ? "Real Server Entered" : "Demo Protected"}</strong>
            <p>Trading involves risk. Availability depends on your account and service status.</p>
          </div>
        </div>
      </aside>

      {showAccountTypePicker && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="cb-account-type-title"
        >
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-red-500/40 bg-[#0d0d11] p-6 shadow-[0_24px_80px_rgba(0,0,0,0.85)]">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-widest text-red-400">Welcome to Coyn Booster</p>
              <h2 id="cb-account-type-title" className="mt-1 text-lg font-bold text-white">
                What are you trading on?
              </h2>
              <p className="mt-1 text-xs text-zinc-400">
                Choose your account type to configure your workspace automatically. You can still switch anytime inside the Bot panel.
              </p>
            </div>
            <div className="grid gap-3">
              <button
                type="button"
                onClick={() => {
                  setAccountProfile("personal");
                  setShowAccountTypePicker(false);
                  try { window.localStorage.setItem(`cb-account-profile-picked-v1:${user.id}`, "personal"); } catch {}
                }}
                className="rounded-2xl border border-white/15 bg-white/[0.03] p-4 text-left transition hover:border-red-500/70 hover:bg-red-950/25"
              >
                <span className="block text-sm font-bold text-white">Personal Account</span>
                <span className="mt-1 block text-xs text-zinc-400">
                  Trade your own broker account with your chosen lot size and profit target.
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setAccountProfile("prop");
                  setShowAccountTypePicker(false);
                  try { window.localStorage.setItem(`cb-account-profile-picked-v1:${user.id}`, "prop"); } catch {}
                }}
                className="rounded-2xl border border-white/15 bg-white/[0.03] p-4 text-left transition hover:border-red-500/70 hover:bg-red-950/25"
              >
                <span className="block text-sm font-bold text-white">Prop Firm Account</span>
                <span className="mt-1 block text-xs text-zinc-400">
                  Instant Funded or 2-Step Evaluation with daily and max drawdown protection.
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {mobileOpen && (
        <button
          className="cw-scrim"
          aria-label="Close navigation overlay"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Main Content */}
      <div className="cw-main pb-10">
        <header className="cw-topbar">
          <div className="cw-breadcrumb">
            <button
              className="cw-menu"
              aria-label="Open navigation"
              onClick={() => setMobileOpen(true)}
            >
              <Menu size={20} />
            </button>
            <strong className="whitespace-nowrap">COYN BOOSTER</strong>
          </div>

          <div className="cw-topbar-right">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-bold tracking-wide ${
                botRunning
                  ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-300 shadow-[0_0_16px_rgba(16,185,129,0.28)]"
                  : "border-red-500/40 bg-red-500/10 text-red-300"
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  botRunning ? "animate-pulse bg-emerald-400" : "bg-red-500"
                }`}
              />
              {botRunning ? "ONLINE" : "OFFLINE"}
            </span>
          </div>
        </header>

        <main className="mx-auto w-full max-w-lg px-4 pt-5 sm:px-6 sm:pt-7" id="workspace-content">
          {preview && (
            <div className="mb-4 flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-950/25 p-3 text-xs text-red-200">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
              <p>
                <strong>Layout preview</strong> — sign in to connect your live MT5 account and run Coyn Booster.
              </p>
            </div>
          )}

          {/* SINGLE-PAGE ALL-IN-ONE BOT SCREEN */}
          {section === "dashboard" && (
            <div className="space-y-4 cb-fade-in">
              {/* Brand & Connection Banner */}
              <section className="rounded-3xl border border-red-500/30 bg-gradient-to-b from-[#17090d] via-[#0e0d11] to-[#0a0a0d] p-5 shadow-[0_24px_70px_-32px_rgba(220,38,38,0.45)]">
                <div className="flex flex-col items-center text-center">
                  <h1 className="font-display text-xl font-black tracking-tight text-white">
                    COYN BOOSTER
                  </h1>
                  <p className="mt-0.5 text-xs text-zinc-400">
                    Your trading account
                  </p>
                </div>

                {/* Status Bar */}
                <div className="mt-4 flex items-center justify-between rounded-2xl border border-white/10 bg-black/55 px-4 py-3">
                  <div className="flex items-center gap-2">
                    <span
                      className={`h-2.5 w-2.5 rounded-full ${
                        isConnected
                          ? "bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.85)]"
                          : "bg-red-500"
                      }`}
                    />
                    <span className="text-xs font-extrabold tracking-wide text-white">
                      {workerOnline ? "ACCOUNT CONNECTED" : connected ? "ACCOUNT DATA AVAILABLE" : "CONNECTION UNAVAILABLE"}
                    </span>
                  </div>
                  <span className="font-mono text-[11px] text-zinc-400">
                    {isRealServer ? "Real" : "Demo"}
                  </span>
                </div>

                {(w || account.accountNumber) && !switchingAccount && <section aria-label="Trading account summary" className="mt-4 rounded-2xl border border-white/10 bg-[#101014] p-4 sm:p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="text-[10px] font-semibold uppercase tracking-widest text-zinc-500">Trading account</p>
                        <span className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10px] font-bold text-zinc-200">
                          {currencyBadge(displayedSnapshot?.currency)}
                        </span>
                      </div>
                      <p className="mt-1 text-sm font-semibold text-white">••••{(w?.account_number || account.accountNumber || '').slice(-4)}</p>
                      <p className="mt-1 break-words text-xs text-zinc-400">{w?.server || account.server}</p>
                    </div>
                    <button type="button" disabled={botRunning || workerBusy} className="shrink-0 rounded-lg border border-white/10 px-3 py-2 text-xs font-semibold text-zinc-300 transition hover:border-red-500/50 hover:text-white disabled:opacity-40" onClick={()=>{setPassword('');setSwitchingAccount(true);}}>Switch account</button>
                  </div>
                  <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-4 border-t border-white/[0.06] pt-4">
                    {[
                      ['Balance',money(displayedSnapshot?.balance ?? null)],
                      ['Equity',money(displayedSnapshot?.equity ?? null)],
                      ['Floating P&L',money(displayedSnapshot?.floatingProfit ?? null)],
                      ['Open trades',displayedSnapshot ? String(displayedSnapshot.positions.length) : '—'],
                    ].map(([label,value])=><div key={label} className="min-w-0"><dt className="text-[11px] text-zinc-500">{label}</dt><dd className="mt-1 break-words text-sm font-bold tabular-nums text-white sm:text-base">{value}</dd></div>)}
                  </dl>
                </section>}
                {/* Saved accounts do not repeatedly ask for broker credentials. */}
                {(!(w || account.accountNumber) || switchingAccount) && <form onSubmit={handlePasswordVerification} className="mt-4 space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <label className="grid gap-1 text-[11px] font-semibold text-zinc-300">
                      Broker
                      <select
                        value={broker}
                        onChange={(e) => updateBroker(e.target.value)}
                        className="h-11 rounded-xl border border-white/15 bg-black/80 px-3 text-sm text-white outline-none focus:border-red-500"
                      >
                        {BROKERS.map((b) => (
                          <option key={b} value={b}>
                            {b}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="grid gap-1 text-[11px] font-semibold text-zinc-300">
                      MT5 Login Number
                      <input
                        value={login}
                        required
                        pattern="[0-9]{1,20}"
                        onChange={(e) => setLogin(e.target.value)}
                        inputMode="numeric"
                        placeholder="e.g. 2709839"
                        autoComplete="off"
                        className="h-11 rounded-xl border border-white/15 bg-black/80 px-3 text-sm text-white outline-none focus:border-red-500"
                      />
                    </label>
                  </div>

                  <label className="grid gap-1 text-[11px] font-semibold text-zinc-300">
                    MT5 Password
                    <input
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                      disabled={!passwordReady || preview}
                      maxLength={128}
                      placeholder={passwordReady ? "Required for password verification" : "Account sign-in unavailable"}
                      autoComplete="new-password"
                      className="h-11 rounded-xl border border-white/15 bg-black/80 px-3 text-sm text-white outline-none focus:border-red-500"
                    />
                  </label>

                  <label className="grid gap-1 text-[11px] font-semibold text-zinc-300">
                    Server
                    <input
                      value={server}
                      required
                      minLength={2}
                      maxLength={128}
                      onChange={(e) => setServer(e.target.value)}
                      placeholder="e.g. Exness-MT5Trial10 or Exness-MT5Real"
                      autoComplete="off"
                      className="h-11 rounded-xl border border-white/15 bg-black/80 px-3 text-sm text-white outline-none focus:border-red-500"
                    />
                  </label>

                  {/* Symbol & Lot Size side by side */}
                  <div className="grid grid-cols-2 gap-3">
                    <label className="grid gap-1 text-[11px] font-semibold text-zinc-300">
                      Symbol (type or search)
                      <input
                        list="cb-symbols-datalist"
                        value={symbol}
                        disabled={botRunning}
                        onChange={(e) => updateSymbol(e.target.value)}
                        placeholder="e.g. XAUUSD, FX Vol 20, EURUSD"
                        className="h-11 rounded-xl border border-white/15 bg-black/80 px-3 text-sm font-semibold text-white outline-none focus:border-red-500 disabled:opacity-50"
                      />
                    </label>

                    <label className="grid gap-1 text-[11px] font-semibold text-zinc-300">
                      Lot Size
                      <select
                        value={String(lotSize)}
                        disabled={botRunning}
                        onChange={(e) => updateLot(Number(e.target.value))}
                        className="h-11 rounded-xl border border-white/15 bg-black/80 px-3 text-sm font-semibold text-white outline-none focus:border-red-500 disabled:opacity-50"
                      >
                        {LOT_SIZES.map((l) => (
                          <option key={l} value={String(l)}>
                            {l.toFixed(2)}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  {/* Broker & Prop Firm Quick Selector (Personal Brokers + Free-Trial Prop Firms) */}
                  <div className="space-y-2 rounded-xl border border-white/10 bg-black/50 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                        {accountProfile === "prop" ? "Choose Prop Firm (Free Trial Ready)" : "Choose Your Broker"}
                      </span>
                      <span className="text-[10px] text-zinc-500">Auto-loads servers</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {BROKER_DIRECTORY.filter((b) => b.category === accountProfile).map((b) => {
                        const active = selectedBrokerId === b.id;
                        return (
                          <button
                            key={b.id}
                            type="button"
                            onClick={() => {
                              setSelectedBrokerId(b.id);
                              if (b.servers[0]) setServer(b.servers[0]);
                            }}
                            className={`flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-bold transition ${
                              active
                                ? "border-red-500/70 bg-red-600/20 text-white"
                                : "border-white/10 bg-white/[0.03] text-zinc-300 hover:border-white/25"
                            }`}
                          >
                            <span className={`inline-flex h-4 w-4 items-center justify-center rounded text-[9px] font-black ${b.accentBg}`}>
                              {b.badge}
                            </span>
                            <span>{b.name}</span>
                            {b.freeTrial && (
                              <span className="rounded bg-emerald-500/20 px-1 text-[9px] text-emerald-300">Trial</span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                    {(() => {
                      const activeBroker = BROKER_DIRECTORY.find((b) => b.id === selectedBrokerId);
                      if (!activeBroker) return null;
                      return (
                        <div className="flex flex-wrap gap-1 pt-1">
                          {activeBroker.servers.map((srv) => (
                            <button
                              key={srv}
                              type="button"
                              onClick={() => setServer(srv)}
                              className={`rounded-md border px-2 py-0.5 font-mono text-[10px] transition ${
                                server === srv
                                  ? "border-red-500/60 bg-red-600/25 text-white"
                                  : "border-white/10 bg-black/60 text-zinc-400 hover:text-zinc-200"
                              }`}
                            >
                              {srv}
                            </button>
                          ))}
                        </div>
                      );
                    })()}
                  </div>

                  {/* Connect / Refresh Primary Button */}
                  <button
                    type="submit"
                    disabled={connectBusy || !passwordReady || preview}
                    className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-red-600 text-xs font-extrabold uppercase tracking-wider text-white shadow-[0_10px_28px_-10px_rgba(239,68,68,0.85)] transition hover:bg-red-500 disabled:opacity-50"
                  >
                    <RefreshCw className={`h-4 w-4 ${connectBusy ? "animate-spin" : ""}`} />
                    {connectBusy ? "Connecting..." : "Connect MT5 Account"}
                  </button>

                  {!passwordReady && (
                    <p role="status" className="text-xs text-zinc-400">
                      Direct cloud login for new third-party broker accounts is rolling out soon. Your saved demo bridge remains active.
                    </p>
                  )}
                  <details className="text-[11px] text-zinc-400"><summary>Password privacy &amp; account access</summary><p>Verification is private to your signed-in account. The app does not save your password or share it with other members. New accounts must be supported by the service. Verification alone does not activate trading.</p></details>
                  <button type="button" disabled={connectBusy || preview} onClick={() => void refreshSavedConnection()} className="cw-secondary cw-full">Refresh saved account</button>
                  {connectMsg && (
                    <p
                      role="status"
                      className="rounded-xl border border-white/10 bg-black/60 px-3 py-2 text-xs text-zinc-200"
                    >
                      {connectMsg}
                    </p>
                  )}
                  {switchingAccount && <button type="button" className="cw-secondary cw-full" onClick={()=>{setPassword('');setSwitchingAccount(false);setConnectMsg('');}}>Keep current account</button>}
                </form>}

                {/* COYN BOOSTER BOT: ON / OFF Card (Right on the same page!) */}
                <div
                  className={`mt-4 rounded-2xl border p-4 transition ${
                    botRunning
                      ? "relative overflow-hidden border-emerald-500/45 bg-emerald-950/15 shadow-[0_0_30px_-12px_rgba(16,185,129,0.45)]"
                      : "relative overflow-hidden border-red-500/35 bg-black/65"
                  }`}
                >
                  <RollingCoinBackdrop />
                  <div className="relative z-10 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <span className="relative flex h-4 w-4 shrink-0" aria-hidden="true">
                        <span
                          className={`relative inline-flex h-3.5 w-3.5 rounded-full ${
                            botRunning
                              ? "bg-emerald-400 shadow-[0_0_12px_rgba(52,211,153,0.9)]"
                              : "bg-red-500 shadow-[0_0_10px_rgba(239,68,68,0.8)]"
                          }`}
                        />
                      </span>
                      <div>
                        <p className="text-sm font-black tracking-wide text-white">
                          {botRunning ? (
                            <span className="text-emerald-400">ONLINE</span>
                          ) : (
                            <span className="text-red-400">OFFLINE</span>
                          )}
                        </p>
                        <p className="text-[11px] text-zinc-400">
                          {Object.keys(pairLots).length} pair{Object.keys(pairLots).length === 1 ? "" : "s"}
                          {" · "}
                          {riskProfile === "high" ? "High Risk" : "Low Risk"}
                          {" · "}
                          {trade24Hours ? "24 Hours" : `${enabledSessions.length} session${enabledSessions.length === 1 ? "" : "s"}`}
                        </p>
                      </div>
                    </div>
                    <span className="rounded-full border border-red-500/30 bg-red-950/40 px-2.5 py-0.5 text-[10px] font-semibold text-red-200">
                      {tickwireEngine?.executionMode === "hft_tick" ? "HFT · Sniper" : "Scalping · Sniper"}
                    </span>
                  </div>

                  {/* Trading Pairs: Search-only add (no chips row), Per-Pair ON/OFF + Lot + Orders + Broker Min Lot Detection */}
                  <div className="mt-4 space-y-2.5 rounded-2xl border border-white/10 bg-white/[0.03] p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-white">Trading Pairs</span>
                      <span className="text-[10px] text-zinc-400">
                        {botRunning ? "Locked while running" : "Search & add pairs below"}
                      </span>
                    </div>

                    {/* Search box + Lot + Orders + Add (NO pair chips row above) */}
                    {!botRunning && (
                      <div className="space-y-2">
                        <input
                          list="cb-symbols-datalist"
                          value={pairDraftSymbol}
                          onChange={(e) => setPairDraftSymbol(e.target.value)}
                          onBlur={() => {
                            if (pairDraftSymbol.trim().length >= 2) void detectBrokerMinLot(pairDraftSymbol);
                          }}
                          placeholder="Search symbol to add (e.g., XAUUSD, BTCUSD, USTEC, EURUSD)"
                          className="h-10 w-full rounded-xl border border-white/10 bg-black/75 px-3 text-xs font-semibold text-white outline-none focus:border-red-500/70"
                        />
                        <div className="flex flex-wrap items-center gap-2">
                          <label className="flex items-center gap-1.5 text-xs font-semibold text-zinc-300">
                            <span>Lot:</span>
                            <input
                              type="number"
                              min="0.001"
                              step="0.01"
                              value={pairDraftLot}
                              onChange={(e) => setPairDraftLot(e.target.value)}
                              className="h-9 w-20 rounded-lg border border-white/15 bg-black/80 px-2 text-xs font-bold text-white outline-none focus:border-red-500"
                            />
                          </label>
                          <label className="flex items-center gap-1.5 text-xs font-semibold text-zinc-300">
                            <span>Orders:</span>
                            <input
                              type="number"
                              min="1"
                              max="6"
                              step="1"
                              value={pairDraftOrders}
                              onChange={(e) => setPairDraftOrders(e.target.value)}
                              className="h-9 w-16 rounded-lg border border-white/15 bg-black/80 px-2 text-xs font-bold text-white outline-none focus:border-red-500"
                            />
                          </label>
                          {detectedSpec && (
                            <span className="text-[10px] text-emerald-300">
                              {detectedSpec.loading
                                ? `Checking ${detectedSpec.symbol}...`
                                : `Min lot: ${detectedSpec.minVolume}`}
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          disabled={!pairDraftSymbol.trim()}
                          onClick={() => {
                            const sym = pairDraftSymbol.trim();
                            if (!sym) return;
                            const rawLot = Number(pairDraftLot);
                            const minAllowed = detectedSpec && detectedSpec.symbol === sym ? detectedSpec.minVolume : 0.001;
                            const finalLot = Number((Number.isFinite(rawLot) && rawLot >= minAllowed ? rawLot : Math.max(0.01, minAllowed)).toFixed(4));
                            const finalOrders = Math.max(1, Math.min(6, Math.round(Number(pairDraftOrders) || 1)));
                            persistPairConfig({ ...pairConfig, [sym]: { lot: finalLot, orders: finalOrders, enabled: true } });
                            void detectBrokerMinLot(sym);
                            setPairDraftSymbol("");
                            setPairDraftOrders("1");
                            setDetectedSpec(null);
                          }}
                          className="h-9 w-full rounded-xl border border-white/15 bg-white/[0.06] text-xs font-bold text-white transition hover:border-red-500/60 hover:bg-red-600/20 disabled:opacity-40"
                        >
                          Add Pair
                        </button>
                      </div>
                    )}

                    {/* Per-Pair Settings List: ON/OFF, Symbol, Lot, Orders, Remove */}
                    <div className="space-y-1.5 pt-1">
                      {Object.entries(pairConfig).map(([pairName, cfg]) => (
                        <div
                          key={pairName}
                          className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 ${
                            cfg.enabled ? "border-white/10 bg-black/70" : "border-white/5 bg-black/35 opacity-60"
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              disabled={botRunning}
                              checked={cfg.enabled}
                              onChange={(e) =>
                                persistPairConfig({ ...pairConfig, [pairName]: { ...cfg, enabled: e.target.checked } })
                              }
                              className="accent-red-500"
                              aria-label={`Toggle ${pairName}`}
                            />
                            <span className="text-xs font-extrabold text-white">{pairName}</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <label className="flex items-center gap-1 text-[11px] text-zinc-400">
                              <span>Lot</span>
                              <input
                                type="number"
                                min="0.001"
                                step="0.01"
                                disabled={botRunning}
                                value={cfg.lot}
                                onChange={(e) => {
                                  const v = Number(e.target.value);
                                  if (Number.isFinite(v) && v >= 0.001) {
                                    persistPairConfig({ ...pairConfig, [pairName]: { ...cfg, lot: Number(v.toFixed(4)) } });
                                  }
                                }}
                                className="h-7 w-16 rounded-lg border border-white/15 bg-black px-1.5 text-xs font-bold text-white outline-none focus:border-red-500 disabled:opacity-60"
                              />
                            </label>
                            <label className="flex items-center gap-1 text-[11px] text-zinc-400">
                              <span>Ord</span>
                              <input
                                type="number"
                                min="1"
                                max="6"
                                step="1"
                                disabled={botRunning}
                                value={cfg.orders}
                                onChange={(e) => {
                                  const v = Math.max(1, Math.min(6, Math.round(Number(e.target.value) || 1)));
                                  persistPairConfig({ ...pairConfig, [pairName]: { ...cfg, orders: v } });
                                }}
                                className="h-7 w-12 rounded-lg border border-white/15 bg-black px-1.5 text-xs font-bold text-white outline-none focus:border-red-500 disabled:opacity-60"
                              />
                            </label>
                            {!botRunning && Object.keys(pairConfig).length > 1 && (
                              <button
                                type="button"
                                aria-label={`Remove ${pairName}`}
                                onClick={() => {
                                  const next = { ...pairConfig };
                                  delete next[pairName];
                                  persistPairConfig(next);
                                }}
                                className="px-1 text-sm font-bold text-red-400 hover:text-red-300"
                              >
                                ×
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Global Risk & Cooldown Limits + AI Auto Manage + R-Trail Triggers */}
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <label className="grid gap-1 text-[10px] font-semibold text-zinc-400">
                        <span>Max Total Open Orders</span>
                        <input
                          type="number"
                          min="1"
                          max="20"
                          disabled={botRunning}
                          value={maxTotalOpenOrders}
                          onChange={(e) => setMaxTotalOpenOrders(e.target.value)}
                          onBlur={() => void saveTickwirePrefs({ maxTotalOpenOrders: Math.max(1, Math.round(Number(maxTotalOpenOrders) || 6)) })}
                          className="h-8 rounded-lg border border-white/15 bg-black/80 px-2 text-xs text-white outline-none focus:border-red-500 disabled:opacity-50"
                        />
                      </label>
                      <label className="grid gap-1 text-[10px] font-semibold text-zinc-400">
                        <span>Basket Cap Risk ({currencyBadge(displayedSnapshot?.currency)})</span>
                        <input
                          type="number"
                          min="0"
                          step="1"
                          disabled={botRunning}
                          value={maxTotalRiskUsd}
                          onChange={(e) => setMaxTotalRiskUsd(e.target.value)}
                          onBlur={() => void saveTickwirePrefs({ maxTotalRiskUsd: Math.max(0, Number(maxTotalRiskUsd) || 0) })}
                          className="h-8 rounded-lg border border-white/15 bg-black/80 px-2 text-xs text-white outline-none focus:border-red-500 disabled:opacity-50"
                        />
                      </label>
                      <label className="grid gap-1 text-[10px] font-semibold text-zinc-400">
                        <span>Loss Cooldown (min)</span>
                        <input
                          type="number"
                          min="1"
                          max="120"
                          disabled={botRunning}
                          value={cooldownMinutes}
                          onChange={(e) => setCooldownMinutes(e.target.value)}
                          onBlur={() => void saveTickwirePrefs({ cooldownMinutes: Math.max(1, Math.round(Number(cooldownMinutes) || 5)) })}
                          className="h-8 rounded-lg border border-white/15 bg-black/80 px-2 text-xs text-white outline-none focus:border-red-500 disabled:opacity-50"
                        />
                      </label>
                      <label className="grid gap-1 text-[10px] font-semibold text-zinc-400">
                        <span>Daily Loss Limit ({currencyBadge(displayedSnapshot?.currency)})</span>
                        <input
                          type="number"
                          min="0"
                          step="1"
                          disabled={botRunning}
                          value={dailyLossLimitUsd}
                          onChange={(e) => setDailyLossLimitUsd(e.target.value)}
                          onBlur={() => void saveTickwirePrefs({ dailyLossLimitUsd: Math.max(0, Number(dailyLossLimitUsd) || 0) })}
                          className="h-8 rounded-lg border border-white/15 bg-black/80 px-2 text-xs text-white outline-none focus:border-red-500 disabled:opacity-50"
                        />
                      </label>
                    </div>

                    {/* AI Auto Manage ON/OFF + Editable +1R / +2R Trail Triggers */}
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-black/55 px-3 py-2">
                      <div>
                        <p className="text-[11px] font-bold text-white">AI Auto Manage</p>
                        <p className="text-[10px] text-zinc-400">
                          May skip/reduce on high spread; hard cap &amp; SL stay ON even if OFF.
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={botRunning}
                        onClick={() => {
                          const next = !aiAutoManage;
                          setAiAutoManage(next);
                          void saveTickwirePrefs({ aiAutoManage: next });
                        }}
                        className={`rounded-full border px-3 py-1 text-[11px] font-bold transition disabled:opacity-50 ${
                          aiAutoManage
                            ? "border-emerald-500/50 bg-emerald-500/20 text-emerald-200"
                            : "border-white/15 bg-black/60 text-zinc-400"
                        }`}
                      >
                        {aiAutoManage ? "ON" : "OFF"}
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <label className="grid gap-1 text-[10px] font-semibold text-zinc-400">
                        <span>Trail Breakeven (+R)</span>
                        <input
                          type="number"
                          min="0.5"
                          max="3"
                          step="0.1"
                          disabled={botRunning}
                          value={trailTrigger1R}
                          onChange={(e) => setTrailTrigger1R(e.target.value)}
                          onBlur={() => void saveTickwirePrefs({ trailTrigger1R: Math.max(0.5, Number(trailTrigger1R) || 1.0) })}
                          className="h-8 rounded-lg border border-white/15 bg-black/80 px-2 text-xs text-white outline-none focus:border-red-500 disabled:opacity-50"
                        />
                      </label>
                      <label className="grid gap-1 text-[10px] font-semibold text-zinc-400">
                        <span>Trail Lock +1R (+R)</span>
                        <input
                          type="number"
                          min="1.2"
                          max="6"
                          step="0.1"
                          disabled={botRunning}
                          value={trailTrigger2R}
                          onChange={(e) => setTrailTrigger2R(e.target.value)}
                          onBlur={() => void saveTickwirePrefs({ trailTrigger2R: Math.max(1.2, Number(trailTrigger2R) || 2.0) })}
                          className="h-8 rounded-lg border border-white/15 bg-black/80 px-2 text-xs text-white outline-none focus:border-red-500 disabled:opacity-50"
                        />
                      </label>
                    </div>

                    {/* Pre-Start Margin / Loss / Win Preview */}
                    {previewRows.length > 0 && (
                      <div className="space-y-1.5 rounded-xl border border-white/10 bg-black/65 p-2.5 text-[11px]">
                        <div className="flex items-center justify-between font-bold text-zinc-200">
                          <span>Pre-Start Risk &amp; Margin Preview</span>
                          <span className="font-mono text-[10px] text-zinc-400">{previewTotals.totalOrders} ord total</span>
                        </div>
                        {previewRows.map((r) => (
                          <div key={r.sym} className="flex items-center justify-between font-mono text-[10px] text-zinc-300">
                            <span>{r.sym} ({r.orders}×{r.lot})</span>
                            <span>
                              Mgn ${r.margin.toFixed(1)} · <span className="text-red-300">-${r.estLoss.toFixed(1)}</span> /{" "}
                              <span className="text-emerald-300">+${r.estWin.toFixed(1)}</span>
                            </span>
                          </div>
                        ))}
                        <div className="flex items-center justify-between border-t border-white/10 pt-1 font-mono text-[11px] font-bold">
                          <span className="text-white">Total</span>
                          <span>
                            Mgn ${previewTotals.totalMargin.toFixed(2)} ·{" "}
                            <span className="text-red-300">-${previewTotals.totalLoss.toFixed(2)}</span> /{" "}
                            <span className="text-emerald-300">+${previewTotals.totalWin.toFixed(2)}</span>
                          </span>
                        </div>
                        <p className="text-[10px] text-zinc-500">
                          Spread and slippage can make actual loss larger than estimated.
                        </p>
                      </div>
                    )}

                    <datalist id="cb-symbols-datalist">
                      {["XAUUSD", "BTCUSD", "USTEC", "EURUSD", ...SEARCHABLE_SYMBOLS.map((s) => s.symbol)].map((s) => (
                        <option key={s} value={s} />
                      ))}
                    </datalist>
                  </div>

                  {/* Account Mode & Risk Profile */}
                  <div className="mt-3 grid grid-cols-2 gap-1.5 rounded-xl border border-white/10 bg-black/60 p-1">
                    <button
                      type="button"
                      disabled={botRunning}
                      onClick={() => setAccountProfile("personal")}
                      className={`h-9 rounded-lg text-xs font-bold transition ${
                        accountProfile === "personal" ? "bg-red-600 text-white shadow-sm" : "text-zinc-400 hover:text-white"
                      }`}
                    >
                      Personal Account
                    </button>
                    <button
                      type="button"
                      disabled={botRunning}
                      onClick={() => setAccountProfile("prop")}
                      className={`h-9 rounded-lg text-xs font-bold transition ${
                        accountProfile === "prop" ? "bg-red-600 text-white shadow-sm" : "text-zinc-400 hover:text-white"
                      }`}
                    >
                      Prop Firm Mode
                    </button>
                  </div>

                  {accountProfile === "prop" && (
                    <div className="mt-3 space-y-2.5 rounded-2xl border border-white/10 bg-white/[0.03] p-3.5">
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          disabled={botRunning}
                          onClick={() => setPropFormat("instant")}
                          className={`h-8 rounded-lg border text-[11px] font-semibold transition ${
                            propFormat === "instant"
                              ? "border-red-500/60 bg-red-500/15 text-white"
                              : "border-white/10 bg-black/40 text-zinc-400 hover:text-white"
                          }`}
                        >
                          Instant Funded
                        </button>
                        <button
                          type="button"
                          disabled={botRunning}
                          onClick={() => setPropFormat("two_step")}
                          className={`h-8 rounded-lg border text-[11px] font-semibold transition ${
                            propFormat === "two_step"
                              ? "border-red-500/60 bg-red-500/15 text-white"
                              : "border-white/10 bg-black/40 text-zinc-400 hover:text-white"
                          }`}
                        >
                          2-Step Evaluation
                        </button>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <label className="grid gap-1 text-[10px] font-semibold text-zinc-400">
                          Daily Drawdown (%)
                          <input
                            type="number"
                            min="1"
                            max="20"
                            step="0.5"
                            disabled={botRunning}
                            value={dailyDrawdownPct}
                            onChange={(e) => setDailyDrawdownPct(e.target.value)}
                            className="h-9 rounded-lg border border-white/15 bg-black/80 px-2.5 text-xs text-white outline-none focus:border-red-500"
                          />
                        </label>
                        <label className="grid gap-1 text-[10px] font-semibold text-zinc-400">
                          Max Drawdown (%)
                          <input
                            type="number"
                            min="2"
                            max="30"
                            step="0.5"
                            disabled={botRunning}
                            value={maxDrawdownPct}
                            onChange={(e) => setMaxDrawdownPct(e.target.value)}
                            className="h-9 rounded-lg border border-white/15 bg-black/80 px-2.5 text-xs text-white outline-none focus:border-red-500"
                          />
                        </label>
                      </div>
                    </div>
                  )}

                  <div className="mt-3 grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      disabled={botRunning}
                      onClick={() => {
                        setRiskProfile("low");
                        try { window.localStorage.setItem(`cb-risk-v1:${user.id}`, "low"); } catch {}
                        void saveTickwirePrefs({ riskMode: "LOW_RISK" });
                      }}
                      className={`rounded-2xl border px-3.5 py-3 text-left transition ${
                        riskProfile === "low"
                          ? "border-red-500/80 bg-gradient-to-br from-red-600/20 to-red-950/30 text-white shadow-[0_0_20px_rgba(239,68,68,0.22)]"
                          : "border-white/10 bg-white/[0.02] text-zinc-400 hover:border-white/25 hover:text-zinc-200"
                      }`}
                    >
                      <span className="block text-xs font-bold">Low Risk</span>
                      <span className="mt-0.5 block text-[10px] opacity-75">Steady · Capital protection</span>
                    </button>
                    <button
                      type="button"
                      disabled={botRunning}
                      onClick={() => {
                        setRiskProfile("high");
                        try { window.localStorage.setItem(`cb-risk-v1:${user.id}`, "high"); } catch {}
                        void saveTickwirePrefs({ riskMode: "HIGH_RISK_BASKET" });
                      }}
                      className={`rounded-2xl border px-3.5 py-3 text-left transition ${
                        riskProfile === "high"
                          ? "border-red-500/80 bg-gradient-to-br from-red-600/20 to-red-950/30 text-white shadow-[0_0_20px_rgba(239,68,68,0.22)]"
                          : "border-white/10 bg-white/[0.02] text-zinc-400 hover:border-white/25 hover:text-zinc-200"
                      }`}
                    >
                      <span className="block text-xs font-bold">High Risk</span>
                      <span className="mt-0.5 block text-[10px] opacity-75">Aggressive · Faster growth</span>
                    </button>
                  </div>

                  {/* Profit Target — locks once set or while bot is running */}
                  <div className="mt-3 space-y-2.5 rounded-2xl border border-white/10 bg-white/[0.03] p-3.5">
                    <div className="flex items-end gap-2.5">
                      <label className="grid flex-1 gap-1 text-[11px] font-semibold text-zinc-300">
                        <span className="flex items-center justify-between gap-2">
                          <span>Your Profit Target ({currencyBadge(displayedSnapshot?.currency)})</span>
                          {(botRunning || targetLocked) && Number(profitTargetInput) > 0 && (
                            <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[9px] font-bold text-emerald-300">
                              LOCKED
                            </span>
                          )}
                        </span>
                        <input
                          type="number"
                          min="0"
                          step="1"
                          disabled={botRunning || targetLocked}
                          value={profitTargetInput}
                          onChange={(e) => {
                            setProfitTargetInput(e.target.value);
                            try { window.localStorage.setItem(`cb-target-v1:${user.id}`, e.target.value); } catch {}
                          }}
                          placeholder="Set your goal (0 = off)"
                          className="h-10 rounded-xl border border-white/10 bg-black/70 px-3 text-sm font-semibold text-white outline-none focus:border-red-500/70 disabled:opacity-55"
                        />
                      </label>
                      {!botRunning && (
                        <button
                          type="button"
                          onClick={() => {
                            if (targetLocked) {
                              setTargetLocked(false);
                            } else {
                              const parsed = Math.max(0, Number(profitTargetInput) || 0);
                              const rounded = Math.round(parsed * 100) / 100;
                              setProfitTargetInput(String(rounded));
                              try { window.localStorage.setItem(`cb-target-v1:${user.id}`, String(rounded)); } catch {}
                              void saveTickwirePrefs({ profitTargetUsd: rounded });
                              setTargetLocked(true);
                            }
                          }}
                          className={`h-10 shrink-0 rounded-xl border px-3.5 text-xs font-extrabold transition ${
                            targetLocked
                              ? "border-white/15 bg-white/[0.04] text-zinc-200 hover:border-red-500/50"
                              : "border-red-500/60 bg-red-600 text-white hover:bg-red-500"
                          }`}
                        >
                          {targetLocked ? "Edit" : "Set & Lock"}
                        </button>
                      )}
                    </div>
                    <p className="text-[11px] text-zinc-400">
                      {botRunning
                        ? "Target is locked for this session. Auto-flattens, stops, and issues a verified certificate only when reached."
                        : "Set your profit target and tap Set & Lock. Once the bot starts, the target stays locked until you stop."}
                    </p>
                  </div>

                  {/* Trading Hours & Home Timezone (BabyPips Sessions) */}
                  <div className="mt-3 space-y-2.5 rounded-2xl border border-white/10 bg-white/[0.03] p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                        Trading Hours (BabyPips)
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            const next = !trade24Hours;
                            setTrade24Hours(next);
                            try { window.localStorage.setItem(`cb-24h-v1:${user.id}`, next ? "1" : "0"); } catch {}
                            void saveTickwirePrefs({ trade24Hours: next });
                          }}
                          className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold transition ${
                            trade24Hours
                              ? "border-emerald-500/60 bg-emerald-500/20 text-emerald-200"
                              : "border-white/15 bg-black/50 text-zinc-300 hover:border-white/30"
                          }`}
                        >
                          24 Hours: {trade24Hours ? "ON" : "OFF"}
                        </button>
                      </div>
                    </div>
                    <select
                      aria-label="Home Timezone"
                      value={homeTimezone}
                      onChange={(e) => {
                        const tz = e.target.value;
                        setHomeTimezone(tz);
                        try { window.localStorage.setItem(`cb-tz-v1:${user.id}`, tz); } catch {}
                        void saveTickwirePrefs({ timezone: tz });
                      }}
                      className="h-9 w-full rounded-xl border border-white/10 bg-black/70 px-3 text-xs font-medium text-zinc-200 outline-none focus:border-red-500/70"
                    >
                      {HOME_TIMEZONES.map((tz) => (
                        <option key={tz.id} value={tz.id}>
                          Timezone: {tz.label}
                        </option>
                      ))}
                    </select>
                    <div className={`grid grid-cols-2 gap-2 ${trade24Hours ? "opacity-55" : ""}`}>
                      {BABYPIPS_DISPLAY_SESSIONS.map((s) => {
                        const on = enabledSessions.includes(s.id);
                        return (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => {
                              const next = on
                                ? enabledSessions.filter((id) => id !== s.id)
                                : [...enabledSessions, s.id];
                              setTrade24Hours(false);
                              setEnabledSessions(next);
                              try {
                                window.localStorage.setItem(`cb-24h-v1:${user.id}`, "0");
                                window.localStorage.setItem(`cb-sessions-v1:${user.id}`, JSON.stringify(next));
                              } catch {}
                              void saveTickwirePrefs({ trade24Hours: false, enabledSessions: next });
                            }}
                            className={`rounded-xl border px-2.5 py-2 text-left transition ${
                              on && !trade24Hours
                                ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-100"
                                : "border-white/10 bg-black/50 text-zinc-400 hover:border-white/25"
                            }`}
                          >
                            <div className="flex items-center justify-between text-[11px] font-bold">
                              <span>{s.label}</span>
                              <span>{trade24Hours ? "24H" : on ? "ON" : "OFF"}</span>
                            </div>
                            <p className="mt-0.5 text-[10px] opacity-80">
                              {formatBabyPipsSessionHours(s, homeTimezone)}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="mt-3 flex items-center justify-between rounded-xl border border-white/10 bg-black/40 px-3.5 py-2.5 text-xs" role="status">
                    <span className="font-semibold text-zinc-300">Trailing Protection</span>
                    <strong className={botRunning && tickwireReady ? "text-emerald-300" : "text-zinc-200"}>
                      {tickwireReady
                        ? botRunning
                          ? (tickwireEngine?.events || []).some((e) => e.eventType === "TRAIL_SL_UPDATED")
                            ? "Active · Profit Locked"
                            : "Active · Currency Trail"
                          : "Standby"
                        : !workerOnline
                          ? "Standby"
                          : ({
                              LOCKED: "Stop locked beyond entry",
                              WATCHING: "Watching profit",
                              READY: "Ready",
                              REJECTED: "Update rejected",
                              STALE: "Quote stale",
                              DISARMED: "Disabled",
                              UNVERIFIED: "Check terminal",
                              UNAVAILABLE: "Check connection",
                            } as Record<string, string>)[report?.trailStatus ?? ""] ?? "Standby"}
                    </strong>
                  </div>
                  {botRunning && activeProfitTarget > 0 && sessionProfit !== null && (
                    <p className="mt-2 font-mono text-[11px] font-semibold text-emerald-300">
                      Target progress: {sessionProfit >= 0 ? "+" : ""}${sessionProfit.toFixed(2)} / ${activeProfitTarget.toFixed(2)}
                    </p>
                  )}
                  {targetHitBanner && (
                    <button
                      type="button"
                      onClick={() => {
                        setTargetHitBanner("");
                        go("account");
                      }}
                      className="mt-3 flex w-full items-center justify-between rounded-xl border border-emerald-500/50 bg-emerald-600/20 px-3.5 py-2.5 text-left text-xs font-bold text-emerald-100 transition hover:bg-emerald-600/30"
                    >
                      <span>{targetHitBanner}</span>
                      <span>View →</span>
                    </button>
                  )}
                  {/* Live Scanning & Execution Countdown Panel */}
                  <div className="mt-3 rounded-xl border border-white/10 bg-black/55 p-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-zinc-200">
                        {botRunning
                          ? (displayedSnapshot?.positions?.length ?? 0) > 0
                            ? `Managing ${displayedSnapshot?.positions?.length} Open Trade${(displayedSnapshot?.positions?.length ?? 0) === 1 ? "" : "s"}`
                            : `Scanning ${[symbol, ...(multiSymbolMode ? multiSymbols : [])].filter(Boolean).join(" · ")}`
                          : "Bot Stopped"}
                      </span>
                      {botRunning && (
                        <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-300">
                          Next scan in {scanCountdown}s
                        </span>
                      )}
                    </div>
                    <p role="status" className="mt-1.5 text-[11px] leading-relaxed text-zinc-300">
                      {workerNotice ||
                        (tickwireReady
                          ? tickwireEngine?.session?.running
                            ? tickwireEngine.session.lastSignalSummary || "Scanning 16 Playbook strategies for 4+ confluence..."
                            : "Bot stopped. Tap Start Bot when ready."
                          : memberBotNotice({running:botRunning,unavailable:Boolean(workerFetchError),online:workerOnline,blocked:Boolean(workerState?.startBlock),compatible:workerCompatible,armed:report?.localOrdersEnabled,sessionState:workerState?.scanSession?.state,positionOpen:Boolean(workerState?.scanSession?.active_entry)}))}
                    </p>
                  </div>

                  {/* Clear Bot Started / Bot Stopped Controls */}
                  <div className="mt-3 grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      className={`h-11 rounded-xl text-sm font-extrabold transition ${
                        botRunning
                          ? "border border-emerald-500/60 bg-emerald-600/25 text-emerald-200"
                          : "cw-primary"
                      }`}
                      disabled={workerBusy || preview || botRunning}
                      onClick={handleBotToggle}
                    >
                      {workerBusy && !botRunning ? "Starting..." : botRunning ? "Bot Started ✓" : "Start Bot"}
                    </button>
                    <button
                      type="button"
                      className={`h-11 rounded-xl text-sm font-extrabold transition ${
                        botRunning
                          ? "border border-red-500/60 bg-red-600/20 text-red-100 hover:bg-red-600/35"
                          : "cw-secondary opacity-65"
                      }`}
                      disabled={workerBusy || preview || (tickwireReady ? !botRunning : !w)}
                      onClick={() => void triggerBot("stop")}
                    >
                      {workerBusy && botRunning ? "Stopping..." : botRunning ? "Stop Bot" : "Bot Stopped"}
                    </button>
                  </div>

                  {/* Close All Trades Emergency / Manual Action */}
                  {tickwireReady && (
                    <button
                      type="button"
                      disabled={closeAllBusy || preview}
                      onClick={async () => {
                        if (preview) return;
                        setCloseAllBusy(true);
                        try {
                          const r = await memberFetch(api("/owner/tickwire-engine/close-all"), { method: "POST" });
                          const d = await r.json().catch(() => ({}));
                          setWorkerNotice(d.message || "Close all trades command sent.");
                          void refreshTickwire();
                        } finally {
                          setCloseAllBusy(false);
                        }
                      }}
                      className="mt-2 h-9 w-full rounded-xl border border-amber-500/45 bg-amber-500/15 text-xs font-extrabold uppercase tracking-wider text-amber-200 transition hover:bg-amber-500/25 disabled:opacity-50"
                    >
                      {closeAllBusy ? "Closing All Trades..." : "Close All Trades"}
                    </button>
                  )}

                  {/* Quick Trading Logs & HD Profit Goal Certificate Bar */}
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setShowTradeLogs((v) => !v)}
                      className={`h-9 rounded-xl border text-xs font-bold transition ${
                        showTradeLogs
                          ? "border-red-500/60 bg-red-600/20 text-white"
                          : "border-white/10 bg-white/[0.03] text-zinc-300 hover:border-white/25"
                      }`}
                    >
                      {showTradeLogs ? "Hide Trading Logs" : "Trading Logs"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowCertGallery((v) => !v)}
                      className={`h-9 rounded-xl border text-xs font-bold transition ${
                        showCertGallery
                          ? "border-amber-500/65 bg-amber-500/20 text-amber-100"
                          : "border-amber-500/35 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20"
                      }`}
                    >
                      Certificates ({(tickwireEngine?.certificates || []).length})
                    </button>
                  </div>

                  {showCertGallery && (
                    <div className="mt-3 space-y-2 rounded-xl border border-amber-500/25 bg-black/75 p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-amber-200">
                          Verified Target Certificates
                        </span>
                        <span className="text-[10px] text-zinc-400">
                          Stored 5 days (permanent for Admin)
                        </span>
                      </div>
                      {(tickwireEngine?.certificates || []).length > 0 ? (
                        <div className="flex gap-2.5 overflow-x-auto pb-1">
                          {(tickwireEngine?.certificates || []).map((c) => (
                            <div
                              key={c.id}
                              className="min-w-[210px] shrink-0 rounded-xl border border-amber-500/30 bg-gradient-to-b from-red-950/40 to-black/90 p-3 text-xs"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-bold text-amber-200">{c.symbol}</span>
                                <span className="font-mono text-[10px] text-zinc-400">
                                  {new Date(c.createdAt).toLocaleDateString()}
                                </span>
                              </div>
                              <p className="mt-1.5 font-mono text-base font-black text-emerald-300">
                                +{c.currency} {c.profitMade.toFixed(2)}
                              </p>
                              <p className="mt-0.5 text-[10px] text-zinc-300">
                                From {c.currency} {c.startingBalance.toFixed(2)} → {c.currency} {c.endingBalance.toFixed(2)}
                              </p>
                              <p className="text-[10px] text-zinc-400">
                                Target {c.currency} {c.targetAmount.toFixed(2)} · {c.wins}W / {c.losses}L
                              </p>
                              <button
                                type="button"
                                onClick={() =>
                                  setCertModal({
                                    profit: c.profitMade,
                                    target: c.targetAmount,
                                    startingBalance: c.startingBalance,
                                    endingBalance: c.endingBalance,
                                    wins: c.wins,
                                    losses: c.losses,
                                    isPreview: false,
                                    achievedAt: c.createdAt,
                                  })
                                }
                                className="mt-2 h-8 w-full rounded-lg bg-amber-500/20 text-[11px] font-bold text-amber-100 hover:bg-amber-500/30"
                              >
                                View / Download HD
                              </button>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="py-2 text-center text-[11px] text-zinc-400">
                          No target hit yet. Set your Profit Target above and let the bot reach it — your verified downloadable HD certificate will appear here automatically.
                        </p>
                      )}
                    </div>
                  )}

                  {showTradeLogs && (
                    <div className="mt-3 space-y-2.5 rounded-xl border border-white/10 bg-black/75 p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                          Session Activity
                        </span>
                        <button
                          type="button"
                          disabled={resetBusy || preview}
                          onClick={async () => {
                            if (preview) return;
                            setResetBusy(true);
                            try {
                              const r = await memberFetch(api("/owner/tickwire-engine/reset-stats"), {
                                method: "POST",
                              });
                              if (r.ok) {
                                setTickwireEngine((prev) =>
                                  prev
                                    ? {
                                        ...prev,
                                        events: [],
                                        certificates: [],
                                        tradeSummary: { totalTrades: 0, buys: 0, sells: 0, wins: 0, losses: 0, winRatePct: 0 },
                                      }
                                    : prev,
                                );
                                setWorkerNotice("Stats, logs, and old certificates cleared to zero.");
                                void refreshTickwire();
                              } else {
                                setWorkerNotice("Could not reset stats right now. Please try again.");
                              }
                            } finally {
                              setResetBusy(false);
                            }
                          }}
                          className="rounded-lg border border-white/15 bg-white/[0.04] px-2.5 py-1 text-[10px] font-bold text-zinc-300 transition hover:border-red-500/50 hover:text-white disabled:opacity-50"
                        >
                          {resetBusy ? "Resetting..." : "Reset Stats"}
                        </button>
                      </div>
                      <div className="grid grid-cols-4 gap-1.5 text-center">
                        <div className="rounded-lg border border-white/10 bg-white/[0.03] p-2">
                          <p className="text-[10px] text-zinc-400">Trades</p>
                          <p className="font-mono text-xs font-bold text-white">{tickwireEngine?.tradeSummary?.totalTrades ?? 0}</p>
                        </div>
                        <div className="rounded-lg border border-white/10 bg-white/[0.03] p-2">
                          <p className="text-[10px] text-zinc-400">Buys / Sells</p>
                          <p className="font-mono text-xs font-bold text-zinc-200">
                            {tickwireEngine?.tradeSummary?.buys ?? 0} / {tickwireEngine?.tradeSummary?.sells ?? 0}
                          </p>
                        </div>
                        <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/10 p-2">
                          <p className="text-[10px] text-emerald-300">Wins</p>
                          <p className="font-mono text-xs font-bold text-emerald-200">{tickwireEngine?.tradeSummary?.wins ?? 0}</p>
                        </div>
                        <div className="rounded-lg border border-red-500/25 bg-red-500/10 p-2">
                          <p className="text-[10px] text-red-300">Losses</p>
                          <p className="font-mono text-xs font-bold text-red-200">{tickwireEngine?.tradeSummary?.losses ?? 0}</p>
                        </div>
                      </div>
                      <div className="max-h-48 space-y-1.5 overflow-y-auto pr-1 text-[11px]">
                        {(tickwireEngine?.events || []).slice(0, 15).map((ev) => {
                          const raw = ev.message || "";
                          const friendlyTitle =
                            ev.eventType === "ORDER_ACKNOWLEDGED" || ev.eventType === "ORDER_SUBMITTED"
                              ? "TRADE EXECUTED"
                              : ev.eventType === "TRAIL_SL_UPDATED"
                                ? "PROFIT PROTECTED"
                                : ev.eventType === "MANUAL_PROTECTED"
                                  ? "ORDER PROTECTED"
                                  : ev.eventType === "TARGET_HIT"
                                    ? "PROFIT TARGET HIT"
                                    : ev.eventType === "AUTO_GUARD_PROTECT"
                                      ? "AUTO-GUARD SHIELD"
                                      : ev.eventType === "WORKER_STARTED"
                                        ? "BOT STARTED"
                                        : ev.eventType === "WORKER_STOPPED"
                                          ? "BOT STOPPED"
                                          : ev.eventType.replaceAll("_", " ");
                          const friendlyMsg =
                            ev.eventType === "ORDER_ACKNOWLEDGED" || ev.eventType === "ORDER_SUBMITTED"
                              ? raw
                                  .replace(/\(.*?strategies:[^)]+\)/gi, "")
                                  .replace(/EMA\(5\/13\)[^.(]*/gi, "Confirmed setup ")
                                  .replace(/Council\s+/gi, "")
                                  .replace(/Playbook\s+/gi, "")
                                  .replace(/score \d+\/100/gi, "verified")
                                  .replace(/\s+/g, " ")
                                  .trim()
                              : raw;
                          return (
                            <div key={ev.id} className="rounded-lg border border-white/5 bg-white/[0.02] px-2.5 py-1.5">
                              <div className="flex items-center justify-between gap-2 text-[10px] text-zinc-400">
                                <span className="font-bold text-red-300">{friendlyTitle}</span>
                                <span className="font-mono">{new Date(ev.createdAt).toLocaleTimeString()}</span>
                              </div>
                              <p className="mt-0.5 text-zinc-200">{friendlyMsg}</p>
                            </div>
                          );
                        })}
                        {(!tickwireEngine?.events || tickwireEngine.events.length === 0) && (
                          <p className="py-2 text-center text-zinc-500">No trade events recorded yet.</p>
                        )}
                      </div>
                    </div>
                  )}
                  <details className="mt-2 text-[11px] text-zinc-500"><summary className="cursor-pointer hover:text-zinc-300">Session details</summary><p className="mt-1">{tickwireReady ? "Runs 24/7 on the cloud Render worker with automatic profit-target stop and trailing protection." : report?.repeatEnabled ? "Repeat mode active: scans resume automatically after each verified close." : "Single-entry mode: pauses after each entry."} Leaving this page does not stop the bot.</p></details>
                  {billing?.plan.tier === "free" && billing.plan.trialCooldownUntil && (
                    <p className="mt-2 font-mono text-[11px] font-bold text-amber-300">
                      Free Trial resets in {formatCooldown(billing.plan.trialCooldownUntil)}
                    </p>
                  )}
                </div>
              </section>
            </div>
          )}

          {/* PLANS & BILLING */}
          {section === "plans" && (
            <div className="space-y-4 cb-fade-in">
              <section className="rounded-2xl border border-white/10 bg-[#0e0e12] p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-display text-xl font-bold text-white">Plans &amp; Free Trial</h2>
                  {billing && (
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                        billing.plan.tier === "pro"
                          ? "border border-red-500/50 bg-red-600/20 text-red-200"
                          : "border border-red-500/40 bg-red-500/15 text-red-300"
                      }`}
                    >
                      {billing.plan.tier === "pro"
                        ? "Pro Active"
                        : `${billing.plan.trialCreditsRemaining} / ${billing.plan.trialCreditsTotal} Credits`}
                    </span>
                  )}
                </div>

                {billing ? (
                  <>
                    <p className="mt-2 text-xs leading-5 text-zinc-400">
                      {billing.plan.tier === "pro"
                        ? "Unlimited Coyn Booster sessions with no 5-hour cooldown."
                        : `100 Free Trial credits (${billing.controls.freeTrialMinutes}m cumulative runtime) reset automatically every ${billing.controls.freeTrialCooldownHours}h. Upgrade anytime below — charged in ZAR via Paystack.`}
                    </p>
                    {billing.plan.tier === "free" && billing.plan.trialCooldownUntil && (
                      <p className="mt-2 inline-block rounded-full border border-amber-500/40 bg-amber-500/15 px-3 py-1 font-mono text-xs font-bold text-amber-200">
                        Resets in {formatCooldown(billing.plan.trialCooldownUntil)}
                      </p>
                    )}

                    {billing.controls.subscriptionsPaused ? (
                      <p className="mt-4 rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5 text-xs text-zinc-400">
                        Subscriptions are temporarily paused by the administrator.
                      </p>
                    ) : (
                      <div className="mt-4 grid gap-3">
                        {billing.plans.map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            disabled={checkoutBusy !== null}
                            onClick={() => void startProCheckout(p.id)}
                            className={`flex items-center justify-between rounded-2xl border p-4 text-left transition disabled:opacity-50 ${
                              p.popular
                                ? "border-red-500/60 bg-gradient-to-r from-red-600/20 to-black/70 hover:border-red-400"
                                : "border-white/15 bg-black/50 hover:border-red-500/45"
                            }`}
                          >
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="text-sm font-black uppercase tracking-wider text-white">
                                  {p.name}
                                </span>
                                <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-zinc-300">
                                  {p.durationLabel}
                                </span>
                              </div>
                              <p className="mt-1 font-display text-lg font-bold text-white">
                                R{p.priceZar.toLocaleString()}{" "}
                                <span className="text-xs font-normal text-zinc-400">(~${p.priceUsd})</span>
                              </p>
                            </div>
                            <span className="rounded-xl bg-red-600 px-3.5 py-2 text-xs font-bold text-white">
                              {checkoutBusy === p.id ? "Opening..." : "Pay ZAR →"}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                    {checkoutError && (
                      <p role="alert" className="mt-3 text-xs text-red-300">
                        {checkoutError}
                      </p>
                    )}
                  </>
                ) : (
                  <p className="mt-3 text-xs text-zinc-400">
                    Sign in to view your Free Trial credits and Paystack ZAR plans (LITE R1,000 · PRO R2,500 · UNLIMITED R10,000).
                  </p>
                )}
              </section>
            </div>
          )}

          {/* SUPPORT */}
          {section === "support" && <SupportCard preview={preview} onBack={() => go("dashboard")} />}

          {/* ACCOUNT & CERTIFICATES */}
          {section === "account" && (
            <div className="space-y-4 cb-fade-in">
              <ProfileCard
                preview={preview}
                user={user}
                onSaveName={onSaveName}
                onManageAccount={onManageAccount}
              />

              {/* Certificates Section (Lives inside Account/Settings) */}
              <section className="rounded-2xl border border-white/10 bg-[#0e0e12] p-5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-white">Your Certificates</h3>
                    <p className="mt-0.5 text-xs text-zinc-400">
                      Downloadable achievement certificates earned when your profit targets are hit.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setCertModal({
                        profit: activeProfitTarget > 0 ? activeProfitTarget : 50,
                        target: activeProfitTarget > 0 ? activeProfitTarget : 50,
                        isPreview: true,
                        achievedAt: new Date().toISOString(),
                      })
                    }
                    className="shrink-0 rounded-xl border border-red-500/35 bg-red-500/10 px-3 py-1.5 text-[11px] font-bold text-red-200 hover:bg-red-500/20"
                  >
                    Preview
                  </button>
                </div>

                {savedCerts.length > 0 ? (
                  <div className="mt-4 max-h-72 divide-y divide-white/10 overflow-y-auto pr-1">
                    {savedCerts.map((c) => (
                      <div key={c.id} className="flex items-center justify-between gap-3 py-2.5">
                        <div>
                          <p className="text-xs font-bold text-white">
                            +${c.profit.toFixed(2)} Target Achieved · {c.symbol}
                          </p>
                          <p className="text-[11px] text-zinc-400">
                            {new Date(c.achievedAt).toLocaleDateString()}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setCertModal({
                              profit: c.profit,
                              target: c.target,
                              isPreview: false,
                              achievedAt: c.achievedAt,
                            })
                          }
                          className="rounded-lg bg-red-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-red-500"
                        >
                          Open / Download
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="mt-3 text-xs text-zinc-400">
                    No target certificates earned yet. Set a Session Profit Target on the Bot screen and your certificate will appear here once reached.
                  </p>
                )}
              </section>

              <div className="flex justify-end">
                <AccountActions preview={preview} />
              </div>
            </div>
          )}

          <footer className="mt-8 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-4 text-[11px] text-zinc-500">
            <span>Copyright © 2026 Coyn Booster (Pty) Ltd. All rights reserved.</span>
            <span>Trading involves risk.</span>
          </footer>
        </main>
      </div>

      {/* Prop-Firm Style Target Hit Achievement Certificate */}
      <TargetHitCertificate
        open={Boolean(certModal)}
        traderName={user.displayName || "Coyn Booster Trader"}
        profitAmount={certModal?.profit ?? 50}
        targetAmount={certModal?.target ?? 50}
        startingBalance={certModal?.startingBalance}
        endingBalance={certModal?.endingBalance}
        currency={displayedSnapshot?.currency || "USD"}
        symbol={w?.symbol || symbol}
        wins={certModal?.wins ?? tickwireEngine?.tradeSummary?.wins ?? 0}
        losses={certModal?.losses ?? tickwireEngine?.tradeSummary?.losses ?? 0}
        winRatePct={tickwireEngine?.tradeSummary?.winRatePct ?? 0}
        isPreview={certModal?.isPreview ?? false}
        achievedAt={certModal?.achievedAt}
        onClose={() => setCertModal(null)}
      />

      {/* High-Risk Lot Size Warning & Optional AI Trade Protection Modal */}
      {riskModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="risk-modal-title"
          className="fixed inset-0 z-50 grid place-items-center bg-black/80 px-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-sm rounded-3xl border border-red-500/45 bg-[#120a0c] p-6 shadow-2xl">
            <div className="flex items-center gap-2.5 text-red-400">
              <AlertTriangle className="h-5 w-5 shrink-0" />
              <h2 id="risk-modal-title" className="font-display text-base font-bold text-white">
                Higher Lot Size Risk Notice
              </h2>
            </div>
            <p className="mt-3 text-xs leading-5 text-zinc-300">
              You selected <strong>{(pendingHighLot ?? lotSize).toFixed(2)} lots</strong> on <strong>{symbol}</strong>. Larger lot sizes increase drawdown and potential losses rapidly.
            </p>
            <div className="mt-4 space-y-2.5 rounded-2xl border border-white/10 bg-black/50 p-3.5 text-xs text-zinc-200">
              <label className="flex cursor-pointer items-start gap-2.5">
                <input
                  type="checkbox"
                  checked={riskCheckAccepted}
                  onChange={(e) => setRiskCheckAccepted(e.target.checked)}
                  className="mt-0.5 accent-red-500"
                />
                <span>I accept the higher risk of trading this lot size on my account.</span>
              </label>

            </div>
            <div className="mt-5 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setPendingHighLot(null);
                  setRiskModalOpen(false);
                }}
                className="h-11 rounded-xl border border-white/15 bg-white/[0.04] text-xs font-bold text-zinc-200 hover:text-white"
              >
                Keep Standard
              </button>
              <button
                type="button"
                disabled={!riskCheckAccepted}
                onClick={() => {
                  const chosen = pendingHighLot ?? lotSize;
                  setHighLotAccepted(true);
                  try { window.localStorage.setItem(`cb-high-lot-ok-v1:${user.id}`, "1"); } catch {}
                  setLotSize(chosen);
                  try { window.localStorage.setItem(`cb-lot-v1:${user.id}`, String(chosen)); } catch {}
                  setPendingHighLot(null);
                  setRiskModalOpen(false);
                  if (pendingHighLot === null) {
                    void triggerBot("session");
                  }
                }}
                className="h-11 rounded-xl bg-red-600 text-xs font-extrabold text-white hover:bg-red-500 disabled:opacity-40"
              >
                Accept &amp; Continue
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bottom mobile bar removed: clean standalone Bot screen, with Plans, Support, and Account in the top-left menu. */}
    </div>
  );
}

function ProfileCard({
  preview,
  user,
  onSaveName,
  onManageAccount,
}: Pick<Props, "preview" | "user" | "onSaveName" | "onManageAccount">) {
  const [name, setName] = useState(user.displayName);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setName(user.displayName);
  }, [user.displayName]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const clean = name.trim();
    if (!clean || clean.length > 48) {
      setMessage("Enter a display name of 1–48 characters.");
      return;
    }
    setBusy(true);
    try {
      if (preview) {
        setMessage("Preview display name updated locally only.");
        return;
      }
      if (!onSaveName) throw new Error("Profile update requires configured authentication.");
      await onSaveName(clean);
      setMessage("Display name updated.");
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Profile could not be updated.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-2xl border border-white/10 bg-[#0e0e12] p-5">
      <h3 className="text-sm font-semibold text-white">Your Account</h3>
      <p className="mt-0.5 text-xs text-zinc-400">{user.email || "Signed-in account"}</p>
      <form onSubmit={submit} className="mt-4 space-y-3">
        <label className="grid gap-1.5 text-xs font-semibold text-zinc-300">
          Display name
          <input
            value={name}
            maxLength={48}
            onChange={(e) => setName(e.target.value)}
            className="h-11 w-full rounded-xl border border-white/15 bg-black px-3.5 text-sm text-white outline-none focus:border-red-500"
          />
        </label>
        <div className="flex flex-wrap gap-2">
          <button
            type="submit"
            disabled={busy}
            className="min-h-10 rounded-xl bg-red-600 px-4 text-xs font-bold text-white transition hover:bg-red-500 disabled:opacity-50"
          >
            {busy ? "Saving..." : "Save display name"}
          </button>
          {onManageAccount && (
            <button
              type="button"
              onClick={onManageAccount}
              className="min-h-10 rounded-xl border border-white/15 px-4 text-xs font-semibold text-zinc-300 hover:text-white"
            >
              Reset password
            </button>
          )}
        </div>
        {message && (
          <p role="status" className="flex items-center gap-1.5 text-xs text-red-300">
            <CheckCircle2 className="h-3.5 w-3.5" />
            {message}
          </p>
        )}
      </form>
    </section>
  );
}

function SupportCard({ preview, onBack }: { preview: boolean; onBack: () => void }) {
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [tickets, setTickets] = useState<
    Array<{ id: string; subject: string; status: string; createdAt: string }>
  >([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (preview) return;
    memberFetch(api("/support/tickets"))
      .then((r) => (r.ok ? r.json() : { tickets: [] }))
      .then((v) => setTickets(v.tickets ?? []))
      .catch(() => {});
  }, [preview]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (preview) {
      setMessage("Preview mode: support tickets are disabled.");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const res = await memberFetch(api("/support/tickets"), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ subject: subject.trim(), message: description.trim() }),
      });
      const value = await res.json();
      if (!res.ok) throw new Error(value.error || "Ticket could not be submitted.");
      setTickets((prev) => [value.ticket, ...prev]);
      setSubject("");
      setDescription("");
      setMessage("Support ticket submitted.");
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Could not submit ticket.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4 cb-fade-in">
      <button
        type="button"
        onClick={onBack}
        className="text-xs font-semibold text-red-400 hover:text-red-300"
      >
        ← Back to Bot
      </button>
      <section className="space-y-5 rounded-2xl border border-white/10 bg-[#0e0e12] p-5">
        <div>
          <h2 className="font-display text-xl font-bold text-white">Support &amp; Help</h2>
          <p className="mt-1 text-xs text-zinc-400">
            Chat with us on Telegram for fast help, or send an email below for billing or account questions. Never share broker passwords or private tokens.
          </p>
        </div>
        <CBSupportQuickActions />
        <div className="border-t border-white/10 pt-5">
          <p className="text-xs font-bold uppercase tracking-wider text-zinc-400">
            Or send an in-app support message
          </p>
          <form onSubmit={submit} className="mt-3 space-y-3">
            <input
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              required
              minLength={5}
              maxLength={120}
              placeholder="Subject (5–120 characters)"
              className="h-11 w-full rounded-xl border border-white/15 bg-black px-3.5 text-sm text-white outline-none focus:border-red-500"
            />
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              required
              minLength={15}
              maxLength={4000}
              rows={4}
              placeholder="Describe your setup or question..."
              className="w-full rounded-xl border border-white/15 bg-black p-3.5 text-sm text-white outline-none focus:border-red-500"
            />
            <button
              type="submit"
              disabled={busy}
              className="min-h-11 rounded-xl bg-red-600 px-5 text-xs font-bold text-white hover:bg-red-500 disabled:opacity-50"
            >
              {busy ? "Sending..." : "Submit ticket"}
            </button>
            {message && (
              <p role="status" className="text-xs text-zinc-200">
                {message}
              </p>
            )}
          </form>

          {tickets.length > 0 && (
            <div className="mt-6 space-y-2 border-t border-white/10 pt-4">
              <p className="text-xs font-bold uppercase tracking-wider text-zinc-500">Your tickets</p>
              <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
              {tickets.map((t) => (
                <div
                  key={t.id}
                  className="flex items-center justify-between rounded-xl border border-white/[0.08] bg-black/40 px-3.5 py-2.5 text-xs"
                >
                  <span className="truncate font-medium text-white">{t.subject}</span>
                  <span className="ml-2 uppercase text-zinc-400">{t.status}</span>
                </div>
              ))}
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
