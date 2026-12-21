/** Browser freshness is independent of the last successful API response's online flag. */
export function vpsReportFresh(at: string | null | undefined, now: number): boolean {
  const time = at ? Date.parse(at) : NaN;
  return Number.isFinite(time) && Number.isFinite(now) && now >= time && now - time < 45000;
}
