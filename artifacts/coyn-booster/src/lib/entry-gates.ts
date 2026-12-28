import type { BotSwitches } from "./bot-switches";
import type { PreTradeRegimeState } from "./scalper-engine/pre-trade-hook";
import type { BabyPipsSessionId } from "./babypips-timezones";

type SessionWindowSwitches = Partial<Pick<BotSwitches, "sessionFilter" | "sessionSydney" | "sessionTokyo" | "sessionLondon" | "sessionNewYork">>;

/** Pure UTC trading-session schedule check (BabyPips-style session hours). Not a trade signal. */
export function sessionWindowOpen(nowMs: number, switches: SessionWindowSwitches): boolean {
  if (switches.sessionFilter === false) return true;
  const d = new Date(nowMs);
  const hourUtc = d.getUTCHours() + d.getUTCMinutes() / 60;
  const inWindow = (start: number, end: number) => (start < end ? hourUtc >= start && hourUtc < end : hourUtc >= start || hourUtc < end);
  const windows: Array<{ id: BabyPipsSessionId; start: number; end: number; on: boolean }> = [
    { id: "SYDNEY", start: 21, end: 6, on: switches.sessionSydney === true },
    { id: "TOKYO", start: 0, end: 9, on: switches.sessionTokyo !== false },
    { id: "LONDON", start: 7, end: 16, on: switches.sessionLondon !== false },
    { id: "NEW_YORK", start: 13, end: 22, on: switches.sessionNewYork !== false },
  ];
  return windows.some((w) => w.on && inWindow(w.start, w.end));
}

/**
 * Deterministic spread + session pre-entry gate.
 * Protects execution conditions only; never decides BUY or SELL direction.
 */
export function computeSpreadSessionGate(input: {
  spreadPoints: number;
  spreadLimit: number;
  spreadFilterEnabled: boolean;
  nowMs: number;
  switches: SessionWindowSwitches;
}): PreTradeRegimeState {
  const spreadOk = !input.spreadFilterEnabled || input.spreadPoints <= input.spreadLimit;
  const sessionOk = sessionWindowOpen(input.nowMs, input.switches);
  return {
    allowNewEntries: spreadOk && sessionOk,
    regime: !spreadOk ? "PAUSED_SPREAD" : !sessionOk ? "PAUSED_SESSION" : "AI_READY",
    reason: !spreadOk
      ? `Spread (${input.spreadPoints} pts) exceeds the configured limit (${Math.round(input.spreadLimit)} pts).`
      : !sessionOk
        ? "Outside the enabled trading session windows."
        : "Ready for AI model analysis.",
    engineLabel: "AI Brain (validated)",
  };
}
