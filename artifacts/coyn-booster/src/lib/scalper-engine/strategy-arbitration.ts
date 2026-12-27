export type StrategySide = "BUY" | "SELL";

export interface StrategyCandidateBase {
  strategyId: string;
  side: StrategySide;
  score: number;
}

export interface StrategyResolution<T extends StrategyCandidateBase> {
  selected: T | null;
  agreeingStrategyIds: string[];
  conflict: boolean;
  reason: string;
}

/**
 * Resolve independent strategy candidates without letting opposite signals trade against
 * each other. Same-side candidates produce one order from the highest-scoring strategy;
 * agreement is reported but never inflates the strategy score.
 */
export function resolveStrategyCandidates<T extends StrategyCandidateBase>(
  candidates: readonly T[],
): StrategyResolution<T> {
  const valid = candidates.filter(
    (candidate) =>
      (candidate.side === "BUY" || candidate.side === "SELL") &&
      Number.isFinite(candidate.score) &&
      candidate.score >= 0,
  );
  const buys = valid.filter((candidate) => candidate.side === "BUY");
  const sells = valid.filter((candidate) => candidate.side === "SELL");

  if (buys.length > 0 && sells.length > 0) {
    return {
      selected: null,
      agreeingStrategyIds: [],
      conflict: true,
      reason: `Conflicting enabled strategies: BUY from ${buys.map((item) => item.strategyId).join(", ")}; SELL from ${sells.map((item) => item.strategyId).join(", ")}. No entry sent.`,
    };
  }

  const sameSide = buys.length > 0 ? buys : sells;
  if (sameSide.length === 0) {
    return { selected: null, agreeingStrategyIds: [], conflict: false, reason: "No enabled strategy produced a setup." };
  }

  const ranked = [...sameSide].sort(
    (a, b) => b.score - a.score || a.strategyId.localeCompare(b.strategyId),
  );
  const selected = ranked[0];
  const agreeingStrategyIds = ranked.map((candidate) => candidate.strategyId);
  return {
    selected,
    agreeingStrategyIds,
    conflict: false,
    reason:
      ranked.length === 1
        ? `${selected.strategyId} selected alone.`
        : `${ranked.length} enabled strategies agree ${selected.side}; ${selected.strategyId} leads by score. One entry only.`,
  };
}
