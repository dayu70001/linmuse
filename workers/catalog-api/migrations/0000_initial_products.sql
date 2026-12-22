-- Baseline D1 schema for `products` (authoritative DDL matching production linmuse-products-staging).
-- Idempotent (IF NOT EXISTS) so fresh D1 databases bootstrap cleanly from 0000 -> latest without affecting existing DBs.

CREATE TABLE IF NOT EXISTS products (
  product_code TEXT PRIMARY KEY,
  slug TEXT UNIQUE,
  title TEXT,
  description TEXT,
  category TEXT,
  subcategory TEXT,
  brand TEXT,
  model TEXT,
  gender TEXT,
  color TEXT,
  main_thumbnail_url TEXT,
  main_image_url TEXT,
  gallery_thumbnail_urls TEXT,
  gallery_image_urls TEXT,
  source_album_url TEXT,
  source_fingerprint TEXT,
  import_batch_id TEXT,
  imported_at TEXT,
  created_at TEXT,
  status TEXT,
  is_active INTEGER
);

CREATE INDEX IF NOT EXISTS idx_products_product_code ON products (product_code);
CREATE INDEX IF NOT EXISTS idx_products_slug ON products (slug);
CREATE INDEX IF NOT EXISTS idx_products_imported_at ON products (imported_at);
CREATE INDEX IF NOT EXISTS idx_products_brand_status_active ON products (brand, status, is_active);
CREATE INDEX IF NOT EXISTS idx_products_category_status_active_imported ON products (category, status, is_active, imported_at);
CREATE INDEX IF NOT EXISTS idx_products_model_status_active ON products (model, status, is_active);
CREATE INDEX IF NOT EXISTS idx_products_subcategory_status_active ON products (subcategory, status, is_active);
