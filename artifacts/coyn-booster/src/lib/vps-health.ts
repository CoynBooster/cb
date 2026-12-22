/** Browser freshness is independent of the last successful API response's online flag. */
export function vpsReportFresh(at: string | null | undefined, now: number): boolean {
  const time = at ? Date.parse(at) : NaN;
  return Number.isFinite(time) && Number.isFinite(now) && now >= time && now - time < 45000;
}

/** Use server clock + elapsed monotonic time; phone wall-clock skew cannot keep
 * a healthy worker offline or make stale reports fresh. Request start time is
 * deliberately used, conservatively including the network round-trip. */
export function workerConnectionStatus(sample: {
  online: boolean;
  serverTimeMs?: number;
  worker: null | { received_at: string | null; report: null | { mt5Connected: boolean } };
} | null, requestStarted: number | null, monotonicNow: number, wallNow: number, unavailable = false) {
  if (unavailable) return { online: false, label: "STATUS UNAVAILABLE" };
  if (!sample || requestStarted === null) return { online: false, label: "CHECKING WORKER" };
  const elapsed = monotonicNow - requestStarted;
  const serverNow = sample.serverTimeMs === undefined ? wallNow : sample.serverTimeMs + elapsed;
  const fresh = Number.isFinite(elapsed) && elapsed >= 0 && elapsed < 45000
    && sample.online && vpsReportFresh(sample.worker?.received_at, serverNow);
  if (!fresh) return { online: false, label: "WORKER OFFLINE" };
  if (sample.worker?.report?.mt5Connected !== true) return { online: false, label: "MT5 DISCONNECTED" };
  return { online: true, label: "WORKER CONNECTED" };
}

/** Durable server session, never tied to member page visibility or a component timer. */
export function scanSessionActive(session: {state:string;expires_at:string;run_until_stop?:boolean}|null|undefined,online:boolean,now:number) {
  return online && session?.state==='scanning' && (session.run_until_stop===true || Date.parse(session.expires_at)>now);
}
