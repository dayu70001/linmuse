CREATE TABLE IF NOT EXISTS shared_selections (
  token TEXT PRIMARY KEY NOT NULL,
  created_at INTEGER NOT NULL,
  product_count INTEGER NOT NULL CHECK (product_count BETWEEN 1 AND 200),
  version INTEGER NOT NULL CHECK (version = 1),
  product_codes TEXT NOT NULL CHECK (json_valid(product_codes) AND json_array_length(product_codes) = product_count)
) STRICT;

CREATE INDEX IF NOT EXISTS shared_selections_created_idx ON shared_selections(created_at);
