-- Review and apply in staging first, after a backup, using the backend DB role.
CREATE TABLE IF NOT EXISTS cb_support_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL,
  subject text NOT NULL,
  message text NOT NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'resolved')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cb_support_member_created ON cb_support_tickets(user_id, created_at);
ALTER TABLE cb_support_tickets ENABLE ROW LEVEL SECURITY;
-- No anonymous/client policies. Server-only authorized DB role; API scopes by Clerk user ID.
