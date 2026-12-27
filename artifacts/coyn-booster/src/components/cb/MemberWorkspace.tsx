import { memberBotNotice } from "../../lib/member-bot-notice";
import { passwordConnectionIntent } from "../../lib/broker-connection-intent";
import { scanSessionActive, workerConnectionStatus } from "../../lib/vps-health";
import type { ExecutionBlock } from "../../lib/vps-start-status";
import { TickwireAccounts } from "./TickwireAccounts";
import { brokerLotProblem, normalizeBrokerMinimumLot } from "../../lib/normalize-broker-lot";
import {
  type BabyPipsSessionId,
} from "../../lib/babypips-timezones";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  Activity,
  AlertTriangle,
  Award,
  CheckCircle2,
  CircleHelp,
  CreditCard,
  Eye,
  EyeOff,
  LayoutDashboard,
  Menu,
  Play,
  Power,
  RefreshCw,
  Search,
  ShieldCheck,
  Square,
  User,
  Wallet,
  X,
  Zap,
} from "lucide-react";
import { AccountActions } from "./AccountActions";
import { BrokerLogo, CurrencyBadgeIcon } from "./BrokerLogo";
import { CBMark } from "./shared";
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
  return (code || "USD").trim().toUpperCase();
}

const navItems = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "logs", label: "Logs", icon: Activity },
  { id: "certificates", label: "Certificates", icon: Award },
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

type ActiveNavSection = "dashboard" | "logs" | "certificates" | "plans" | "support" | "account";

function normalizeSection(raw?: WorkspaceSection): ActiveNavSection {
  if (raw === "logs") return "logs";
  if (raw === "certificates") return "certificates";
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
  const [section, setSection] = useState<ActiveNavSection>(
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
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          return parsed;
        }
      }
    } catch {}
    return { XAUUSD: 0.01 };
  });
  const [pairConfig, setPairConfig] = useState<Record<string, { lot: number; orders: number; enabled: boolean; auto?: boolean }>>(() => {
    try {
      const saved = window.localStorage.getItem(`cb-pair-cfg-v1:${user.id}`);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          return parsed;
        }
      }
    } catch {}
    return { XAUUSD: { lot: 0.01, orders: 1, enabled: true } };
  });
  const [pairSpecs, setPairSpecs] = useState<Record<string, { minVolume: number; maxVolume: number; volumeStep: number; contractSize: number; price: number; leverage: number; point: number }>>({});
  const [pairDraftSymbol, setPairDraftSymbol] = useState<string>("");
  const [pairDraftLot, setPairDraftLot] = useState<string>("0.01");
  const [pairDraftAuto, setPairDraftAuto] = useState(true);
  const [pairDraftOrders, setPairDraftOrders] = useState<number>(1);
  const [certPopupCert, setCertPopupCert] = useState<{
    id: number;
    profitMade: number;
    targetAmount: number;
    currency: string;
    symbol: string;
  } | null>(null);
  const seenCertCountRef = useRef<number | null>(null);
  const [detectedSpec, setDetectedSpec] = useState<{ symbol: string; minVolume: number | null; volumeStep: number | null; loading: boolean; error?: string } | null>(null);
  const [accountNickname, setAccountNickname] = useState<string>(() => {
    try {
      return window.localStorage.getItem(`cb-acct-nick-v1:${user.id}`) || "";
    } catch {
      return "";
    }
  });
  const [showAccountNumber, setShowAccountNumber] = useState<boolean>(true);
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [serverSearch, setServerSearch] = useState<string>("");
  const [closeAllBusy, setCloseAllBusy] = useState<boolean>(false);
  const [targetLocked, setTargetLocked] = useState<boolean>(false);
  const [resetBusy, setResetBusy] = useState<boolean>(false);
  const [showTradeLogs, setShowTradeLogs] = useState<boolean>(true);
  const [scanCountdown, setScanCountdown] = useState<number>(1);
  const [scanPulse, setScanPulse] = useState<boolean>(false);
  const [tickwireEngine, setTickwireEngine] = useState<{
    config: { autonomousExecutionReady: boolean; accountBindingConfigured?: boolean; blockers?: string[]; symbols: string[] };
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
      startingBalance?: number;
      timezone: string;
      trade24Hours: boolean;
      enabledSessions: BabyPipsSessionId[];
      lastSignalSummary: string | null;
      lastReason: string | null;
    } | null;
  } | null>(null);
  const tickwireHydrated = useRef(false);
  const [accountProfile, setAccountProfile] = useState<"personal" | "prop">("personal");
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
    }, 4000);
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
      setScanCountdown(6);
      if (!tickwireHydrated.current && data.session) {
        tickwireHydrated.current = true;
        if (data.session.symbol) updateSymbol(data.session.symbol);
        if (data.session.pairConfig && typeof data.session.pairConfig === "object" && !Array.isArray(data.session.pairConfig)) {
          setPairConfig(data.session.pairConfig);
          try { window.localStorage.setItem(`cb-pair-cfg-v1:${user.id}`, JSON.stringify(data.session.pairConfig)); } catch {}
        }
        if (data.session.pairLots && typeof data.session.pairLots === "object" && !Array.isArray(data.session.pairLots)) {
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
        if (typeof data.session.maxLotSize === "number" && data.session.maxLotSize >= 0.001) {
          setLotSize(data.session.maxLotSize);
          setLotDraft(String(data.session.maxLotSize));
          setAutomaticSizing(false);
        }
        if (typeof data.session.profitTargetUsd === "number") {
          setProfitTargetInput(String(data.session.profitTargetUsd));
          if (data.session.profitTargetUsd > 0) setTargetLocked(true);
        }
      }
    } catch {
      // non-fatal
    }
  }, [preview, ownerAccess]);

  const saveTickwirePrefs = useCallback(
    async (patch: Record<string, unknown>) => {
      if (preview || !ownerAccess || !tickwireEngine?.config?.accountBindingConfigured) return;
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
    [preview, ownerAccess, tickwireEngine?.config?.accountBindingConfigured],
  );

  useEffect(() => {
    if (!ownerAccess || preview) return;
    void refreshTickwire();
    const intervalMs = tickwireEngine?.session?.running ? 2_000 : 4_000;
    const id = window.setInterval(() => void refreshTickwire(), intervalMs);
    return () => window.clearInterval(id);
  }, [ownerAccess, preview, refreshTickwire, tickwireEngine?.session?.running]);

  const connected = !preview && account.connected && account.bridgeLive;
  const w = workerState?.worker;
  const report = w?.report;
  const workerConnection = workerConnectionStatus(workerState, workerRequest.current, monotonicNow, clock, Boolean(workerFetchError));
  const workerOnline = workerConnection.online;
  const tickwireReady = Boolean(ownerAccess && tickwireEngine?.config?.autonomousExecutionReady);
  const isConnected = connected || workerOnline || tickwireReady;
  const ownerUsesTickwire = Boolean(ownerAccess && !preview && tickwireEngine?.config?.accountBindingConfigured);
  const botRunning = ownerAccess
    ? Boolean(tickwireEngine?.session?.running)
    : scanSessionActive(workerState?.scanSession,workerOnline,workerState?.serverTimeMs === undefined ? clock : workerState.serverTimeMs + monotonicNow - (workerRequest.current ?? monotonicNow));
  const workerCompatible = report?.capabilities?.includes("bounded-scan-v1") === true;
  const isRealServer = /real/i.test(server) || account.isDemo === false;

  const canStartBot = tickwireReady
    ? !preview &&
      !workerBusy &&
      !botRunning &&
      !tickwireEngine?.session?.killSwitchActive &&
      !tickwireEngine?.session?.unknownReconcileRequired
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
    async (rawSym: string): Promise<{ minVolume: number; maxVolume: number; volumeStep: number } | null> => {
      const cleaned = rawSym.trim();
      if (!cleaned || cleaned.length < 2 || preview || !ownerAccess) return null;
      setDetectedSpec({ symbol: cleaned, minVolume: null, volumeStep: null, loading: true });
      try {
        const r = await memberFetch(api(`/owner/tickwire-engine/symbol-spec?symbol=${encodeURIComponent(cleaned)}`));
        if (!r.ok) throw new Error("Broker symbol details are unavailable.");
        const data = await r.json();
        if (
          data.ok !== true ||
          typeof data.minVolume !== "number" ||
          !Number.isFinite(data.minVolume) ||
          data.minVolume <= 0 ||
          typeof data.volumeStep !== "number" ||
          !Number.isFinite(data.volumeStep) ||
          data.volumeStep <= 0
        ) {
          throw new Error(typeof data.message === "string" ? data.message : "Could not confirm the broker minimum lot.");
        }
        const minVol = data.minVolume;
        const step = data.volumeStep;
        const maxVol = Number(data.maxVolume) > 0 ? Number(data.maxVolume) : minVol;
        const price = Number(data.ask || data.bid || 0);
        const contractSize = Number(data.contractSize || 0);
        const leverage = Number(data.leverage || 0);
        const point = Number(data.point || 0);
        setPairSpecs((prev) => ({
          ...prev,
          [cleaned]: { minVolume: minVol, maxVolume: maxVol, volumeStep: step, contractSize, price, leverage, point },
        }));
        setDetectedSpec({ symbol: cleaned, minVolume: minVol, volumeStep: step, loading: false });
        return { minVolume: minVol, maxVolume: maxVol, volumeStep: step };
      } catch {
        setDetectedSpec({
          symbol: cleaned,
          minVolume: null,
          volumeStep: null,
          loading: false,
          error: "Could not confirm this symbol's broker minimum lot. Try again after checking the account connection.",
        });
        return null;
      }
    },
    [preview, ownerAccess],
  );

  useEffect(() => {
    if (preview || !ownerAccess) return;
    const symbols = Object.keys(pairConfig);
    if (symbols.length === 0) return;
    void Promise.all(symbols.map((sym) => detectBrokerMinLot(sym)));
  }, [detectBrokerMinLot, ownerAccess, pairConfig, preview]);

  /** Turns the Admin trading-hours filter off. The running bot reads it on its next check. */
  async function tradeAllHours() {
    try {
      const r = await memberFetch(api("/owner/trade-policy"), {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ switches: { sessionFilter: false } }),
      });
      setWorkerNotice(r.ok ? "Trading hours filter is off. The bot checks again within seconds." : "Could not change trading hours. Try it in Admin.");
    } catch {
      setWorkerNotice("Could not change trading hours. Try it in Admin.");
    }
  }

  const persistPairConfig = useCallback(
    (nextCfg: Record<string, { lot: number; orders: number; enabled: boolean; auto?: boolean }>) => {
      setPairConfig(nextCfg);
      const nextLots: Record<string, number> = {};
      for (const [k, v] of Object.entries(nextCfg)) nextLots[k] = v.lot;
      setPairLots(nextLots);
      const keys = Object.keys(nextCfg);
      const enabledKeys = Object.entries(nextCfg).filter(([, v]) => v.enabled).map(([k]) => k);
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
        maxLotSize: keys[0] ? nextCfg[keys[0]].lot : lotSize,
      });
    },
    [user.id, symbol, lotSize, saveTickwirePrefs],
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

  async function triggerBot(kind: "session" | "stop") {
    if (preview) {
      setWorkerNotice("Layout preview. No action was sent.");
      return;
    }
    setWorkerBusy(true);
    setWorkerNotice("");
    try {
      if (ownerAccess) {
        const endpoint = kind === "session" ? "/owner/tickwire-engine/start" : "/owner/tickwire-engine/stop";
        const enabledEntries = Object.entries(pairConfig).filter(([, v]) => v.enabled);
        const activeConfig = Object.fromEntries(enabledEntries);
        if (kind === "session" && enabledEntries.length === 0) {
          setWorkerNotice("Add at least one pair before starting.");
          return;
        }
        const activePairs: Record<string, number> = {};
        for (const [k, v] of Object.entries(activeConfig)) activePairs[k] = v.lot;
        const pairKeys = Object.entries(activeConfig).filter(([, v]) => v.enabled).map(([k]) => k);
        const parsedLot = activePairs[pairKeys[0]] ?? lotSize;
        const parsedTarget = Math.max(0, Number(profitTargetInput) || 0);
        if (kind === "session") {
          if (parsedTarget > 0) setTargetLocked(true);
        }
        // Optimistic instant state switch so Start & Stop react immediately; reverts via refreshTickwire on error.
        setTickwireEngine((prev) =>
          prev && prev.session
            ? { ...prev, session: { ...prev.session, running: kind === "session" } }
            : prev,
        );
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
                  maxLotSize: parsedLot,
                  profitTargetUsd: parsedTarget,
                  timezone: "Africa/Johannesburg",
                  trade24Hours: false,
                  enabledSessions: ["LONDON", "NEW_YORK"],
                }
              : {},
          ),
        });
        const v = await r.json();
        if (!r.ok) throw new Error(v.error || "Engine request was not confirmed.");
        if (v.session) {
          setTickwireEngine((prev) => (prev ? { ...prev, session: v.session } : prev));
        }
        setWorkerNotice(kind === "session" ? "Bot started. Monitoring active pairs." : "Bot stopped.");
        void refreshTickwire();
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
      setWorkerNotice(kind === "session" ? "" : "Stop requested. Existing positions are not closed.");
      await refreshWorker();
    } catch (err) {
      setWorkerNotice(
        ownerAccess && err instanceof Error
          ? err.message
          : "The request was not confirmed. Trading has not been enabled; please contact support.",
      );
      if (ownerAccess) await refreshTickwire();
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
    if (ownerAccess) {
      if (!tickwireReady) {
        setWorkerNotice(tickwireEngine?.config?.blockers?.[0] || "Trading status is still loading.");
        return;
      }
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

  const go = (next: ActiveNavSection) => {
    setSection(next);
    setMobileOpen(false);
    window.scrollTo({ top: 0, behavior: "auto" });
  };

  const displayedSnapshot = workerOnline ? report?.snapshot : (!w || account.accountNumber === w.account_number) && connected ? account : null;
  useEffect(() => {
    if (!tickwireEngine?.session?.running) {
      setScanCountdown(1);
      setScanPulse(false);
      return;
    }
    setScanCountdown(1);
    const timer = window.setInterval(() => {
      setScanCountdown(1);
      setScanPulse((prev) => !prev);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [tickwireEngine?.session?.running]);
  const parsedProfitTarget = Number(profitTargetInput);
  const activeProfitTarget = Number.isFinite(parsedProfitTarget) && parsedProfitTarget > 0 ? parsedProfitTarget : 0;
  const money = (value: number | null) =>
    isConnected && value !== null && Number.isFinite(value)
      ? `${value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${(workerOnline ? report?.snapshot?.currency : account.currency) ?? "USD"}`
      : "—";
  const activeBrokerEntry = BROKER_DIRECTORY.find((b) => b.id === selectedBrokerId) ?? BROKER_DIRECTORY[0];
  const filteredBrokerServers = (activeBrokerEntry?.servers ?? []).filter((srv) =>
    !serverSearch.trim() || srv.toLowerCase().includes(serverSearch.trim().toLowerCase()),
  );
  const fullAccountNumber = w?.account_number || account.accountNumber || "";
  const verifiedClosedProfit = typeof account.stats?.netClosedProfit === "number" && Number.isFinite(account.stats.netClosedProfit)
    ? account.stats.netClosedProfit
    : null;
  const sessionStartBal = typeof tickwireEngine?.session?.startingBalance === "number" && tickwireEngine.session.startingBalance > 0
    ? tickwireEngine.session.startingBalance
    : null;
  const liveBalanceNum = displayedSnapshot && typeof displayedSnapshot.balance === "number" && Number.isFinite(displayedSnapshot.balance)
    ? displayedSnapshot.balance
    : null;
  // Profit Made tracks closed session profit only, floored at 0.00 (if a loss wipes earlier profit, it stays 0.00).
  const rawClosedSessionProfit =
    sessionStartBal !== null && liveBalanceNum !== null
      ? liveBalanceNum - sessionStartBal
      : verifiedClosedProfit ?? 0;
  const sessionProfitMade = Math.max(0, Number(rawClosedSessionProfit.toFixed(2)));
  const topDownTimeframes = useMemo(() => {
    const summaryText = tickwireEngine?.session?.lastSignalSummary || "";
    const labels = ["W1", "D1", "H4", "H1", "M30", "M15", "M5", "M1"] as const;
    return labels.map((tf) => {
      const m = summaryText.match(new RegExp(`\\b${tf}([↑↓↔])(\\(CHoCH\\))?`));
      const dir = m ? m[1] : null;
      const choch = Boolean(m && m[2]);
      return { tf, dir, choch };
    });
  }, [tickwireEngine?.session?.lastSignalSummary]);
  const targetProgressPct = activeProfitTarget > 0 && sessionProfitMade > 0
    ? Math.min(100, Math.round((sessionProfitMade / activeProfitTarget) * 100))
    : 0;
  const certificatesList = tickwireEngine?.certificates || [];
  useEffect(() => {
    if (preview || !tickwireEngine) return;
    const storageKey = `cb-seen-certs-v1:${user.id}`;
    let seenIds: string[] = [];
    let hasStoredKey = false;
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (raw !== null) {
        hasStoredKey = true;
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) seenIds = parsed.map((v) => String(v));
      }
    } catch {}
    const seenSet = new Set(seenIds);
    const currentIds = certificatesList.map((c) => String(c.id));

    // On first visit on this browser, mark already-existing historical certificates as seen so they never spam the user.
    if (!hasStoredKey) {
      try {
        window.localStorage.setItem(storageKey, JSON.stringify(currentIds));
      } catch {}
      seenCertCountRef.current = certificatesList.length;
      return;
    }

    const unseen = certificatesList.find((c) => !seenSet.has(String(c.id)));
    if (unseen) {
      const updated = Array.from(new Set([...seenIds, ...currentIds]));
      try {
        window.localStorage.setItem(storageKey, JSON.stringify(updated));
      } catch {}
      setCertPopupCert({
        id: unseen.id,
        profitMade: unseen.profitMade,
        targetAmount: unseen.targetAmount,
        currency: unseen.currency || "USD",
        symbol: unseen.symbol || symbol,
      });
    }
    seenCertCountRef.current = certificatesList.length;
  }, [certificatesList, preview, symbol, tickwireEngine, user.id]);
  const activeSectionLabel = navItems.find((item) => item.id === section)?.label ?? "Dashboard";

  return (
    <div className="cw-shell cw-theme-red">
      {/* Clean Client Navigation Sidebar */}
      <aside
        className={`cw-sidebar ${mobileOpen ? "cw-sidebar-open" : ""}`}
        aria-label="Workspace navigation"
      >
        <div className="cw-brand">
          <CBMark compact />
          <div>
            <strong className="whitespace-nowrap">COYN BOOSTER</strong>
            <span>CONNECT · TRADE · GROW</span>
          </div>
          <button
            className="cw-mobile-close"
            aria-label="Close navigation"
            onClick={() => setMobileOpen(false)}
          >
            <X size={20} />
          </button>
        </div>

        <p className="cw-nav-label">CLIENT MENU</p>
        <nav aria-label="Main navigation">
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
              {id === "certificates" && certificatesList.length > 0 && (
                <span className="ml-auto rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold text-amber-200">
                  {certificatesList.length}
                </span>
              )}
            </button>
          ))}
        </nav>

        <div className="cw-sidebar-bottom space-y-3">
          {ownerAccess && (
            <a
              href="/cb-control-10111-no-access"
              onClick={() => setMobileOpen(false)}
              className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-red-500/40 bg-red-950/35 px-3 py-2.5 text-xs font-bold text-red-200 transition hover:border-red-500/70 hover:bg-red-950/55 hover:text-white"
            >
              <ShieldCheck size={16} className="text-red-400" />
              <span>Open Admin Portal</span>
            </a>
          )}
          <div className="cw-preview-card">
            <ShieldCheck size={16} />
            <strong>{isRealServer ? "Real Server Entered" : "Demo Protected"}</strong>
            <p>Trading involves risk. Availability depends on your connected account and service status.</p>
          </div>
        </div>
      </aside>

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
            <strong className="whitespace-nowrap">{activeSectionLabel}</strong>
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

        <main className="mx-auto w-full max-w-2xl px-4 pt-5 sm:px-6 sm:pt-7" id="workspace-content">
          {preview && (
            <div className="mb-4 flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-950/25 p-3 text-xs text-red-200">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
              <p>
                <strong>Layout preview</strong> — sign in to connect your live MT5 account and run Coyn Booster.
              </p>
            </div>
          )}

          {/* CLIENT DASHBOARD: ACCOUNT + SINGLE BOT */}
          {section === "dashboard" && (
            <div className="space-y-5 cb-fade-in">
              {/* STEP 1 / 2: ACCOUNT CONNECTION OR CONNECTED ACCOUNT CARD */}
              <section className="rounded-3xl border border-red-500/30 border-t-2 border-t-red-600 bg-gradient-to-b from-[#17090d] via-[#0e0d11] to-[#0a0a0d] p-4 shadow-[0_24px_70px_-32px_rgba(220,38,38,0.45)] sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-widest text-red-400">Trading Account</p>
                    <h1 className="font-display text-lg font-black tracking-tight text-white sm:text-xl">
                      {ownerUsesTickwire || ((w || account.accountNumber) && !switchingAccount)
                        ? "Connected Account"
                        : "Connect Your Trading Account"}
                    </h1>
                  </div>
                  {!ownerUsesTickwire && (
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider ${
                        isConnected
                          ? "border-emerald-500/45 bg-emerald-500/15 text-emerald-300"
                          : "border-white/15 bg-white/[0.04] text-zinc-400"
                      }`}
                    >
                      <span className={`h-2 w-2 rounded-full ${isConnected ? "bg-emerald-400" : "bg-red-500"}`} />
                      {workerOnline ? "ACCOUNT CONNECTED" : connected ? "ACCOUNT DATA AVAILABLE" : "CONNECTION UNAVAILABLE"}
                    </span>
                  )}
                </div>

                {/* Connected Broker Account Card */}
                {ownerAccess && !preview && (
                  <TickwireAccounts
                    userId={user.id}
                    user={user}
                    liveBalance={displayedSnapshot?.balance ?? null}
                    liveEquity={displayedSnapshot?.equity ?? null}
                    liveFreeMargin={displayedSnapshot?.freeMargin ?? null}
                    botRunning={botRunning}
                  />
                )}

                {/* Member Connected Account Card */}
                {!ownerUsesTickwire && (w || account.accountNumber) && !switchingAccount && (
                  <section aria-label="Trading account summary" className="mt-4 space-y-3">
                    {/* Combined Broker + Server Identity Block */}
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-gradient-to-b from-[#160b0f] via-[#0f0d12] to-[#0a0a0e] p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
                      <div className="flex min-w-0 items-center gap-3">
                        <BrokerLogo broker={broker} server={w?.server || account.server} size="lg" />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <strong className="text-sm font-extrabold tracking-tight text-white">{broker}</strong>
                            <span className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10px] font-bold text-zinc-200">
                              {currencyBadge(displayedSnapshot?.currency)}
                            </span>
                            <span className="rounded-full border border-emerald-500/35 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                              {isRealServer ? "Real" : "Demo"}
                            </span>
                          </div>
                          <p className="mt-0.5 break-words font-mono text-xs text-zinc-400">
                            {w?.server || account.server}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={botRunning || workerBusy}
                        className="shrink-0 rounded-xl border border-white/15 bg-white/[0.04] px-3 py-2 text-xs font-semibold text-zinc-200 transition hover:border-red-500/50 hover:text-white disabled:opacity-40"
                        onClick={() => {
                          setPassword("");
                          setSwitchingAccount(true);
                        }}
                      >
                        Switch account
                      </button>
                    </div>

                    {/* Account Name, Holder Email & Masked Login with Eye Toggle */}
                    <div className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-black/50 px-4 py-3">
                      <div className="min-w-0">
                        <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-zinc-500">Account Holder</p>
                        <p className="truncate text-sm font-bold text-white">
                          {accountNickname.trim() || user.displayName || "Trading Account"}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-black/60 px-2.5 py-1">
                        <span className="font-mono text-sm font-semibold text-zinc-200">
                          {showAccountNumber ? fullAccountNumber || "—" : `••••${fullAccountNumber.slice(-4)}`}
                        </span>
                        <button
                          type="button"
                          aria-label={showAccountNumber ? "Hide account number" : "Reveal account number"}
                          onClick={() => setShowAccountNumber((v) => !v)}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-zinc-400 transition hover:bg-white/10 hover:text-white"
                        >
                          {showAccountNumber ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>
                    </div>

                    {/* Compact 2x2 Key Metrics Grid + Free Margin */}
                    <dl className="grid grid-cols-2 gap-2.5">
                      {[
                        ['Balance', money(displayedSnapshot?.balance ?? null)],
                        ['Equity', money(displayedSnapshot?.equity ?? null)],
                        ['Floating P&L', money(displayedSnapshot?.floatingProfit ?? null)],
                        ['Open trades', displayedSnapshot ? String(displayedSnapshot.positions.length) : '—'],
                      ].map(([label, value]) => (
                        <div key={label} className="min-w-0 rounded-2xl border border-white/[0.08] bg-black/60 p-3.5 shadow-inner">
                          <dt className="flex items-center justify-between gap-2 text-[10px] font-bold uppercase tracking-[0.14em] text-zinc-400">
                            <span>{label}</span>
                            {label === "Balance" && (
                              <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-black/70 px-1.5 py-0.5">
                                <CurrencyBadgeIcon currency={displayedSnapshot?.currency} size={15} />
                                <Wallet className="h-3 w-3 text-emerald-400" />
                              </span>
                            )}
                          </dt>
                          <dd className={`mt-1.5 break-words font-mono text-base font-extrabold tabular-nums sm:text-lg ${
                            label === "Floating P&L" && displayedSnapshot && (displayedSnapshot.floatingProfit ?? 0) > 0
                              ? "text-emerald-300"
                              : label === "Floating P&L" && displayedSnapshot && (displayedSnapshot.floatingProfit ?? 0) < 0
                                ? "text-red-300"
                                : "text-white"
                          }`}>
                            {value}
                          </dd>
                        </div>
                      ))}
                    </dl>

                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-black/50 px-4 py-2.5 text-xs">
                      <span className="font-semibold text-zinc-400">Free Margin</span>
                      <strong className="font-mono font-bold tabular-nums text-white">
                        {money(displayedSnapshot?.freeMargin ?? null)}
                      </strong>
                    </div>
                  </section>
                )}

                {/* Account Connection Form (Broker + Logo + Searchable Server + Credentials + Nickname) */}
                {!ownerUsesTickwire && (!(w || account.accountNumber) || switchingAccount) && (
                  <form onSubmit={handlePasswordVerification} className="mt-4 space-y-4">
                    {/* Combined Broker & Server Selector */}
                    <div className="space-y-3 rounded-2xl border border-white/10 bg-black/50 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-300">
                          Broker &amp; Server
                        </span>
                        <span className="text-[11px] text-zinc-400">
                          {activeBrokerEntry?.name || broker} · {server || "Select server"}
                        </span>
                      </div>

                      {/* Broker Logo Chips */}
                      <div className="flex flex-wrap gap-1.5">
                        {BROKER_DIRECTORY.map((b) => {
                          const active = selectedBrokerId === b.id;
                          return (
                            <button
                              key={b.id}
                              type="button"
                              onClick={() => {
                                setSelectedBrokerId(b.id);
                                updateBroker(b.name);
                                setServerSearch("");
                                if (b.servers[0]) setServer(b.servers[0]);
                              }}
                              className={`flex items-center gap-2 rounded-xl border px-2.5 py-1.5 text-xs font-bold transition ${
                                active
                                  ? "border-red-500/75 bg-red-600/20 text-white shadow-[0_0_18px_-8px_rgba(239,68,68,0.8)]"
                                  : "border-white/10 bg-white/[0.03] text-zinc-300 hover:border-white/25"
                              }`}
                            >
                              <BrokerLogo broker={b.id} size="sm" />
                              <span>{b.name}</span>
                            </button>
                          );
                        })}
                      </div>

                      {/* Searchable Server Filter */}
                      <div className="space-y-2 pt-1">
                        <label className="grid gap-1 text-[11px] font-semibold text-zinc-300">
                          Search Server
                          <div className="relative">
                            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                            <input
                              type="search"
                              value={serverSearch}
                              onChange={(e) => setServerSearch(e.target.value)}
                              placeholder={`Search ${activeBrokerEntry?.name || broker} servers...`}
                              className="h-11 w-full rounded-xl border border-white/15 bg-black/80 pl-9 pr-3 text-sm text-white outline-none focus:border-red-500"
                            />
                          </div>
                        </label>
                        {filteredBrokerServers.length > 0 && (
                          <div className="flex max-h-24 flex-wrap gap-1.5 overflow-y-auto pt-0.5">
                            {filteredBrokerServers.map((srv) => (
                              <button
                                key={srv}
                                type="button"
                                onClick={() => setServer(srv)}
                                className={`rounded-lg border px-2.5 py-1 font-mono text-[11px] transition ${
                                  server === srv
                                    ? "border-red-500/70 bg-red-600/25 text-white"
                                    : "border-white/10 bg-black/70 text-zinc-400 hover:text-zinc-200"
                                }`}
                              >
                                {srv}
                              </button>
                            ))}
                          </div>
                        )}
                        <label className="grid gap-1 text-[11px] font-semibold text-zinc-300">
                          Exact MT5 Server
                          <input
                            value={server}
                            required
                            minLength={2}
                            maxLength={128}
                            onChange={(e) => setServer(e.target.value)}
                            placeholder="e.g. Exness-MT5Trial10"
                            autoComplete="off"
                            className="h-11 rounded-xl border border-white/15 bg-black/80 px-3 font-mono text-sm text-white outline-none focus:border-red-500"
                          />
                        </label>
                      </div>
                    </div>

                    {/* Credentials & Account Nickname */}
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="grid gap-1 text-[11px] font-semibold text-zinc-300">
                        MT5 Account Number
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

                      <label className="grid gap-1 text-[11px] font-semibold text-zinc-300">
                        Account Nickname (optional)
                        <input
                          value={accountNickname}
                          maxLength={40}
                          onChange={(e) => {
                            setAccountNickname(e.target.value);
                            try {
                              window.localStorage.setItem(`cb-acct-nick-v1:${user.id}`, e.target.value);
                            } catch {}
                          }}
                          placeholder="e.g. Demo Main"
                          className="h-11 rounded-xl border border-white/15 bg-black/80 px-3 text-sm text-white outline-none focus:border-red-500"
                        />
                      </label>
                    </div>

                    <label className="grid gap-1 text-[11px] font-semibold text-zinc-300">
                      MT5 Password
                      <div className="relative">
                        <input
                          type={showPassword ? "text" : "password"}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          required
                          disabled={!passwordReady || preview}
                          maxLength={128}
                          placeholder={passwordReady ? "Enter MT5 password" : "Account sign-in unavailable"}
                          autoComplete="new-password"
                          className="h-11 w-full rounded-xl border border-white/15 bg-black/80 pl-3 pr-11 text-sm text-white outline-none focus:border-red-500"
                        />
                        <button
                          type="button"
                          aria-label={showPassword ? "Hide password" : "Show password"}
                          onClick={() => setShowPassword((v) => !v)}
                          className="absolute right-2 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-zinc-400 hover:text-white"
                        >
                          {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>
                    </label>

                    <button
                      type="submit"
                      disabled={connectBusy || !passwordReady || preview}
                      className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-red-600 text-xs font-extrabold uppercase tracking-wider text-white shadow-[0_10px_28px_-10px_rgba(239,68,68,0.85)] transition hover:bg-red-500 disabled:opacity-50"
                    >
                      <RefreshCw className={`h-4 w-4 ${connectBusy ? "animate-spin" : ""}`} />
                      {connectBusy ? "Connecting..." : "Connect Account"}
                    </button>

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={connectBusy || preview}
                        onClick={() => void refreshSavedConnection()}
                        className="cw-secondary flex-1"
                      >
                        Refresh saved account
                      </button>
                      {switchingAccount && (
                        <button
                          type="button"
                          className="cw-secondary flex-1"
                          onClick={() => {
                            setPassword("");
                            setSwitchingAccount(false);
                            setConnectMsg("");
                          }}
                        >
                          Keep current account
                        </button>
                      )}
                    </div>

                    {!passwordReady && (
                      <p role="status" className="text-xs text-zinc-400">
                        Direct cloud login for new third-party broker accounts is rolling out soon. Your saved demo bridge remains active.
                      </p>
                    )}
                    <p className="rounded-xl border border-emerald-500/25 bg-emerald-950/20 px-3 py-2 text-[11px] text-emerald-200/90">
                      Security note: Your broker password is never displayed or stored in client-visible page content.
                    </p>
                    {connectMsg && (
                      <p
                        role="status"
                        className="rounded-xl border border-white/10 bg-black/60 px-3 py-2 text-xs text-zinc-200"
                      >
                        {connectMsg}
                      </p>
                    )}
                  </form>
                )}
              </section>

              {/* STEP 3: THE COYN BOOSTER BOT (ONE BOT ONLY) */}
              <section
                aria-label="Coyn Booster trading bot"
                className={`relative overflow-hidden rounded-3xl border border-t-2 bg-[#050507] p-4 transition sm:p-5 ${
                  botRunning
                    ? "border-emerald-500/45 border-t-emerald-500 shadow-[0_0_32px_-12px_rgba(16,185,129,0.45)]"
                    : "border-red-500/35 border-t-red-600 shadow-[0_24px_70px_-32px_rgba(220,38,38,0.35)]"
                }`}
              >
                <div className="relative z-10 space-y-4">
                  {/* Bot Status Header */}
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-black/80 px-4 py-3">
                    <div className="flex items-center gap-3">
                      <span
                        className={`h-3 w-3 shrink-0 rounded-full ${
                          botRunning
                            ? "animate-pulse bg-emerald-400 shadow-[0_0_12px_rgba(52,211,153,0.9)]"
                            : "bg-red-500 shadow-[0_0_10px_rgba(239,68,68,0.8)]"
                        }`}
                        aria-hidden="true"
                      />
                      <div>
                        <div className="flex items-center gap-2">
                          <h2 className="text-sm font-black uppercase tracking-wide text-white">
                            {botRunning ? "BOT RUNNING" : "BOT READY"}
                          </h2>
                          <span className="rounded-md border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-extrabold tracking-wider text-amber-300">
                            HFT
                          </span>
                        </div>
                        <p className="text-[11px] text-zinc-400">
                          {Object.keys(pairConfig).length} active trading pair{Object.keys(pairConfig).length === 1 ? "" : "s"}
                        </p>
                      </div>
                    </div>
                    <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[10px] font-bold text-zinc-300">
                      {tickwireReady ? "DEMO READY" : ownerAccess ? "SETUP REQUIRED" : "CONNECTED"}
                    </span>
                  </div>

                  {botRunning && (
                    <div className="space-y-3">
                      <div className="flex items-center justify-center">
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-1 text-[11px] font-bold tracking-wide text-emerald-200">
                          <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                          Settings Locked While Bot Is Running
                        </span>
                      </div>

                      {/* Premium Live Market Scanner Panel */}
                      <div className="overflow-hidden rounded-2xl border border-emerald-500/30 bg-[#07090b] p-4 shadow-[inset_0_1px_0_rgba(16,185,129,0.12)]">
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] pb-3">
                          <div className="flex items-center gap-2">
                            <span className="relative flex h-2.5 w-2.5">
                              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-400" />
                            </span>
                            <span className="text-[11px] font-black uppercase tracking-[0.16em] text-emerald-300">
                              Live Market Scanner
                            </span>
                          </div>
                          <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 font-mono text-[10px] font-bold text-emerald-200">
                            {(Object.keys(pairConfig).join(" · ") || symbol)} · W1 → M1
                          </span>
                        </div>

                        <div className="mt-4 flex flex-col items-center gap-4 sm:flex-row sm:items-center sm:justify-between">
                          <div className="relative flex h-24 w-24 shrink-0 items-center justify-center">
                            <svg className="h-24 w-24 -rotate-90" viewBox="0 0 96 96" aria-hidden="true">
                              <circle cx="48" cy="48" r="40" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="6" />
                              <circle
                                cx="48"
                                cy="48"
                                r="40"
                                fill="none"
                                stroke="#10B981"
                                strokeWidth="6"
                                strokeLinecap="round"
                                strokeDasharray={251.2}
                                strokeDashoffset={scanPulse ? 28 : 72}
                                className="transition-[stroke-dashoffset] duration-700 ease-in-out"
                              />
                            </svg>
                            <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                              <span className="font-mono text-xl font-black tabular-nums text-white">{scanCountdown}s</span>
                              <span className="text-[9px] font-bold uppercase tracking-[0.14em] text-emerald-300">Next Scan</span>
                            </div>
                          </div>

                          <div className="min-w-0 flex-1 space-y-2.5 text-center sm:text-left">
                            <div className="flex flex-wrap justify-center gap-1.5 sm:justify-start">
                              <span className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold text-emerald-200">
                                1s Live Scan
                              </span>
                              <span className="rounded-lg border border-white/10 bg-black/70 px-2 py-0.5 text-[10px] font-semibold text-zinc-300">
                                Top-Down 8 TF
                              </span>
                              <span className="rounded-lg border border-white/10 bg-black/70 px-2 py-0.5 text-[10px] font-semibold text-zinc-300">
                                Pulse &amp; Structure
                              </span>
                            </div>
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
                              <div
                                className="h-full rounded-full bg-gradient-to-r from-emerald-600 via-emerald-400 to-emerald-300 transition-[width] duration-700 ease-in-out"
                                style={{ width: scanPulse ? "94%" : "58%" }}
                              />
                            </div>
                            <p className="text-[11px] leading-relaxed text-zinc-300">
                              {(tickwireEngine?.session?.lastSignalSummary || "Scanning active pairs across W1, D1, H4, H1, M30, M15, M5, and M1...")
                                .replace(/\bTickwire\b/gi, "Coyn Booster")
                                .replace(/\bRouterLab\b/gi, "AI Guard")}
                            </p>
                          </div>
                        </div>

                        {/* Top-Down 8-Timeframe Live Strip */}
                        <div className="mt-3.5 border-t border-white/[0.07] pt-3">
                          <div className="mb-1.5 flex items-center justify-between text-[9px] font-bold uppercase tracking-[0.14em] text-zinc-400">
                            <span>Top-Down Timeframes</span>
                            <span className="text-emerald-300/90">Live Structure</span>
                          </div>
                          <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-8">
                            {topDownTimeframes.map(({ tf, dir, choch }) => {
                              const tone =
                                dir === "↑"
                                  ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                                  : dir === "↓"
                                    ? "border-red-500/40 bg-red-500/10 text-red-300"
                                    : "border-white/10 bg-black/60 text-zinc-300";
                              return (
                                <div
                                  key={tf}
                                  className={`flex flex-col items-center justify-center rounded-lg border px-1.5 py-1 text-center ${tone}`}
                                  title={choch ? `${tf} Change of Character` : `${tf} live scan`}
                                >
                                  <span className="font-mono text-[10px] font-extrabold">{tf}</span>
                                  <span className="font-mono text-[10px] leading-tight">
                                    {dir ?? "·"}
                                    {choch ? "⚡" : ""}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        </div>

                        <div className="mt-3.5 grid w-full grid-cols-3 gap-2 border-t border-white/[0.07] pt-3 text-center">
                          <div className="rounded-xl border border-white/[0.07] bg-black/70 px-2 py-2">
                            <p className="text-[9px] font-bold uppercase tracking-wider text-zinc-400">Open Orders</p>
                            <p className="mt-0.5 font-mono text-sm font-extrabold tabular-nums text-white">
                              {displayedSnapshot ? displayedSnapshot.positions.length : 0}
                            </p>
                          </div>
                          <div className="rounded-xl border border-white/[0.07] bg-black/70 px-2 py-2">
                            <p className="text-[9px] font-bold uppercase tracking-wider text-zinc-400">Profit Made</p>
                            <p className={`mt-0.5 font-mono text-sm font-extrabold tabular-nums ${sessionProfitMade > 0 ? "text-emerald-300" : "text-white"}`}>
                              {`${sessionProfitMade > 0 ? "+" : ""}${sessionProfitMade.toFixed(2)} ${currencyBadge(displayedSnapshot?.currency)}`}
                            </p>
                          </div>
                          <div className="rounded-xl border border-white/[0.07] bg-black/70 px-2 py-2">
                            <p className="text-[9px] font-bold uppercase tracking-wider text-zinc-400">Target</p>
                            <p className="mt-0.5 font-mono text-sm font-extrabold tabular-nums text-white">
                              {activeProfitTarget > 0 ? `${activeProfitTarget.toFixed(0)} ${currencyBadge(displayedSnapshot?.currency)}` : "Off"}
                            </p>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* SINGLE UNIFIED TRADING SETUP CARD: Pair + Lot + Auto + Trades Count all inline */}
                  <div className="space-y-3 rounded-2xl border border-white/10 bg-[#08090c] p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-white">Trading Pairs &amp; Lot Size</h3>
                      <span className="text-[11px] text-zinc-400">
                        Edit lot, Auto &amp; trades inline
                      </span>
                    </div>

                    {!botRunning && (
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <div className="relative min-w-[140px] flex-1">
                            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                            <input
                              list="cb-symbols-datalist"
                              value={pairDraftSymbol}
                              onChange={(e) => setPairDraftSymbol(e.target.value)}
                              onBlur={() => {
                                if (pairDraftSymbol.trim().length >= 2) void detectBrokerMinLot(pairDraftSymbol);
                              }}
                              placeholder="Add pair (e.g. BTCUSD, XAUUSD)"
                              className="h-10 w-full rounded-xl border border-white/15 bg-black/80 pl-9 pr-3 text-xs font-semibold text-white outline-none focus:border-red-500/70"
                            />
                          </div>
                          <button
                            type="button"
                            onClick={() => setPairDraftAuto((v) => !v)}
                            className={`h-10 shrink-0 rounded-xl border px-3 text-[11px] font-extrabold transition ${
                              pairDraftAuto
                                ? "border-emerald-500/60 bg-emerald-500/15 text-emerald-200"
                                : "border-white/15 bg-black/80 text-zinc-300"
                            }`}
                          >
                            {pairDraftAuto ? "Auto Lot" : "Manual"}
                          </button>
                          {!pairDraftAuto && (
                            <input
                              type="number"
                              min="0.01"
                              step="0.01"
                              aria-label="New pair lot size"
                              value={pairDraftLot}
                              onChange={(e) => setPairDraftLot(e.target.value)}
                              placeholder="Lot"
                              className="h-10 w-20 shrink-0 rounded-xl border border-white/15 bg-black/80 px-2.5 font-mono text-xs font-bold text-white outline-none focus:border-red-500"
                            />
                          )}
                          <select
                            aria-label="Trades to open per setup"
                            value={pairDraftOrders}
                            onChange={(e) => setPairDraftOrders(Math.max(1, Math.min(200, Number(e.target.value) || 1)))}
                            className="h-10 shrink-0 rounded-xl border border-white/15 bg-black/80 px-2.5 text-xs font-bold text-white outline-none focus:border-red-500"
                          >
                            {[1, 2, 3, 5, 10, 20, 30, 50, 100, 200].map((n) => (
                              <option key={n} value={n}>
                                {n} {n === 1 ? "Trade" : "Trades"}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            disabled={
                              !pairDraftSymbol.trim() ||
                              (detectedSpec?.symbol === pairDraftSymbol.trim() && detectedSpec.loading)
                            }
                            onClick={async () => {
                              const sym = pairDraftSymbol.trim();
                              if (!sym) return;
                              const spec = await detectBrokerMinLot(sym);
                              if (!spec) return;
                              const chosen = !pairDraftAuto && pairDraftLot.trim()
                                ? Number(pairDraftLot)
                                : normalizeBrokerMinimumLot(spec.minVolume, spec.volumeStep);
                              const problem = brokerLotProblem(chosen ?? 0, spec.minVolume, spec.maxVolume, spec.volumeStep);
                              if (chosen === null || problem) {
                                setWorkerNotice(`${sym} was not added. ${problem ?? "The broker lot step is invalid."}`);
                                return;
                              }
                              persistPairConfig({
                                ...pairConfig,
                                [sym]: {
                                  lot: chosen,
                                  orders: Math.max(1, Math.min(200, pairDraftOrders)),
                                  enabled: true,
                                  ...(pairDraftAuto ? { auto: true } : {}),
                                },
                              });
                              setPairDraftSymbol("");
                              setDetectedSpec(null);
                            }}
                            className="h-10 shrink-0 rounded-xl border border-red-500/60 bg-red-600/25 px-3.5 text-xs font-extrabold text-white transition hover:bg-red-600/40 disabled:opacity-40"
                          >
                            {detectedSpec?.loading ? "…" : "+ Add"}
                          </button>
                        </div>
                        {detectedSpec?.symbol === pairDraftSymbol.trim() && (
                          <p className={`text-[11px] ${detectedSpec.error ? "text-red-300" : "text-emerald-300"}`} role="status">
                            {detectedSpec.loading
                              ? `Checking ${detectedSpec.symbol}…`
                              : detectedSpec.error
                                ? detectedSpec.error
                                : `Broker min lot: ${detectedSpec.minVolume}`}
                          </p>
                        )}
                      </div>
                    )}

                    {/* Active Pairs List — Inline Pair + Auto/Manual + Lot + Trades Count */}
                    <div className="space-y-2 pt-0.5">
                      {Object.entries(pairConfig).map(([pairName, cfg]) => {
                        const isAuto = Boolean(cfg.auto);
                        const pairOrders = Math.max(1, Math.min(200, Number(cfg.orders) || 1));
                        return (
                          <div
                            key={pairName}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-black/75 px-3 py-2.5"
                          >
                            <div className="flex items-center gap-2">
                              <span className={`h-2 w-2 rounded-full ${cfg.enabled ? "bg-emerald-400" : "bg-zinc-600"}`} aria-hidden="true" />
                              <span className="text-xs font-extrabold tracking-wide text-white">{pairName}</span>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                role="switch"
                                aria-checked={isAuto}
                                aria-label={`Toggle Auto Lot for ${pairName}`}
                                disabled={botRunning}
                                onClick={() =>
                                  persistPairConfig({
                                    ...pairConfig,
                                    [pairName]: { ...cfg, auto: !isAuto },
                                  })
                                }
                                className={`h-8 rounded-lg border px-2.5 text-[10px] font-extrabold uppercase tracking-wider transition disabled:opacity-55 ${
                                  isAuto
                                    ? "border-emerald-500/60 bg-emerald-500/15 text-emerald-200"
                                    : "border-white/15 bg-white/[0.04] text-zinc-300"
                                }`}
                              >
                                {isAuto ? "Auto" : "Manual"}
                              </button>

                              {!isAuto && (
                                <input
                                  key={`${pairName}-${cfg.lot}`}
                                  type="number"
                                  min="0.01"
                                  step="any"
                                  aria-label={`Lot size for ${pairName}`}
                                  defaultValue={cfg.lot}
                                  disabled={botRunning}
                                  onBlur={(e) => {
                                    const next = Number(e.target.value);
                                    if (next === cfg.lot) return;
                                    const spec = pairSpecs[pairName];
                                    const problem = spec
                                      ? brokerLotProblem(next, spec.minVolume, spec.maxVolume, spec.volumeStep)
                                      : next > 0 ? null : "Enter a lot above zero.";
                                    if (problem) {
                                      setWorkerNotice(`${pairName}: ${problem}`);
                                      e.target.value = String(cfg.lot);
                                      return;
                                    }
                                    persistPairConfig({ ...pairConfig, [pairName]: { ...cfg, lot: next, auto: false } });
                                  }}
                                  className="h-8 w-20 rounded-lg border border-white/15 bg-black px-2 font-mono text-xs font-bold text-white outline-none focus:border-red-500 disabled:opacity-55"
                                />
                              )}

                              <select
                                aria-label={`Trades count for ${pairName}`}
                                value={pairOrders}
                                disabled={botRunning}
                                onChange={(e) =>
                                  persistPairConfig({
                                    ...pairConfig,
                                    [pairName]: { ...cfg, orders: Math.max(1, Math.min(200, Number(e.target.value) || 1)) },
                                  })
                                }
                                className="h-8 rounded-lg border border-white/15 bg-black px-2 text-[11px] font-bold text-zinc-200 outline-none focus:border-red-500 disabled:opacity-55"
                              >
                                {[1, 2, 3, 5, 10, 20, 30, 50, 100, 200].map((n) => (
                                  <option key={n} value={n}>
                                    {n} {n === 1 ? "Trade" : "Trades"}
                                  </option>
                                ))}
                              </select>

                              {!botRunning && (
                                <button
                                  type="button"
                                  aria-label={`Remove ${pairName}`}
                                  onClick={() => {
                                    const next = { ...pairConfig };
                                    delete next[pairName];
                                    persistPairConfig(next);
                                  }}
                                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-sm font-bold text-red-400 hover:bg-red-950/40 hover:text-red-300"
                                >
                                  ×
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <datalist id="cb-symbols-datalist">
                      {["XAUUSD", "BTCUSD", "USTEC", "EURUSD", ...SEARCHABLE_SYMBOLS.map((s) => s.symbol)].map((s) => (
                        <option key={s} value={s} />
                      ))}
                    </datalist>
                  </div>

                  {ownerAccess && tickwireEngine?.session?.lastReason && /safety limit|risk budget|Auto Lot/i.test(tickwireEngine.session.lastReason) && (
                    <div role="status" className="rounded-2xl border border-amber-500/40 bg-amber-950/30 px-4 py-3 text-xs text-amber-100">
                      <p className="font-bold text-amber-200">Lot size above safety limit</p>
                      <p className="mt-0.5 text-[11px] leading-relaxed text-amber-100/90">
                        {tickwireEngine.session.lastReason}
                      </p>
                    </div>
                  )}

                  {/* Profit Target — shown before Start; hidden while bot is running since Target is live inside the Scanner */}
                  {!botRunning && (
                    <div className="space-y-2.5 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                      {targetLocked && Number(profitTargetInput) > 0 && (
                        <div className="flex justify-center">
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-3 py-0.5 text-[10px] font-bold tracking-wider text-emerald-300">
                            TARGET LOCKED
                          </span>
                        </div>
                      )}
                      <div className="flex flex-wrap items-end gap-2.5">
                        <label className="grid min-w-[180px] flex-1 gap-1 text-[11px] font-semibold text-zinc-300">
                          <span>Profit Target ({currencyBadge(displayedSnapshot?.currency)})</span>
                          <input
                            type="number"
                            min="0"
                            step="1"
                            disabled={targetLocked}
                            value={profitTargetInput}
                            onChange={(e) => {
                              setProfitTargetInput(e.target.value);
                              try { window.localStorage.setItem(`cb-target-v1:${user.id}`, e.target.value); } catch {}
                            }}
                            placeholder="Set your goal (0 = off)"
                            className="h-10 rounded-xl border border-white/15 bg-black/70 px-3 text-sm font-semibold text-white outline-none focus:border-red-500/70 disabled:opacity-55"
                          />
                        </label>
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
                          className={`h-10 shrink-0 rounded-xl border px-4 text-xs font-extrabold transition ${
                            targetLocked
                              ? "border-white/15 bg-white/[0.04] text-zinc-200 hover:border-red-500/50"
                              : "border-red-500/60 bg-red-600 text-white hover:bg-red-500"
                          }`}
                        >
                          {targetLocked ? "Edit" : "Set & Lock"}
                        </button>
                      </div>
                      <p className="text-[11px] text-zinc-400">
                        When verified closed profit reaches your target, the bot stops and unlocks your downloadable certificate in the Certificates tab.
                      </p>
                    </div>
                  )}

                  {ownerAccess && botRunning && tickwireEngine?.session?.lastSignalSummary?.includes("Enabled sessions:") && (
                    <div className="space-y-2 rounded-xl border border-amber-500/40 bg-amber-950/30 p-3 text-xs text-amber-100">
                      <p>Waiting, not trading: it is outside your chosen trading hours.</p>
                      <button type="button" className="cw-primary h-10 w-full rounded-xl text-xs font-bold" disabled={workerBusy} onClick={() => void tradeAllHours()}>
                        Trade 24 hours
                      </button>
                    </div>
                  )}

                  {/* Redesigned Dark-Terminal Command Deck: Start / Stop / Close All */}
                  <div className="space-y-2.5 rounded-2xl border border-white/10 bg-gradient-to-b from-[#0d0f14] to-[#060709] p-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
                    <div className="flex items-center justify-between px-1">
                      <span className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-[0.16em] text-zinc-400">
                        <Zap className={`h-3 w-3 ${botRunning ? "text-emerald-400" : "text-red-400"}`} aria-hidden="true" />
                        Bot Controls
                      </span>
                      <span className={`font-mono text-[10px] font-bold uppercase ${botRunning ? "text-emerald-300" : "text-zinc-500"}`}>
                        {botRunning ? "Engine Armed · 1s Cycle" : "Standby"}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        className={`group relative flex h-13 items-center justify-center gap-2 overflow-hidden rounded-xl border text-xs font-black uppercase tracking-[0.12em] transition active:scale-[0.98] ${
                          botRunning
                            ? "border-emerald-400/50 bg-emerald-500/15 text-emerald-200 shadow-[inset_0_0_20px_rgba(16,185,129,0.2)]"
                            : "border-emerald-400/60 bg-gradient-to-r from-emerald-600 via-emerald-500 to-emerald-600 text-black shadow-[0_12px_28px_-10px_rgba(16,185,129,0.85)] hover:brightness-110"
                        } disabled:cursor-not-allowed disabled:opacity-65`}
                        disabled={workerBusy || preview || botRunning}
                        onClick={handleBotToggle}
                      >
                        <Play className={`h-4 w-4 ${botRunning ? "text-emerald-300" : "fill-black text-black"}`} aria-hidden="true" />
                        <span>{workerBusy && !botRunning ? "Starting..." : botRunning ? "Running" : "Start Bot"}</span>
                      </button>

                      <button
                        type="button"
                        className={`group relative flex h-13 items-center justify-center gap-2 overflow-hidden rounded-xl border text-xs font-black uppercase tracking-[0.12em] transition active:scale-[0.98] ${
                          botRunning
                            ? "border-red-500/75 bg-gradient-to-r from-red-700 via-red-600 to-red-700 text-white shadow-[0_12px_28px_-10px_rgba(220,38,38,0.9)] hover:brightness-110"
                            : "border-white/10 bg-black/70 text-zinc-500"
                        } disabled:cursor-not-allowed disabled:opacity-55`}
                        disabled={workerBusy || preview || (ownerAccess ? !botRunning : !w)}
                        onClick={() => void triggerBot("stop")}
                      >
                        {botRunning ? (
                          <Square className="h-3.5 w-3.5 fill-white text-white" aria-hidden="true" />
                        ) : (
                          <Power className="h-4 w-4 text-zinc-500" aria-hidden="true" />
                        )}
                        <span>{workerBusy && botRunning ? "Stopping..." : botRunning ? "Stop Bot" : "Stopped"}</span>
                      </button>
                    </div>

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
                        className="flex h-11 w-full items-center justify-between rounded-xl border border-red-500/35 bg-gradient-to-r from-red-950/60 via-black/90 to-red-950/60 px-4 text-xs font-extrabold uppercase tracking-[0.1em] text-red-100 transition hover:border-red-400/60 hover:from-red-900/60 hover:to-red-900/60 active:scale-[0.99] disabled:opacity-50"
                      >
                        <span className="inline-flex items-center gap-2">
                          <AlertTriangle className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                          <span>{closeAllBusy ? "Closing All Trades..." : "Close All Open Trades"}</span>
                        </span>
                        <span className="rounded-full border border-white/15 bg-black/80 px-2.5 py-0.5 font-mono text-[10px] font-bold text-amber-200">
                          {displayedSnapshot ? displayedSnapshot.positions.length : 0} open
                        </span>
                      </button>
                    )}
                  </div>

                  {/* Clean 1-line Status Footer (Full Logs live in the Logs menu tab) */}
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/[0.08] bg-[#08090c] px-4 py-2.5 text-xs">
                    <p role="status" className="min-w-0 flex-1 truncate text-[11px] text-zinc-300">
                      {workerNotice ||
                        (tickwireReady
                          ? tickwireEngine?.session?.running
                            ? (tickwireEngine.session.lastSignalSummary || "Scanning active pairs for confirmed setups...")
                                .replace(/\bTickwire\b/gi, "Coyn Booster")
                                .replace(/\bRouterLab\b/gi, "AI Guard")
                            : "Bot stopped. Tap Start Bot when ready."
                          : memberBotNotice({
                              running: botRunning,
                              unavailable: Boolean(workerFetchError),
                              online: workerOnline,
                              blocked: Boolean(workerState?.startBlock),
                              compatible: workerCompatible,
                              armed: report?.localOrdersEnabled,
                              sessionState: workerState?.scanSession?.state,
                              positionOpen: Boolean(workerState?.scanSession?.active_entry),
                            }))}
                    </p>
                    <button
                      type="button"
                      onClick={() => go("logs")}
                      className="shrink-0 text-[11px] font-bold text-emerald-300 transition hover:text-emerald-200"
                    >
                      View Logs →
                    </button>
                  </div>

                  {billing?.plan.tier === "free" && billing.plan.trialCooldownUntil && (
                    <p className="font-mono text-[11px] font-bold text-amber-300">
                      Free Trial resets in {formatCooldown(billing.plan.trialCooldownUntil)}
                    </p>
                  )}
                </div>
              </section>
            </div>
          )}

          {/* DEDICATED TRADING LOGS TAB (from Client Menu) */}
          {section === "logs" && (
            <div className="space-y-5 cb-fade-in">
              <section className="rounded-3xl border border-white/10 border-t-2 border-t-emerald-500 bg-[#050507] p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-widest text-emerald-400">Live Activity</p>
                    <h1 className="font-display text-xl font-black text-white">Trading Logs</h1>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => go("certificates")}
                      className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-1.5 text-xs font-bold text-amber-200 hover:bg-amber-500/20"
                    >
                      Certificates ({certificatesList.length}) →
                    </button>
                    {tickwireReady && (
                      <button
                        type="button"
                        disabled={resetBusy || preview || botRunning}
                        onClick={async () => {
                          if (preview) return;
                          setResetBusy(true);
                          try {
                            const r = await memberFetch(api("/owner/tickwire-engine/reset-stats"), { method: "POST" });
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
                              setWorkerNotice("Displayed stats and logs cleared. Records are kept.");
                              void refreshTickwire();
                            } else {
                              setWorkerNotice("Could not reset stats right now. Please try again.");
                            }
                          } finally {
                            setResetBusy(false);
                          }
                        }}
                        className="rounded-xl border border-white/15 bg-white/[0.04] px-3 py-1.5 text-xs font-bold text-zinc-300 transition hover:border-red-500/50 hover:text-white disabled:opacity-50"
                      >
                        {resetBusy ? "Resetting..." : "Reset Stats"}
                      </button>
                    )}
                  </div>
                </div>

                <div className="mt-4 max-h-[65vh] space-y-2 overflow-y-auto pr-1 text-xs">
                  {(() => {
                    const cleanEvents = (tickwireEngine?.events || [])
                      .filter((ev) => !ev.eventType.includes(".") && ev.eventType !== "ROUTERLAB_FALLBACK")
                      .slice(0, 40);
                    if (cleanEvents.length === 0) {
                      return (
                        <p className="rounded-2xl border border-white/[0.06] bg-black/60 py-8 text-center text-zinc-500">
                          No trading activity recorded yet. Start the bot from Dashboard to see live executions here.
                        </p>
                      );
                    }
                    return cleanEvents.map((ev) => {
                      const raw = (ev.message || "")
                        .replace(/\bTickwire\b/gi, "Coyn Booster")
                        .replace(/\bRouterLab\b/gi, "AI Guard");
                      const isProfitEvent =
                        ev.eventType === "FAST_SCALP_PROFIT_CLOSED" ||
                        ev.eventType === "TRAIL_SL_UPDATED" ||
                        ev.eventType === "USD_BREAK_EVEN_UPDATED" ||
                        ev.eventType === "TARGET_HIT";
                      const isStatusEvent =
                        ev.eventType === "WORKER_STARTED" ||
                        ev.eventType === "WORKER_STOPPED";
                      const friendlyTitle =
                        ev.eventType === "FAST_SCALP_PROFIT_CLOSED"
                          ? "FAST SCALP PROFIT"
                          : ev.eventType === "ORDER_ACKNOWLEDGED" || ev.eventType === "ORDER_SUBMITTED"
                            ? "TRADE EXECUTED"
                            : ev.eventType === "TRAIL_SL_UPDATED"
                              ? "PROFIT PROTECTED"
                              : ev.eventType === "USD_BREAK_EVEN_UPDATED"
                                ? "BREAKEVEN LOCKED"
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
                        <div
                          key={ev.id}
                          className="rounded-xl border border-white/[0.07] bg-[#08090c] px-3.5 py-3 shadow-inner"
                        >
                          <div className="flex items-center justify-between gap-2 text-[10px]">
                            <span className="inline-flex items-center gap-1.5">
                              <span
                                className={`h-1.5 w-1.5 rounded-full ${
                                  isProfitEvent
                                    ? "bg-emerald-400"
                                    : isStatusEvent
                                      ? "bg-zinc-400"
                                      : "bg-red-400"
                                }`}
                              />
                              <span
                                className={`font-extrabold tracking-wider ${
                                  isProfitEvent
                                    ? "text-emerald-300"
                                    : isStatusEvent
                                      ? "text-zinc-200"
                                      : "text-red-300"
                                }`}
                              >
                                {friendlyTitle}
                              </span>
                            </span>
                            <span className="font-mono text-[10px] text-zinc-500">
                              {new Date(ev.createdAt).toLocaleTimeString()}
                            </span>
                          </div>
                          <p className="mt-1 leading-relaxed text-zinc-300">{friendlyMsg}</p>
                        </div>
                      );
                    });
                  })()}
                </div>
              </section>
            </div>
          )}

          {/* PROFIT TARGET REACHED CERTIFICATE POP-UP MODAL */}
          {certPopupCert && (
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Profit target reached"
              className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
            >
              <div className="w-full max-w-sm rounded-3xl border border-emerald-500/45 border-t-2 border-t-emerald-400 bg-[#07090b] p-6 text-center shadow-[0_24px_70px_-20px_rgba(16,185,129,0.55)]">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-emerald-500/40 bg-emerald-500/15 text-emerald-300">
                  <Award className="h-7 w-7" />
                </div>
                <p className="mt-4 text-[10px] font-extrabold uppercase tracking-[0.18em] text-emerald-400">
                  Profit Target Reached
                </p>
                <h2 className="mt-1 font-display text-xl font-black text-white">
                  +{certPopupCert.profitMade.toFixed(2)} {certPopupCert.currency}
                </h2>
                <p className="mt-2 text-xs leading-relaxed text-zinc-300">
                  Your bot stopped after reaching your verified profit target on <strong className="text-white">{certPopupCert.symbol}</strong>. Check your profit certificate now.
                </p>
                <div className="mt-5 flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setCertPopupCert(null);
                      go("certificates");
                    }}
                    className="h-11 w-full rounded-xl bg-emerald-600 text-xs font-extrabold uppercase tracking-wider text-white transition hover:bg-emerald-500"
                  >
                    Check Your Profit Certificate →
                  </button>
                  <button
                    type="button"
                    onClick={() => setCertPopupCert(null)}
                    className="h-10 w-full rounded-xl border border-white/15 bg-white/[0.04] text-xs font-semibold text-zinc-300 hover:text-white"
                  >
                    Close
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* DEDICATED CERTIFICATES VIEW */}
          {section === "certificates" && (
            <div className="space-y-5 cb-fade-in">
              <section className="rounded-3xl border border-red-500/30 border-t-2 border-t-red-600 bg-gradient-to-b from-[#17090d] via-[#0e0d11] to-[#0a0a0d] p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-widest text-red-400">Verified Trading Milestones</p>
                    <h1 className="font-display text-xl font-black text-white">Your Certificates</h1>
                  </div>
                  <button
                    type="button"
                    onClick={() => go("dashboard")}
                    className="cw-secondary"
                  >
                    ← Back to Dashboard
                  </button>
                </div>

                {/* Active Profit Target Progress Card */}
                <div className="mt-4 rounded-2xl border border-white/10 bg-black/55 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">Profit Target</p>
                      <p className="mt-1 font-display text-2xl font-black text-amber-300">
                        {activeProfitTarget > 0
                          ? `${displayedSnapshot?.currency ?? "USD"} ${activeProfitTarget.toFixed(2)}`
                          : "Not Set"}
                      </p>
                    </div>
                    <span className="rounded-full border border-white/15 bg-white/[0.05] px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-zinc-200">
                      {certificatesList.length > 0
                        ? "CERTIFICATES EARNED"
                        : activeProfitTarget > 0
                          ? "IN PROGRESS"
                          : "SET ON DASHBOARD"}
                    </span>
                  </div>
                  <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full rounded-full bg-red-600 transition-all"
                      style={{ width: `${targetProgressPct}%` }}
                    />
                  </div>
                  <p className="mt-2 text-xs text-zinc-400">
                    Verified closed profit:{" "}
                    <strong className="text-zinc-200">
                      {verifiedClosedProfit !== null
                        ? `${displayedSnapshot?.currency ?? "USD"} ${verifiedClosedProfit.toFixed(2)}`
                        : "Waiting for verified broker history"}
                    </strong>
                    {activeProfitTarget > 0 ? ` / ${displayedSnapshot?.currency ?? "USD"} ${activeProfitTarget.toFixed(2)}` : ""}
                  </p>
                </div>

                {/* Earned Verified Certificates */}
                <div className="mt-4 space-y-3">
                  {certificatesList.length > 0 ? (
                    certificatesList.map((c) => (
                      <article
                        key={c.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/40 bg-gradient-to-r from-red-950/35 to-black/75 p-4"
                      >
                        <div>
                          <p className="text-[10px] font-bold uppercase tracking-widest text-amber-300">
                            Profit Target Achievement · {c.symbol}
                          </p>
                          <p className="mt-1 font-mono text-lg font-black text-emerald-300">
                            +{c.currency} {c.profitMade.toFixed(2)}
                          </p>
                          <p className="mt-0.5 text-xs text-zinc-300">
                            Target {c.currency} {c.targetAmount.toFixed(2)} · {c.wins}W / {c.losses}L ·{" "}
                            {new Date(c.createdAt).toLocaleDateString()}
                          </p>
                        </div>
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
                          className="h-10 rounded-xl border border-amber-500/60 bg-amber-500/20 px-4 text-xs font-extrabold uppercase tracking-wider text-amber-100 transition hover:bg-amber-500/30"
                        >
                          Download Certificate ↓
                        </button>
                      </article>
                    ))
                  ) : (
                    <div className="rounded-2xl border border-amber-500/35 bg-black/50 p-6 text-center">
                      <p className="text-xs font-bold uppercase tracking-widest text-amber-300">
                        COYN BOOSTER · PROFIT TARGET ACHIEVEMENT
                      </p>
                      <p className="mt-2 text-xs text-zinc-300">
                        Certificate preview unlocks after verified closed profit reaches your target and the bot has stopped.
                      </p>
                      <p className="mt-1 text-[11px] text-zinc-500">
                        Certificates are never issued for unverified targets, simulated results, or open floating P&amp;L.
                      </p>
                    </div>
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
                        : `100 Free Trial credits (${billing.controls.freeTrialMinutes}m cumulative runtime) reset automatically every ${billing.controls.freeTrialCooldownHours}h. Upgrade anytime below — charged in ZAR via Paystack. Stripe payments are coming soon.`}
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

          {/* ACCOUNT */}
          {section === "account" && (
            <div className="space-y-4 cb-fade-in">
              <ProfileCard
                preview={preview}
                user={user}
                onSaveName={onSaveName}
                onManageAccount={onManageAccount}
              />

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
        profitAmount={certModal?.profit ?? 0}
        targetAmount={certModal?.target ?? 0}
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
