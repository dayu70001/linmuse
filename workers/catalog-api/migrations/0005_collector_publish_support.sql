-- Collector V1.1 incremental D1 migration for linmuse-products-staging.
-- Purely additive (CREATE TABLE IF NOT EXISTS / CREATE INDEX IF NOT EXISTS),
-- 100% backward-compatible with existing 7,835 products and public read traffic.

CREATE TABLE IF NOT EXISTS publish_identities (
  source_fingerprint TEXT PRIMARY KEY,
  product_code TEXT NOT NULL UNIQUE,
  slug TEXT NOT NULL UNIQUE,
  r2_folder TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS product_code_sequences (
  prefix TEXT PRIMARY KEY,
  last_num INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS catalog_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

INSERT OR IGNORE INTO catalog_meta (key, value, updated_at)
VALUES ('cache_epoch', 'v311-0', '2026-12-19T00:00:00.000Z');

CREATE UNIQUE INDEX IF NOT EXISTS idx_products_source_fingerprint
ON products (source_fingerprint)
WHERE source_fingerprint IS NOT NULL AND source_fingerprint != '';
