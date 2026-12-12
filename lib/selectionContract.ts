export { SHARE_LIMIT, PRODUCT_LOOKUP_LIMIT, PRODUCT_CODE, SELECTION_TOKEN } from "./selectionPolicy.mjs";

export type SelectionProduct = {
  product_code: string;
  slug: string;
  title_en: string;
  main_thumbnail_url: string | null;
};

export type SharedSelection = { total: number; products: SelectionProduct[] };
