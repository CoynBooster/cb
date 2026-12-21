-- Optional server-role staging migration; runtime ensures identical DDL. No data export/delete.
BEGIN;
CREATE TABLE IF NOT EXISTS public.cb_vps_workers (
  user_id uuid PRIMARY KEY, account_number text NOT NULL, server text NOT NULL, symbol text NOT NULL,
  token_hash text NOT NULL UNIQUE, stopped boolean NOT NULL DEFAULT true, generation integer NOT NULL DEFAULT 1,
  report jsonb, received_at timestamptz, created_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE public.cb_vps_workers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cb_vps_workers FROM anon,authenticated;
CREATE TABLE IF NOT EXISTS public.cb_vps_commands (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES public.cb_vps_workers(user_id),
  generation integer NOT NULL, kind text NOT NULL, state text NOT NULL DEFAULT 'queued',
  reviewed boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL,
  delivered_at timestamptz, result jsonb);
ALTER TABLE public.cb_vps_commands ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cb_vps_commands FROM anon,authenticated;
CREATE INDEX IF NOT EXISTS cb_vps_commands_owner ON public.cb_vps_commands(user_id,created_at);
COMMIT;
