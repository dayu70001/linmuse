-- V3.1 incremental D1 schema migration for Taxonomy V1.0 on linmuse-products-staging.
-- Purely additive (nullable columns + IF NOT EXISTS indexes), 100% backward-compatible with V3.0.2 Worker.

ALTER TABLE products ADD COLUMN taxonomy_id TEXT;
ALTER TABLE products ADD COLUMN taxonomy_l1_id TEXT;
ALTER TABLE products ADD COLUMN taxonomy_l2_id TEXT;
ALTER TABLE products ADD COLUMN taxonomy_l3_id TEXT;

CREATE INDEX IF NOT EXISTS idx_products_visible_tax_l1_date_sort
ON products (
  status,
  is_active,
  taxonomy_l1_id,
  COALESCE(NULLIF(imported_at, ''), created_at) DESC,
  product_code DESC
);

CREATE INDEX IF NOT EXISTS idx_products_visible_tax_l2_date_sort
ON products (
  status,
  is_active,
  taxonomy_l2_id,
  COALESCE(NULLIF(imported_at, ''), created_at) DESC,
  product_code DESC
);

CREATE INDEX IF NOT EXISTS idx_products_visible_tax_l3_date_sort
ON products (
  status,
  is_active,
  taxonomy_l3_id,
  COALESCE(NULLIF(imported_at, ''), created_at) DESC,
  product_code DESC
);

CREATE INDEX IF NOT EXISTS idx_products_visible_tax_id_brand_date_sort
ON products (
  status,
  is_active,
  taxonomy_id,
  brand,
  COALESCE(NULLIF(imported_at, ''), created_at) DESC,
  product_code DESC
);

CREATE INDEX IF NOT EXISTS idx_products_visible_tax_tree
ON products (
  status,
  is_active,
  taxonomy_l1_id,
  taxonomy_l2_id,
  taxonomy_l3_id
);
