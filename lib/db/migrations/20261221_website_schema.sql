-- Generated baseline from ensureWebsiteSchema in site-api.server.ts.
-- Review on staging; no data export, destructive operation, or auth schema change.
BEGIN;
CREATE TABLE IF NOT EXISTS public.cb_site_support (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL,
      subject text NOT NULL, message text NOT NULL,
      status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','in_progress','resolved')),
      created_at timestamptz NOT NULL DEFAULT now());
      ALTER TABLE public.cb_site_support ENABLE ROW LEVEL SECURITY;
      REVOKE ALL ON public.cb_site_support FROM anon, authenticated;
      CREATE INDEX IF NOT EXISTS cb_site_support_owner ON public.cb_site_support(user_id, created_at);
      CREATE TABLE IF NOT EXISTS public.cb_site_settings (id integer PRIMARY KEY CHECK(id=1), maintenance boolean NOT NULL DEFAULT false);
      INSERT INTO public.cb_site_settings(id) VALUES(1) ON CONFLICT DO NOTHING;
      ALTER TABLE public.cb_site_settings ENABLE ROW LEVEL SECURITY;
      REVOKE ALL ON public.cb_site_settings FROM anon,authenticated;
      CREATE TABLE IF NOT EXISTS public.cb_site_admins (user_id uuid PRIMARY KEY);
      ALTER TABLE public.cb_site_admins ENABLE ROW LEVEL SECURITY;
      REVOKE ALL ON public.cb_site_admins FROM anon,authenticated;
      CREATE TABLE IF NOT EXISTS public.cb_site_chart_monitors (
        user_id uuid PRIMARY KEY, account_number text NOT NULL, server text NOT NULL, symbol text NOT NULL,
        token_hash text NOT NULL UNIQUE, snapshot jsonb, received_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now());
      ALTER TABLE public.cb_site_chart_monitors ENABLE ROW LEVEL SECURITY;
      REVOKE ALL ON public.cb_site_chart_monitors FROM anon,authenticated;
      CREATE TABLE IF NOT EXISTS public.cb_site_ai_requests (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(), status text NOT NULL DEFAULT 'reserved',
        result jsonb);
      ALTER TABLE public.cb_site_ai_requests ENABLE ROW LEVEL SECURITY;
      REVOKE ALL ON public.cb_site_ai_requests FROM anon,authenticated;
      CREATE INDEX IF NOT EXISTS cb_site_ai_owner_time ON public.cb_site_ai_requests(user_id, created_at);
COMMIT;
