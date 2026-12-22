import { z } from "zod";

/** Bounded continuous scanning until the FIRST accepted entry, not an unattended trading release. */
export const startSessionSchema = z.object({ requestedLots: z.number().finite().min(0.01).max(1),
  confirmDemo: z.literal(true), sessionAndNewsReviewed: z.literal(true), repeatUntilStop: z.boolean().default(false) }).strict();
export const SESSION_DDL = `CREATE TABLE IF NOT EXISTS public.cb_vps_scan_sessions (
 user_id uuid PRIMARY KEY REFERENCES public.cb_vps_workers(user_id), id uuid NOT NULL DEFAULT gen_random_uuid(),
 generation integer NOT NULL, worker_boot_id uuid NOT NULL, requested_lots double precision NOT NULL,
 state text NOT NULL DEFAULT 'scanning', started_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL,
 last_bar bigint, last_reason text);
ALTER TABLE public.cb_vps_scan_sessions ADD COLUMN IF NOT EXISTS run_until_stop boolean NOT NULL DEFAULT false;
ALTER TABLE public.cb_vps_scan_sessions ADD COLUMN IF NOT EXISTS repeat_enabled boolean NOT NULL DEFAULT false;
ALTER TABLE public.cb_vps_scan_sessions ADD COLUMN IF NOT EXISTS active_entry uuid;
ALTER TABLE public.cb_vps_scan_sessions ADD COLUMN IF NOT EXISTS last_watch timestamptz;
ALTER TABLE public.cb_vps_scan_sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cb_vps_scan_sessions FROM anon,authenticated;`;

export function sessionTransition(input: {
 state: string; expiresAt: string | Date; generation: number; workerBootId: string; untilStop?: boolean;
}, worker: { generation: number; bootId?: string; stopped: boolean; connected: boolean }, now = Date.now()): string {
  if (input.state !== "scanning") return input.state;
  if (worker.stopped) return "stopped";
  if (!worker.connected || worker.generation !== input.generation || worker.bootId !== input.workerBootId) return "connection_lost";
  if (!input.untilStop && now >= new Date(input.expiresAt).getTime()) return "expired";
  return "scanning";
}
