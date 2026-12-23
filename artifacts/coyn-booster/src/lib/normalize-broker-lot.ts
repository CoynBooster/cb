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
