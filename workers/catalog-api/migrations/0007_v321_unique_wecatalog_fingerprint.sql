-- V3.2.1 incremental D1 migration (AUD-08):
-- Migration 0002 created non-unique `idx_products_source_fingerprint`, causing 0005's
-- `CREATE UNIQUE INDEX IF NOT EXISTS idx_products_source_fingerprint` to be silently skipped.
-- Historical data contains 47 duplicate legacy fingerprint groups (preserved intact, never modified/deleted),
-- and 0 duplicates among `wecatalog:%` Collector-published products.
-- This partial unique index enforces DB-level uniqueness for all Collector-published products
-- without altering any historical record.

CREATE UNIQUE INDEX IF NOT EXISTS ux_products_wecatalog_source_fingerprint
ON products (source_fingerprint)
WHERE source_fingerprint IS NOT NULL AND source_fingerprint LIKE 'wecatalog:%';
