-- V3.0.2 incremental D1 performance indexes for linmuse-products-staging.
-- Purely additive (CREATE INDEX IF NOT EXISTS), backward-compatible with V3.0 Worker #20.
-- Targets:
--   1. Unfiltered & single-category date sorting (Newest / Oldest) without TEMP B-TREE
--   2. Layered Related Products candidate retrieval (sub+brand -> sub -> cat) without CASE TEMP B-TREE
--   3. Sitemap pagination & exact product_code lookup / covering COUNT(*)

CREATE INDEX IF NOT EXISTS idx_products_visible_date_sort
ON products (
  status,
  is_active,
  COALESCE(NULLIF(imported_at, ''), created_at) DESC,
  product_code DESC
);

CREATE INDEX IF NOT EXISTS idx_products_visible_cat_date_sort
ON products (
  status,
  is_active,
  category,
  COALESCE(NULLIF(imported_at, ''), created_at) DESC,
  product_code DESC
);

CREATE INDEX IF NOT EXISTS idx_products_visible_cat_sub_date_sort
ON products (
  status,
  is_active,
  category,
  subcategory,
  COALESCE(NULLIF(imported_at, ''), created_at) DESC,
  product_code DESC
);

CREATE INDEX IF NOT EXISTS idx_products_visible_cat_sub_brand_date_sort
ON products (
  status,
  is_active,
  category,
  subcategory,
  brand,
  COALESCE(NULLIF(imported_at, ''), created_at) DESC,
  product_code DESC
);

CREATE INDEX IF NOT EXISTS idx_products_visible_code
ON products (
  status,
  is_active,
  product_code
);
