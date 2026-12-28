import { useEffect, useState } from "react";
import {
  createSandboxState,
  flattenAllSandboxPositions,
  SANDBOX_SYMBOL_SPECS,
  stepSandboxEngine,
  type SandboxEngineState,
  type SandboxScenario,
} from "@/lib/scalper-engine/sandbox-engine";
import { RISK_MODE_POLICIES, type RiskMode } from "@/lib/scalper-engine/pre-trade-hook";

const SCENARIO_OPTIONS: Array<{ id: SandboxScenario; label: string }> = [
  { id: "BREAKOUT_SPIKE", label: "Breakout & Trailing" },
  { id: "NORMAL_RANGE", label: "Choppy Range" },
  { id: "SPREAD_SPIKE_PAUSE", label: "Wide Spread / Spike" },
  { id: "PROFIT_FLOOR_TEST", label: "Profit Floor Hit" },
  { id: "DAILY_DRAWDOWN_TEST", label: "Daily Drawdown Lock" },
];

const SYMBOLS = Object.keys(SANDBOX_SYMBOL_SPECS);

export function SandboxEnginePanel() {
  const [symbol, setSymbol] = useState("XAUUSD");
  const [riskMode, setRiskMode] = useState<RiskMode>("LOW_RISK");
  const [scenario, setScenario] = useState<SandboxScenario>("BREAKOUT_SPIKE");
  const [profitLockPct, setProfitLockPct] = useState(60);
  const [engine, setEngine] = useState<SandboxEngineState>(() =>
    createSandboxState({
      symbol: "XAUUSD",
      startingBalance: 1000,
      riskMode: "LOW_RISK",
      scenario: "BREAKOUT_SPIKE",
      profitLockRatio: 0.6,
    }),
  );

  useEffect(() => {
    if (!engine.running) return;
    const timer = window.setInterval(() => {
      setEngine((prev) => (prev.running ? stepSandboxEngine(prev) : prev));
    }, 650);
    return () => window.clearInterval(timer);
  }, [engine.running]);

  function resetWith(overrides?: {
    symbol?: string;
    riskMode?: RiskMode;
    scenario?: SandboxScenario;
    profitLockPct?: number;
  }) {
    const nextSymbol = overrides?.symbol ?? symbol;
    const nextMode = overrides?.riskMode ?? riskMode;
    const nextScenario = overrides?.scenario ?? scenario;
    const nextLockPct = overrides?.profitLockPct ?? profitLockPct;
    setEngine(
      createSandboxState({
        symbol: nextSymbol,
        startingBalance: 1000,
        riskMode: nextMode,
        scenario: nextScenario,
        profitLockRatio: nextLockPct / 100,
      }),
    );
  }

  function handleStart() {
    setEngine((prev) => {
      if (prev.vault.vaultTriggeredReason) {
        const fresh = createSandboxState({
          symbol,
          startingBalance: 1000,
          riskMode,
          scenario,
          profitLockRatio: profitLockPct / 100,
        });
        return { ...fresh, running: true, killSwitchActive: false };
      }
      return {
        ...prev,
        running: true,
        killSwitchActive: false,
        riskMode,
        scenario,
        vaultConfig: { ...prev.vaultConfig, profitLockRatio: profitLockPct / 100 },
      };
    });
  }

  function handleStop() {
    setEngine((prev) => ({ ...prev, running: false }));
  }

  function handleFlattenAll() {
    setEngine((prev) =>
      flattenAllSandboxPositions(prev, "Operator Emergency Flatten All / Kill Switch", true),
    );
  }

  const floatingPnl = engine.positions.reduce((sum, p) => sum + p.floatingPnl, 0);
  const equity = engine.lastVaultEval.floatingEquity;
  const vault = engine.vault;
  const policy = RISK_MODE_POLICIES[engine.riskMode];

  // Progress bar scale: dailyLossFloor -> max(highWaterMarkBalance, equity, startingBalance + 25)
  const scaleMin = vault.dailyLossFloor;
  const scaleMax = Math.max(vault.highWaterMarkBalance, equity, vault.startingBalance + 25);
  const range = Math.max(1, scaleMax - scaleMin);
  const floorPct = Math.min(100, Math.max(0, ((vault.protectedProfitFloor - scaleMin) / range) * 100));
  const equityPct = Math.min(100, Math.max(0, ((equity - scaleMin) / range) * 100));

  const gateTone =
    engine.lastPreTrade.decision === "allow"
      ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
      : engine.lastPreTrade.decision === "hold"
        ? "border-amber-500/40 bg-amber-500/10 text-amber-200"
        : "border-red-500/40 bg-red-500/10 text-red-300";

  return (
    <section className="cw-panel space-y-5 cb-fade-in" aria-label="Profit Vault and Sandbox Simulator">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="cw-eyebrow">ADMIN / MENTOR SANDBOX · NO BROKER ORDERS SENT</p>
          <h2 className="mt-1 text-lg font-bold text-white">
            Profit Vault, Two-Stage Trail &amp; Dual-Mode Simulator
          </h2>
          <p className="cw-help mt-1">
            Test Low-Risk Mode vs High-Risk Controlled Rapid Basket Mode, High-Water Mark Profit Lock,
            Stage 1 Breakeven + Stage 2 Dynamic Trailing, Regime Gatekeeper, and Emergency Flatten All
            locally before enabling Tickwire demo order execution.
          </p>
        </div>
        <span
          className={`rounded-full border px-3 py-1 text-xs font-bold ${
            engine.running
              ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
              : engine.killSwitchActive
                ? "border-red-500/50 bg-red-500/15 text-red-300"
                : "border-white/15 bg-white/5 text-zinc-300"
          }`}
        >
          {engine.running
            ? "SIMULATOR RUNNING"
            : engine.vault.vaultTriggeredReason === "PROFIT_FLOOR_HIT"
              ? "VAULT FLOOR TRIGGERED"
              : engine.vault.vaultTriggeredReason === "DAILY_DRAWDOWN_LIMIT"
                ? "DAILY LOCK ACTIVE"
                : engine.killSwitchActive
                  ? "KILL SWITCH FLATTENED"
                  : "SANDBOX IDLE"}
        </span>
      </div>

      {/* Controls row */}
      <div className="grid gap-3 md:grid-cols-4">
        <label className="grid gap-1 text-xs font-semibold text-zinc-300">
          <span>Instrument</span>
          <select
            value={symbol}
            onChange={(e) => {
              setSymbol(e.target.value);
              resetWith({ symbol: e.target.value });
            }}
            className="h-10 rounded-xl border border-white/15 bg-black/80 px-3 text-xs text-white outline-none focus:border-red-500"
          >
            {SYMBOLS.map((sym) => (
              <option key={sym} value={sym}>
                {sym}
              </option>
            ))}
          </select>
        </label>

        <label className="grid gap-1 text-xs font-semibold text-zinc-300">
          <span>Risk Mode</span>
          <select
            value={riskMode}
            onChange={(e) => {
              const next = e.target.value as RiskMode;
              setRiskMode(next);
              setEngine((prev) => ({ ...prev, riskMode: next }));
            }}
            className="h-10 rounded-xl border border-white/15 bg-black/80 px-3 text-xs text-white outline-none focus:border-red-500"
          >
            <option value="LOW_RISK">Low-Risk Mode (Max 2, No Stacking)</option>
            <option value="HIGH_RISK_BASKET">High-Risk Rapid Basket (Hard Caps)</option>
          </select>
        </label>

        <label className="grid gap-1 text-xs font-semibold text-zinc-300">
          <span>Market Scenario</span>
          <select
            value={scenario}
            onChange={(e) => {
              const next = e.target.value as SandboxScenario;
              setScenario(next);
              setEngine((prev) => ({ ...prev, scenario: next }));
            }}
            className="h-10 rounded-xl border border-white/15 bg-black/80 px-3 text-xs text-white outline-none focus:border-red-500"
          >
            {SCENARIO_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>

        <label className="grid gap-1 text-xs font-semibold text-zinc-300">
          <span>Profit Lock Floor: {profitLockPct}%</span>
          <input
            type="range"
            min={50}
            max={70}
            step={5}
            value={profitLockPct}
            onChange={(e) => {
              const next = Number(e.target.value);
              setProfitLockPct(next);
              setEngine((prev) => ({
                ...prev,
                vaultConfig: { ...prev.vaultConfig, profitLockRatio: next / 100 },
              }));
            }}
            className="mt-2 accent-red-500"
          />
        </label>
      </div>

      {/* Action buttons */}
      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          className="cw-primary"
          disabled={engine.running}
          onClick={handleStart}
        >
          Start Bot
        </button>
        <button
          type="button"
          className="cw-secondary"
          disabled={!engine.running}
          onClick={handleStop}
        >
          Stop Bot
        </button>
        <button
          type="button"
          className="rounded-xl border border-red-500/60 bg-red-600/20 px-4 py-2 text-xs font-bold text-red-200 transition hover:bg-red-600/35"
          onClick={handleFlattenAll}
        >
          Emergency Flatten All
        </button>
        <button
          type="button"
          className="cw-secondary"
          disabled={engine.running}
          onClick={() =>
            setEngine((prev) => stepSandboxEngine({ ...prev, running: true, killSwitchActive: false }))
          }
        >
          Step +1 Tick
        </button>
        <button type="button" className="cw-secondary" onClick={() => resetWith()}>
          Reset Sandbox
        </button>
      </div>

      {/* Live metrics grid */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <div className="rounded-xl border border-white/10 bg-black/45 p-3">
          <p className="text-[11px] uppercase tracking-wider text-zinc-400">Closed Balance</p>
          <p className="mt-1 text-base font-bold text-white">${vault.closedBalance.toFixed(2)}</p>
        </div>
        <div className="rounded-xl border border-white/10 bg-black/45 p-3">
          <p className="text-[11px] uppercase tracking-wider text-zinc-400">Live Equity</p>
          <p className="mt-1 text-base font-bold text-white">${equity.toFixed(2)}</p>
        </div>
        <div className="rounded-xl border border-white/10 bg-black/45 p-3">
          <p className="text-[11px] uppercase tracking-wider text-zinc-400">Floating P&amp;L</p>
          <p
            className={`mt-1 text-base font-bold ${
              floatingPnl > 0 ? "text-emerald-400" : floatingPnl < 0 ? "text-red-400" : "text-zinc-200"
            }`}
          >
            {floatingPnl >= 0 ? "+" : ""}${floatingPnl.toFixed(2)}
          </p>
        </div>
        <div className="rounded-xl border border-emerald-500/25 bg-emerald-950/20 p-3">
          <p className="text-[11px] uppercase tracking-wider text-emerald-300">Protected Floor</p>
          <p className="mt-1 text-base font-bold text-emerald-200">
            ${vault.protectedProfitFloor.toFixed(2)}
          </p>
          <p className="text-[11px] text-emerald-300/80">
            Peak ${vault.highWaterMarkBalance.toFixed(2)}
          </p>
        </div>
        <div className="rounded-xl border border-white/10 bg-black/45 p-3">
          <p className="text-[11px] uppercase tracking-wider text-zinc-400">
            {engine.symbol} Quote
          </p>
          <p className="mt-1 text-base font-bold text-white">{engine.price}</p>
          <p className="text-[11px] text-zinc-400">
            Spread {engine.spreadPoints} pts · ADX {engine.adx.toFixed(0)}
          </p>
        </div>
      </div>

      {/* Profit Vault Floor Bar */}
      <div className="space-y-2 rounded-xl border border-white/10 bg-black/40 p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-white">Profit Vault Floor Monitor</span>
          <span className="text-zinc-400">
            Daily Lock Floor: ${vault.dailyLossFloor.toFixed(2)} · Protected Floor: $
            {vault.protectedProfitFloor.toFixed(2)} · Locked Profit: +$
            {engine.lastVaultEval.lockedProfitAmount.toFixed(2)}
          </span>
        </div>
        <div className="relative h-3 w-full overflow-hidden rounded-full bg-zinc-900">
          <div
            className="h-full rounded-full bg-gradient-to-r from-red-600 via-amber-500 to-emerald-500 transition-all duration-300"
            style={{ width: `${equityPct}%` }}
          />
          <div
            title={`Protected Profit Floor ($${vault.protectedProfitFloor.toFixed(2)})`}
            className="absolute top-0 h-full w-0.5 bg-white shadow-[0_0_8px_#fff]"
            style={{ left: `${floorPct}%` }}
          />
        </div>
      </div>

      {/* Regime Gatekeeper & Pre-Trade Hook status */}
      <div className="grid gap-3 md:grid-cols-2">
        <div className="rounded-xl border border-white/10 bg-black/40 p-3.5 text-xs">
          <div className="flex items-center justify-between gap-2">
            <strong className="text-white">Regime Gatekeeper</strong>
            <span className="rounded-full border border-white/15 bg-white/5 px-2.5 py-0.5 text-[11px] font-semibold text-zinc-200">
              {engine.lastRegime.session} ({String(engine.lastRegime.sastHour).padStart(2, "0")}:00 SAST)
            </span>
          </div>
          <p className="mt-1.5 text-zinc-300">{engine.lastRegime.reason}</p>
        </div>

        <div className="rounded-xl border border-white/10 bg-black/40 p-3.5 text-xs">
          <div className="flex items-center justify-between gap-2">
            <strong className="text-white">Fail-Closed Pre-Trade Hook</strong>
            <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold uppercase ${gateTone}`}>
              {engine.lastPreTrade.decision}
            </span>
          </div>
          <p className="mt-1.5 text-zinc-300">
            {engine.lastPreTrade.reason} (Cap: {policy.maxConcurrentPositions} pos, max{" "}
            {policy.maxLotMultiplier}x lot)
          </p>
        </div>
      </div>

      {/* Open Positions Table */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs">
          <h3 className="font-bold text-white">
            Open Positions ({engine.positions.length} / {policy.maxConcurrentPositions})
          </h3>
          <span className="text-zinc-400">
            Closed: {engine.closedTrades} ({engine.winningTrades} wins)
          </span>
        </div>
        {engine.positions.length === 0 ? (
          <p className="rounded-xl border border-white/10 bg-black/30 px-3.5 py-3 text-xs text-zinc-400">
            No open sandbox positions. Press Start Bot or Step +1 Tick to observe entries and two-stage trailing.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-white/10 bg-black/35">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-white/10 text-[11px] uppercase text-zinc-400">
                <tr>
                  <th className="px-3 py-2">Ticket</th>
                  <th className="px-3 py-2">Side</th>
                  <th className="px-3 py-2">Lot</th>
                  <th className="px-3 py-2">Entry</th>
                  <th className="px-3 py-2">Current SL</th>
                  <th className="px-3 py-2">Protection Stage</th>
                  <th className="px-3 py-2 text-right">Floating P&amp;L</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5 text-zinc-200">
                {engine.positions.map((pos) => (
                  <tr key={pos.id}>
                    <td className="px-3 py-2 font-mono">{pos.id}</td>
                    <td className="px-3 py-2 font-semibold">{pos.side}</td>
                    <td className="px-3 py-2">{pos.lotSize.toFixed(2)}</td>
                    <td className="px-3 py-2">{pos.entryPrice}</td>
                    <td className="px-3 py-2 font-mono text-amber-200">{pos.stopLoss}</td>
                    <td className="px-3 py-2">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                          pos.trailStage === "DYNAMIC_TRAIL"
                            ? "bg-emerald-500/20 text-emerald-300"
                            : pos.trailStage === "BREAKEVEN_LOCK"
                              ? "bg-sky-500/20 text-sky-300"
                              : "bg-white/10 text-zinc-300"
                        }`}
                      >
                        {pos.trailStage === "DYNAMIC_TRAIL"
                          ? "Stage 2: Dynamic Trail"
                          : pos.trailStage === "BREAKEVEN_LOCK"
                            ? "Stage 1: Breakeven"
                            : "Initial Hard SL"}
                      </span>
                    </td>
                    <td
                      className={`px-3 py-2 text-right font-semibold ${
                        pos.floatingPnl >= 0 ? "text-emerald-400" : "text-red-400"
                      }`}
                    >
                      {pos.floatingPnl >= 0 ? "+" : ""}${pos.floatingPnl.toFixed(2)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Trade & Protection Event Log */}
      <div className="space-y-1.5">
        <h3 className="text-xs font-bold text-white">Trade &amp; Protection Log</h3>
        <ul className="max-h-44 space-y-1 overflow-y-auto rounded-xl border border-white/10 bg-black/40 p-3 font-mono text-[11px] text-zinc-300">
          {engine.logs.map((entry) => (
            <li key={entry.id} className="flex gap-2">
              <span className="shrink-0 text-zinc-500">T+{entry.tick}</span>
              <span className="shrink-0 font-bold text-red-400">[{entry.kind}]</span>
              <span>{entry.message}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
