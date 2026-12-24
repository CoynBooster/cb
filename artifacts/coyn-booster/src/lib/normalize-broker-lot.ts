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
