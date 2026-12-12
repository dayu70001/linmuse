ALTER TABLE shared_selections ADD COLUMN expires_at INTEGER;

UPDATE shared_selections
SET expires_at = created_at + 86400000
WHERE expires_at IS NULL;

CREATE INDEX IF NOT EXISTS shared_selections_expires_idx
  ON shared_selections(expires_at);

CREATE TABLE IF NOT EXISTS selection_rate_limits (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ip_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
) STRICT;

CREATE INDEX IF NOT EXISTS selection_rate_limits_ip_created_idx
  ON selection_rate_limits(ip_hash, created_at);

CREATE INDEX IF NOT EXISTS selection_rate_limits_expires_idx
  ON selection_rate_limits(expires_at);
