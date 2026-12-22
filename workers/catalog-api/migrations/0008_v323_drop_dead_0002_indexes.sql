-- V3.2.3 (AUD-29): Drop confirmed dead/redundant 0002 indexes on legacy `category` & `catalog_sort_key`.
-- Every active catalog/filter/related query since V3.1.4 uses the 0006 `taxonomy_l1/l2/l3` & `COALESCE(NULLIF(imported_at,''), created_at)` indexes.
-- Dropping these 3 unused indexes reduces D1 write amplification and database storage overhead without affecting any live query plan.
-- Rollback: re-create with `CREATE INDEX IF NOT EXISTS ...` from migrations/0002_catalog_indexes.sql.

DROP INDEX IF EXISTS idx_products_visible_catalog_sort;
DROP INDEX IF EXISTS idx_products_visible_category_catalog_sort;
DROP INDEX IF EXISTS idx_products_visible_category;
