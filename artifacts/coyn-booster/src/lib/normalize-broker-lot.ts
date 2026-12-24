/**
 * Round a broker-declared minimum volume up to its supported step.
 * Returns null for missing or invalid broker specifications; never invents a default lot.
 */
export function normalizeBrokerMinimumLot(minVolume: number, volumeStep: number): number | null {
  if (!Number.isFinite(minVolume) || minVolume <= 0 || !Number.isFinite(volumeStep) || volumeStep <= 0) {
    return null;
  }
  const steps = Math.ceil(minVolume / volumeStep - 1e-9);
  const precision = Math.min(8, Math.max(0, (String(volumeStep).split(".")[1] || "").length));
  const lot = Number((steps * volumeStep).toFixed(precision));
  return Number.isFinite(lot) && lot >= minVolume ? lot : null;
}

/** Returns a plain-language problem with a chosen lot, or null when the broker accepts it. Never adjusts the lot. */
export function brokerLotProblem(lot: number, minVolume: number, maxVolume: number, volumeStep: number): string | null {
  if (![lot, minVolume, maxVolume, volumeStep].every((n) => Number.isFinite(n) && n > 0)) return "Lot or broker volume rules are unavailable.";
  if (lot < minVolume - 1e-9) return `Lot ${lot} is below the broker minimum ${minVolume}.`;
  if (lot > maxVolume + 1e-9) return `Lot ${lot} is above the broker maximum ${maxVolume}.`;
  const steps = lot / volumeStep;
  if (Math.abs(steps - Math.round(steps)) > 1e-6) return `Lot ${lot} must be in steps of ${volumeStep}.`;
  return null;
}

/** Estimates the price-risk at the initial stop for one or more broker-valid orders. */
export function estimateStopRiskAmount(input: {
  stopDistance: number;
  tickSize: number;
  tickValue: number;
  volumePerOrder: number;
  tickets: number;
}): number | null {
  const { stopDistance, tickSize, tickValue, volumePerOrder, tickets } = input;
  if (
    ![stopDistance, tickSize, tickValue, volumePerOrder, tickets].every((value) => Number.isFinite(value) && value > 0) ||
    !Number.isInteger(tickets)
  ) {
    return null;
  }
  const risk = (stopDistance / tickSize) * tickValue * volumePerOrder * tickets;
  return Number.isFinite(risk) && risk >= 0 ? risk : null;
}

export interface AutoLotInput {
  balance: number;
  equity: number;
  freeMargin: number;
  leverage: number;
  /** Share of the account (percent) that all orders of one entry may lose at their stop loss. */
  riskPercent: number;
  tickets: number;
  stopDistance: number;
  price: number;
  tickSize: number;
  /** Account-currency loss of one lot for one tick. */
  tickValue: number;
  minVolume: number;
  maxVolume: number;
  volumeStep: number;
}

/**
 * Sizes each order so the stop losses together cost about riskPercent of the account and
 * new margin stays under 30% of free margin. Falls back to the broker minimum for small accounts.
 */
export function computeAutoLot(input: AutoLotInput): { lot: number; note: string } | { lot: null; note: string } {
  const { balance, equity, freeMargin, leverage, riskPercent, tickets, stopDistance, price, tickSize, tickValue, minVolume, maxVolume, volumeStep } = input;
  const positive = [balance, equity, leverage, riskPercent, stopDistance, price, tickSize, tickValue, minVolume, maxVolume, volumeStep];
  if (!positive.every((n) => Number.isFinite(n) && n > 0) || !Number.isFinite(freeMargin)) {
    return { lot: null, note: "Auto lot could not read the account or symbol values." };
  }
  const orders = Math.max(1, Math.floor(tickets));
  const lossPerLot = (stopDistance / tickSize) * tickValue;
  const marginPerLot = ((price / tickSize) * tickValue) / leverage;
  const byRisk = (Math.min(balance, equity) * (riskPercent / 100)) / orders / lossPerLot;
  const byMargin = (Math.max(0, freeMargin) * 0.3) / orders / marginPerLot;
  if (byMargin < minVolume) return { lot: null, note: "Free margin is too low for the broker minimum lot." };
  if (byRisk < minVolume) {
    return { lot: null, note: `The broker minimum lot would exceed the ${riskPercent}% stop-loss risk limit.` };
  }
  const decimals = Math.min(8, (String(volumeStep).split(".")[1] || "").length);
  const stepped = Number((Math.floor(Math.min(byRisk, byMargin, maxVolume) / volumeStep + 1e-9) * volumeStep).toFixed(decimals));
  if (stepped < minVolume) return { lot: null, note: "No broker-valid lot fits the current balance and margin limits." };
  return { lot: stepped, note: `Auto lot ${stepped}.` };
}
