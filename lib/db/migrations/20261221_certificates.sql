-- Apply with the backend database owner's migration role after a backup.
-- No existing trading records are deleted or rewritten.
CREATE TABLE IF NOT EXISTS cb_certificate_publications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL,
  session_id text NOT NULL,
  public_record jsonb NOT NULL,
  consented_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS cb_certificate_member_session
  ON cb_certificate_publications(user_id, session_id);
ALTER TABLE cb_certificate_publications ENABLE ROW LEVEL SECURITY;
-- Access through the authenticated backend only. Do not grant client DB roles
-- access; the backend must use a dedicated server role authorized for this table.
ALTER TABLE cb_mt5_bridges ALTER COLUMN market_mode SET DEFAULT 'metals_crypto';
ALTER TABLE cb_mt5_bridges ALTER COLUMN active_symbol SET DEFAULT 'XAUUSDm';
