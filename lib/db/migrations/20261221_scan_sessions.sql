-- Additive bounded scan-session state; no old records deleted.
BEGIN;
CREATE TABLE IF NOT EXISTS public.cb_vps_scan_sessions (
 user_id uuid PRIMARY KEY REFERENCES public.cb_vps_workers(user_id), id uuid NOT NULL DEFAULT gen_random_uuid(),
 generation integer NOT NULL, worker_boot_id uuid NOT NULL, requested_lots double precision NOT NULL,
 state text NOT NULL DEFAULT 'scanning', started_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL,
 last_bar bigint, last_reason text);
ALTER TABLE public.cb_vps_scan_sessions ADD COLUMN IF NOT EXISTS run_until_stop boolean NOT NULL DEFAULT false;
ALTER TABLE public.cb_vps_scan_sessions ADD COLUMN IF NOT EXISTS repeat_enabled boolean NOT NULL DEFAULT false;
ALTER TABLE public.cb_vps_scan_sessions ADD COLUMN IF NOT EXISTS active_entry uuid;
ALTER TABLE public.cb_vps_scan_sessions ADD COLUMN IF NOT EXISTS last_watch timestamptz;
ALTER TABLE public.cb_vps_scan_sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cb_vps_scan_sessions FROM anon,authenticated;
COMMIT;
