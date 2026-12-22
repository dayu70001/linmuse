-- V3.1.4 incremental D1 read-optimization migration for linmuse-products-staging.
-- Purely additive (CREATE INDEX IF NOT EXISTS / CREATE TABLE IF NOT EXISTS),
-- 100% backward-compatible with existing 8,127+ products and Collector V1.1 publish API.

-- 1. Related Products Tier 2 (same taxonomy_id leaf, sorted by recency + product_code DESC)
--    Eliminates 1.9M rows/day full-leaf scans & TEMP B-TREE sorts.
CREATE INDEX IF NOT EXISTS idx_products_visible_tax_id_date_sort
ON products (
  status,
  is_active,
  taxonomy_id,
  COALESCE(NULLIF(imported_at, ''), created_at) DESC,
  product_code DESC
);

-- 2. Brand-filtered catalog list & covering brand aggregation
CREATE INDEX IF NOT EXISTS idx_products_visible_brand_date_sort
ON products (
  status,
  is_active,
  brand,
  COALESCE(NULLIF(imported_at, ''), created_at) DESC,
  product_code DESC
);

-- 3. L1 + Brand filtered catalog list & covering per-L1 brand aggregation
CREATE INDEX IF NOT EXISTS idx_products_visible_tax_l1_brand_date_sort
ON products (
  status,
  is_active,
  taxonomy_l1_id,
  brand,
  COALESCE(NULLIF(imported_at, ''), created_at) DESC,
  product_code DESC
);

-- 4. L2 + Brand filtered catalog list & covering per-L2 brand aggregation
CREATE INDEX IF NOT EXISTS idx_products_visible_tax_l2_brand_date_sort
ON products (
  status,
  is_active,
  taxonomy_l2_id,
  brand,
  COALESCE(NULLIF(imported_at, ''), created_at) DESC,
  product_code DESC
);

-- 5. L3 + Brand filtered catalog list & covering per-L3 brand aggregation
CREATE INDEX IF NOT EXISTS idx_products_visible_tax_l3_brand_date_sort
ON products (
  status,
  is_active,
  taxonomy_l3_id,
  brand,
  COALESCE(NULLIF(imported_at, ''), created_at) DESC,
  product_code DESC
);

-- 6. Precomputed global catalog stats cache (1-row cold read for /filters, /sitemap-products?meta=1, and fixed COUNTs)
CREATE TABLE IF NOT EXISTS catalog_stats_cache (
  stat_key TEXT PRIMARY KEY,
  payload TEXT NOT NULL,
  epoch TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
