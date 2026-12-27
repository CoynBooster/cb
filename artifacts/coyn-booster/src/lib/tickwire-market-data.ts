import type { TickwireCandle } from "./tickwire-execution.server";

export function finitePositive(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

/** Broker-local timestamps without offsets must never be guessed to be UTC. */
export function utcTimeMs(value: unknown): number {
  return typeof value === "string" && /(?:Z|[+-]\d{2}:\d{2})$/i.test(value) ? Date.parse(value) : Number.NaN;
}

export function validBar(bar: TickwireCandle, size: number): boolean {
  return Number.isSafeInteger(bar.time) && bar.time > 0 && bar.time % size === 0 &&
    [bar.open, bar.high, bar.low, bar.close].every(finitePositive) &&
    bar.low <= Math.min(bar.open, bar.close) && bar.high >= Math.max(bar.open, bar.close);
}
