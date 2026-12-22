-- Baseline D1 schema for `product_seo_content` (referenced by Worker LEFT JOIN).
-- Idempotent (IF NOT EXISTS) so fresh D1 databases bootstrap cleanly alongside 0000 -> latest.

CREATE TABLE IF NOT EXISTS product_seo_content (
  product_code TEXT PRIMARY KEY,
  original_title TEXT,
  original_description TEXT,
  display_title TEXT,
  short_subtitle TEXT,
  product_overview TEXT,
  material_details_json TEXT,
  size_note TEXT,
  care_note TEXT,
  order_information TEXT,
  how_to_ask TEXT,
  service_note TEXT,
  seo_title TEXT,
  seo_description TEXT,
  image_alt TEXT,
  content_status TEXT,
  model_provider TEXT,
  model_name TEXT,
  content_version TEXT,
  warnings_json TEXT,
  created_at TEXT,
  updated_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_product_seo_content_status ON product_seo_content (content_status);
