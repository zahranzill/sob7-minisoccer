-- 0005_auth_sessions_and_rate_limits.sql
-- Tabel session server-side yang aman dan pelacakan percobaan login (rate limiting)

CREATE TABLE IF NOT EXISTS auth_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  ip_address TEXT NULL,
  user_agent TEXT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_auth_sessions_user_id ON auth_sessions (user_id);
CREATE INDEX IF NOT EXISTS idx_auth_sessions_expires_at ON auth_sessions (expires_at);

CREATE TABLE IF NOT EXISTS login_attempts (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  scope TEXT NOT NULL,
  key TEXT NOT NULL,
  attempted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT login_attempts_scope_chk CHECK (scope IN ('phone', 'ip'))
);

CREATE INDEX IF NOT EXISTS idx_login_attempts_scope_key_time
  ON login_attempts (scope, key, attempted_at DESC);

GRANT ALL PRIVILEGES ON TABLE auth_sessions, login_attempts TO app_migrator;
GRANT ALL PRIVILEGES ON SEQUENCE login_attempts_id_seq TO app_migrator;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE auth_sessions, login_attempts TO app_rw;
GRANT USAGE, SELECT ON SEQUENCE login_attempts_id_seq TO app_rw;

GRANT SELECT ON TABLE login_attempts TO readonly_report;
