import { cleanProductDescription } from "@/lib/cleanProductDescription";
import {
  ALL_CATEGORY,
  HOME_FEATURED_CATEGORIES,
  cleanTaxonomyValue,
  isVisibleTaxonomyValue,
  sortBrands,
  sortCategories,
  canonicalizeBrand,
} from "@/lib/catalogTaxonomy";
import {
  buildNonEmptyTaxonomyTree,
  getTaxonomyNode,
  resolveLegacyCategoryToL1Id,
  resolveLegacySubcategoryToTaxonomyIds,
  TAXONOMY_L1_TO_DISPLAY_NAME,
} from "@/lib/taxonomyV1";
import type {
  CatalogActiveFilters,
  CatalogCollectionResult,
  CatalogFilters,
  CatalogFilterOptions,
  CatalogProduct,
  CatalogProductsResult,
  CatalogSeoContent,
} from "@/lib/products";

type D1ListProduct = {
  product_code?: string;
  slug?: string;
  title?: string;
  category?: string;
  subcategory?: string | null;
  taxonomy_id?: string | null;
  taxonomy_l1_id?: string | null;
  taxonomy_l2_id?: string | null;
  taxonomy_l3_id?: string | null;
  brand?: string | null;
  model?: string | null;
  gender?: string | null;
  color?: string | null;
  main_thumbnail_url?: string | null;
  imported_at?: string | null;
  // Cleaned display title joined from product_seo_content. null when no SEO
  // row has been published for this product yet — the list card then falls
  // back to `title` (products.title from D1).
  seo_display_title?: string | null;
};

type D1SeoContentRaw = {
  display_title?: string | null;
  short_subtitle?: string | null;
  product_overview?: string | null;
  material_details?: string[] | null;
  size_note?: string | null;
  care_note?: string | null;
  order_information?: string[] | null;
  how_to_ask?: string | null;
  service_note?: string | null;
  seo_title?: string | null;
  seo_description?: string | null;
  image_alt?: string | null;
  content_status?: string | null;
  content_version?: string | null;
  updated_at?: string | null;
};

type D1DetailProduct = D1ListProduct & {
  description?: string | null;
  main_image_url?: string | null;
  gallery_thumbnail_urls?: string[] | string | null;
  gallery_image_urls?: string[] | string | null;
  created_at?: string | null;
  status?: string | null;
  is_active?: boolean | number | null;
  seo_content?: D1SeoContentRaw | null;
};

type D1CatalogResponse = {
  products?: D1ListProduct[];
  total?: number;
  page?: number;
  pageSize?: number;
  totalPages?: number;
};

type D1FiltersResponse = {
  categories?: string[];
  subcategories?: string[];
  brands?: string[];
  models?: string[];
  taxonomyCounts?: Record<string, number>;
};

export function isD1WorkerProductSource() {
  return process.env.PRODUCT_SOURCE === "d1-worker";
}

function apiBase() {
  return (process.env.PRODUCT_API_BASE || "http://127.0.0.1:8787").replace(/\/+$/, "");
}

function clean(value: unknown) {
  return String(value || "").trim();
}

function parsePage(value: CatalogFilters["page"]) {
  return Math.max(1, Number(value || 1) || 1);
}

const NEW_ARRIVALS_TOTAL_LIMIT = 199;
const REVALIDATE_CATALOG_SECONDS = 120;
const REVALIDATE_LATEST_SECONDS = 120;
const REVALIDATE_PRODUCT_SECONDS = 1800;
const REVALIDATE_RELATED_SECONDS = 3600;
const REVALIDATE_FILTERS_SECONDS = 600;

export class CatalogApiError extends Error {
  status: number;
  retryable: boolean;

  constructor(message: string, status: number, retryable: boolean) {
    super(message);
    this.name = "CatalogApiError";
    this.status = status;
    this.retryable = retryable;
  }
}

const FALLBACK_CACHE_MAX = 500;
const FALLBACK_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const fallbackCache = new Map<string, { value: unknown; expiresAt: number }>();

function getFallbackCache<T>(key: string): T | undefined {
  const entry = fallbackCache.get(key);
  if (!entry) return undefined;
  if (entry.expiresAt <= Date.now()) {
    fallbackCache.delete(key);
    return undefined;
  }
  fallbackCache.delete(key);
  fallbackCache.set(key, entry);
  return entry.value as T;
}

function setFallbackCache(key: string, value: unknown): void {
  if (fallbackCache.has(key)) fallbackCache.delete(key);
  fallbackCache.set(key, { value, expiresAt: Date.now() + FALLBACK_CACHE_TTL_MS });
  while (fallbackCache.size > FALLBACK_CACHE_MAX) {
    const oldest = fallbackCache.keys().next().value;
    if (oldest === undefined) break;
    fallbackCache.delete(oldest);
  }
}

function newestTime(product: CatalogProduct) {
  return Date.parse(product.imported_at || product.created_at || "") || 0;
}

function productCodeNumber(product: CatalogProduct) {
  const match = String(product.product_code || "").match(/^LM-(APP|BAG|SHO|ACC|WAT|FRA)-(\d+)$/);
  return match ? Number(match[2]) : 0;
}

// Real "latest first" order: the imported_at/created_at timestamp set at
// import time is the reliable signal. product_code's numeric suffix is only
// a same-category tiebreaker — different categories keep independent SKU
// counters (Apparel's runs far ahead of Shoes/Watches/Bags), so sorting by
// that number first would always bury the other categories.
function sortNewestProducts(products: CatalogProduct[]) {
  return [...products].sort((a, b) => {
    const timeDiff = newestTime(b) - newestTime(a);
    if (timeDiff !== 0) return timeDiff;
    const codeDiff = productCodeNumber(b) - productCodeNumber(a);
    if (codeDiff !== 0) return codeDiff;
    return String(b.product_code || "").localeCompare(String(a.product_code || ""));
  });
}

function isClearlyWrongShoesProduct(product: CatalogProduct) {
  if (product.category !== "Shoes") return false;

  const title = String(product.title_en || "").toLowerCase();
  const apparelSignals = [
    "short sleeve",
    "shorts set",
    "t-shirt",
    "shirt",
    "pants",
    "hoodie",
    "sweater",
    "knitwear",
    "jacket",
    "coat",
    "vest",
    "polo",
  ];

  return apparelSignals.some((word) => title.includes(word));
}

function removeClearlyWrongProducts(products: CatalogProduct[]) {
  return products.filter((product) => !isClearlyWrongShoesProduct(product));
}

function normalizeArray(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter((item): item is string => typeof item === "string" && item.length > 0);
  if (typeof value === "string" && value.trim()) {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string" && item.length > 0) : [];
    } catch {
      return [];
    }
  }
  return [];
}

async function fetchJson<T>(path: string, options: { revalidate?: number; allowStaleFallback?: boolean } = {}): Promise<T> {
  const serviceToken = process.env.PRODUCT_API_TOKEN;
  if (!serviceToken?.trim()) {
    throw new CatalogApiError("Missing required server environment variable: PRODUCT_API_TOKEN", 500, false);
  }

  const allowStale = options.allowStaleFallback !== false;

  try {
    const response = await fetch(`${apiBase()}${path}`, {
      headers: {
        "x-linmuse-service-token": serviceToken,
      },
      ...(options.revalidate ? { next: { revalidate: options.revalidate } } : { cache: "no-store" as const }),
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) {
      const text = await response.text().catch(() => "");
      const status = response.status;
      // Never serve stale data for a genuine 404 Not Found or 400 Bad Request (prevents leaking deleted/draft items).
      if (status === 404 || status === 400 || status === 401 || status === 403) {
        if (status === 404) fallbackCache.delete(path);
        throw new CatalogApiError(
          `D1 product API failed: ${status}${text ? ` ${text.slice(0, 240)}` : ""}`,
          status,
          false,
        );
      }
      // Transient upstream error (500/502/503/504/429): serve cached valid public response if available.
      if (allowStale) {
        const stale = getFallbackCache<T>(path);
        if (stale !== undefined) return stale;
      }
      throw new CatalogApiError(
        `D1 product API failed: ${status}${text ? ` ${text.slice(0, 240)}` : ""}`,
        status,
        true,
      );
    }
    const data = (await response.json()) as T;
    if (allowStale) setFallbackCache(path, data);
    return data;
  } catch (error) {
    if (error instanceof CatalogApiError) throw error;
    if (allowStale) {
      const stale = getFallbackCache<T>(path);
      if (stale !== undefined) return stale;
    }
    throw new CatalogApiError(
      error instanceof Error ? `D1 product API network error: ${error.message}` : "D1 product API unavailable",
      503,
      true,
    );
  }
}

function emptyD1CatalogResult(
  page: number,
  pageSize: number,
  filters: CatalogActiveFilters,
  filterOptions: CatalogFilterOptions,
): CatalogProductsResult {
  return {
    products: [],
    total: 0,
    page: Math.max(1, page),
    pageSize,
    totalPages: 1,
    filters,
    filterOptions,
  };
}

function queryString(params: Record<string, string | number | null | undefined>) {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    const text = clean(value);
    if (text && text !== ALL_CATEGORY) search.set(key, text);
  });
  const value = search.toString();
  return value ? `?${value}` : "";
}

function normalizeCategory(value: unknown) {
  const category = cleanTaxonomyValue(typeof value === "string" ? value : "");
  return isVisibleTaxonomyValue(category) ? category : "Products";
}

function sortModels(models: string[]) {
  return [...new Set(models.map(cleanTaxonomyValue).filter(isVisibleTaxonomyValue))].sort((a, b) =>
    a.localeCompare(b),
  );
}

function mapSeoContent(raw: D1SeoContentRaw | null | undefined): CatalogSeoContent | null {
  if (!raw || typeof raw !== "object") return null;
  const display = clean(raw.display_title);
  if (!display) return null; // worker returns null when no row was joined
  const arr = (v: string[] | null | undefined): string[] => Array.isArray(v) ? v.map((s) => clean(s)).filter(Boolean) : [];
  return {
    display_title: display,
    short_subtitle: clean(raw.short_subtitle),
    product_overview: clean(raw.product_overview),
    material_details: arr(raw.material_details),
    size_note: clean(raw.size_note),
    care_note: clean(raw.care_note),
    order_information: arr(raw.order_information),
    how_to_ask: clean(raw.how_to_ask),
    service_note: clean(raw.service_note),
    seo_title: clean(raw.seo_title),
    seo_description: clean(raw.seo_description),
    image_alt: clean(raw.image_alt),
    content_status: clean(raw.content_status) || undefined,
    content_version: clean(raw.content_version) || undefined,
    updated_at: clean(raw.updated_at) || undefined,
  };
}

// Build a CatalogSeoContent partial from a list row that only carries one column
// (seo_display_title). The other fields are filled in for the type but unused by
// card components — `display_title` is the only thing list cards need.
function mapListSeoContent(row: D1ListProduct): CatalogSeoContent | null {
  const display = clean(row.seo_display_title || "");
  if (!display) return null;
  return {
    display_title: display,
    short_subtitle: "",
    product_overview: "",
    material_details: [],
    size_note: "",
    care_note: "",
    order_information: [],
    how_to_ask: "",
    service_note: "",
    seo_title: "",
    seo_description: "",
    image_alt: "",
  };
}

function mapD1Product(row: D1ListProduct | D1DetailProduct): CatalogProduct {
  const gallery = normalizeArray((row as D1DetailProduct).gallery_image_urls);
  const thumbnails = normalizeArray((row as D1DetailProduct).gallery_thumbnail_urls);
  const mainImage = clean((row as D1DetailProduct).main_image_url) || gallery[0] || clean(row.main_thumbnail_url) || null;
  const mainThumbnail = clean(row.main_thumbnail_url) || thumbnails[0] || mainImage;

  return {
    product_code: clean(row.product_code),
    slug: clean(row.slug || row.product_code).toLowerCase(),
    category: normalizeCategory(row.category),
    subcategory: clean(row.subcategory) || null,
    taxonomy_id: clean(row.taxonomy_id) || null,
    taxonomy_l1_id: clean(row.taxonomy_l1_id) || null,
    taxonomy_l2_id: clean(row.taxonomy_l2_id) || null,
    taxonomy_l3_id: clean(row.taxonomy_l3_id) || null,
    brand: clean(row.brand) || null,
    color: clean(row.color) || null,
    model: clean(row.model) || null,
    title_en: clean(row.title || row.product_code || "Selected Product"),
    title_cn: null,
    description_en: cleanProductDescription(clean((row as D1DetailProduct).description)),
    sizes_display: null,
    colors_display: null,
    moq: null,
    delivery_time: null,
    main_image_url: mainImage,
    main_thumbnail_url: mainThumbnail,
    gallery_image_urls: gallery.length > 0 ? gallery : mainImage ? [mainImage] : [],
    gallery_thumbnail_urls: thumbnails.length > 0 ? thumbnails : mainThumbnail ? [mainThumbnail] : [],
    image_count: gallery.length || thumbnails.length || null,
    status: clean((row as D1DetailProduct).status) || "published",
    is_active: (row as D1DetailProduct).is_active === 0 ? false : true,
    is_featured: null,
    badge: "New",
    imported_at: clean(row.imported_at) || null,
    created_at: clean((row as D1DetailProduct).created_at) || null,
    // Detail responses carry a full seo_content bundle; list responses carry
    // only seo_display_title. Prefer the bundle when present, fall back to the
    // partial built from the single list column.
    seo_content: mapSeoContent((row as D1DetailProduct).seo_content) || mapListSeoContent(row as D1ListProduct),
  };
}

function normalizeActiveFilters(filters: CatalogFilters, filterOptions: CatalogFilterOptions): CatalogActiveFilters {
  const l1Id = resolveLegacyCategoryToL1Id(filters.category);
  const canonicalCategory = l1Id ? TAXONOMY_L1_TO_DISPLAY_NAME[l1Id] : cleanTaxonomyValue(filters.category || "");
  const category = canonicalCategory && (l1Id || filterOptions.categories.includes(canonicalCategory)) ? canonicalCategory : ALL_CATEGORY;
  const subcategory = clean(filters.subcategory);
  const rawBrand = clean(filters.brand);
  const canonicalBrand = rawBrand ? canonicalizeBrand(rawBrand) : "";
  const brand = canonicalBrand && filterOptions.brands.includes(canonicalBrand)
    ? canonicalBrand
    : rawBrand && filterOptions.brands.includes(rawBrand)
      ? rawBrand
      : "";
  const model = clean(filters.model);

  return {
    category,
    subcategory,
    brand,
    model: model && filterOptions.models.includes(model) ? model : "",
    search: clean(filters.search),
  };
}

function productMatchesTaxonomyIds(product: CatalogProduct, nodeIds: string[]): boolean {
  if (nodeIds.length === 0) return true;
  const l1 = product.taxonomy_l1_id || resolveLegacyCategoryToL1Id(product.category);
  const l2 = product.taxonomy_l2_id || null;
  const l3 = product.taxonomy_l3_id || null;
  for (const id of nodeIds) {
    const node = getTaxonomyNode(id);
    if (!node) continue;
    if (node.level === 1 && l1 === node.id) return true;
    if (node.level === 2 && l2 === node.id) return true;
    if (node.level === 3 && l3 === node.id) return true;
  }
  return false;
}

function collectTaxonomyCountsFromProducts(products: CatalogProduct[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const p of products) {
    const l1 = p.taxonomy_l1_id || resolveLegacyCategoryToL1Id(p.category);
    if (l1) counts[l1] = (counts[l1] || 0) + 1;
    if (p.taxonomy_l2_id) counts[p.taxonomy_l2_id] = (counts[p.taxonomy_l2_id] || 0) + 1;
    if (p.taxonomy_l3_id) counts[p.taxonomy_l3_id] = (counts[p.taxonomy_l3_id] || 0) + 1;
  }
  return counts;
}

function resolveIncomingTaxonomyFilterIds(filters: CatalogFilters, scopeCategory: string): { ids: string[]; hadInput: boolean } {
  const parse = (value?: string | null): string[] => {
    try {
      const parsed = JSON.parse(value || "[]");
      return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string" && x.length > 0) : [];
    } catch {
      return [];
    }
  };
  const out = new Set<string>();
  let hadInput = false;
  for (const id of parse(filters.taxonomy)) {
    hadInput = true;
    if (getTaxonomyNode(id)) out.add(id);
  }
  for (const cat of parse(filters.categories)) {
    hadInput = true;
    const l1 = resolveLegacyCategoryToL1Id(cat);
    if (l1) out.add(l1);
  }
  for (const raw of parse(filters.subcategories)) {
    hadInput = true;
    try {
      const pair = JSON.parse(raw);
      if (Array.isArray(pair) && pair.length === 2 && typeof pair[0] === "string" && typeof pair[1] === "string") {
        for (const id of resolveLegacySubcategoryToTaxonomyIds(pair[0], pair[1])) out.add(id);
      }
    } catch {
      // ignore malformed legacy pair
    }
  }
  if (!hadInput && filters.subcategory) {
    const mapped = resolveLegacySubcategoryToTaxonomyIds(scopeCategory, filters.subcategory);
    if (mapped.length > 0) {
      hadInput = true;
      for (const id of mapped) out.add(id);
    }
  }
  return { ids: [...out], hadInput };
}

export async function getD1FilterOptions(category = ALL_CATEGORY): Promise<CatalogFilterOptions> {
  const requestedCategory = cleanTaxonomyValue(category || "") || ALL_CATEGORY;
  const scopeL1Id = requestedCategory !== ALL_CATEGORY ? resolveLegacyCategoryToL1Id(requestedCategory) : null;
  const categoryQuery = scopeL1Id ? queryString({ category: scopeL1Id }) : "";
  // Single /filters request already includes global categories + taxonomyCounts + scoped brands.
  const filterResp = await fetchJson<D1FiltersResponse>(`/filters${categoryQuery}`, {
    revalidate: REVALIDATE_FILTERS_SECONDS,
  }).catch((): D1FiltersResponse => ({}));
  const categories = [ALL_CATEGORY, ...sortCategories((filterResp.categories || []).filter(Boolean))];

  return {
    categories,
    subcategories: filterResp.subcategories || [],
    brands: sortBrands(filterResp.brands || []),
    models: sortModels(filterResp.models || []),
  };
}

async function getLimitedNewArrivalsFromD1(
  page: number,
  pageSize: number,
  filterOptions: CatalogFilterOptions,
  normalized: CatalogActiveFilters,
  scopeL1Id: string | null = null,
): Promise<CatalogProductsResult> {
  let rows: CatalogProduct[] = [];

  if (normalized.category === ALL_CATEGORY) {
    // Single indexed /latest call (replaces 5 per-category fan-out calls).
    const response = await fetchJson<D1CatalogResponse>(`/latest${queryString({
      page: 1,
      pageSize: NEW_ARRIVALS_TOTAL_LIMIT,
    })}`, { revalidate: REVALIDATE_LATEST_SECONDS });
    rows = (response.products || []).map(mapD1Product);
  } else {
    const response = await fetchJson<D1CatalogResponse>(`/latest${queryString({
      category: scopeL1Id || normalized.category,
      page: 1,
      pageSize: 50,
    })}`, { revalidate: REVALIDATE_LATEST_SECONDS });
    rows = (response.products || []).map(mapD1Product);
  }

  // Global sort by true recency across the merged categories — this is what
  // makes "All" reflect the real import order instead of category slots.
  const cleanRows = removeClearlyWrongProducts(sortNewestProducts(rows)).slice(0, NEW_ARRIVALS_TOTAL_LIMIT)
    .filter((product) => {
      const search = normalized.search.toLowerCase();
      return (!normalized.subcategory || product.subcategory === normalized.subcategory)
        && (!normalized.brand || product.brand === normalized.brand)
        && (!normalized.model || product.model === normalized.model)
        && (!search || `${product.product_code} ${product.title_en} ${product.seo_content?.display_title || ""}`.toLowerCase().includes(search));
    });
  const total = cleanRows.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const safeOffset = (safePage - 1) * pageSize;

  return {
    products: cleanRows.slice(safeOffset, safeOffset + pageSize),
    total,
    page: safePage,
    pageSize,
    totalPages,
    filters: normalized,
    filterOptions,
  };
}

export async function getCatalogProductsFromD1(filters: CatalogFilters = {}): Promise<CatalogProductsResult> {
  const page = parsePage(filters.page);
  const pageSize = filters.pageSize || 24;
  const requestedCategory = clean(filters.category);
  const hasExplicitCategory = Boolean(requestedCategory && requestedCategory !== ALL_CATEGORY);
  const scopeL1Id = hasExplicitCategory ? resolveLegacyCategoryToL1Id(requestedCategory) : null;

  // Fast path for /new-arrivals: skip unused /filters call and fetch /latest directly.
  if (filters.onlyNew) {
    const defaultOptions: CatalogFilterOptions = {
      categories: [ALL_CATEGORY, ...HOME_FEATURED_CATEGORIES],
      subcategories: [],
      brands: [],
      models: [],
    };
    if (hasExplicitCategory && !scopeL1Id) {
      return {
        ...emptyD1CatalogResult(
          1,
          pageSize,
          { category: requestedCategory, subcategory: clean(filters.subcategory), brand: clean(filters.brand), model: clean(filters.model), search: clean(filters.search) },
          defaultOptions,
        ),
        taxonomyTree: [],
      };
    }
    const categoryDisplay = scopeL1Id ? TAXONOMY_L1_TO_DISPLAY_NAME[scopeL1Id] : ALL_CATEGORY;
    const rawBrand = clean(filters.brand);
    const canonicalBrand = rawBrand ? canonicalizeBrand(rawBrand) : "";
    const normalized: CatalogActiveFilters = {
      category: categoryDisplay,
      subcategory: clean(filters.subcategory),
      brand: canonicalBrand,
      model: clean(filters.model),
      search: clean(filters.search),
    };
    try {
      const result = await getLimitedNewArrivalsFromD1(
        1,
        250,
        defaultOptions,
        { ...normalized, search: "", brand: "", subcategory: "" },
        scopeL1Id,
      );
      const newArrivalsTree = buildNonEmptyTaxonomyTree(collectTaxonomyCountsFromProducts(result.products), scopeL1Id);
      const parse = (value?: string | null): string[] => {
        try {
          const parsed = JSON.parse(value || "[]");
          return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string" && x.length > 0) : [];
        } catch {
          return [];
        }
      };
      const brands = parse(filters.brands).map((b) => canonicalizeBrand(b)).filter(Boolean);
      const { ids: selectedTaxonomyIds, hadInput: hadTaxonomyInput } = resolveIncomingTaxonomyFilterIds(filters, normalized.category);

      const scopedRows = result.products.filter((p) => {
        const taxonomyOk = hadTaxonomyInput
          ? selectedTaxonomyIds.length > 0 && productMatchesTaxonomyIds(p, selectedTaxonomyIds)
          : !normalized.subcategory || p.subcategory === normalized.subcategory;
        const searchOk =
          !normalized.search ||
          `${p.product_code} ${p.title_en} ${p.seo_content?.display_title || ""} ${p.brand || ""} ${p.model || ""}`
            .toLowerCase()
            .includes(normalized.search.toLowerCase());
        return taxonomyOk && searchOk;
      });
      defaultOptions.brands = sortBrands(scopedRows.map((p) => p.brand || ""));
      if (normalized.brand && !defaultOptions.brands.includes(normalized.brand)) {
        normalized.brand = "";
      }
      const rows = scopedRows.filter(
        (p) =>
          (!brands.length || brands.includes(canonicalizeBrand(p.brand))) &&
          (!normalized.brand || canonicalizeBrand(p.brand) === normalized.brand),
      );
      if (filters.sort === "oldest") rows.reverse();
      const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
      const safePage = Math.min(page, totalPages);
      return {
        ...result,
        products: rows.slice((safePage - 1) * pageSize, safePage * pageSize),
        page: safePage,
        pageSize,
        total: rows.length,
        totalPages,
        filters: normalized,
        filterOptions: defaultOptions,
        taxonomyTree: newArrivalsTree,
      };
    } catch (error) {
      if (error instanceof CatalogApiError && error.retryable) throw error;
      return { ...emptyD1CatalogResult(page, pageSize, normalized, defaultOptions), taxonomyTree: [] };
    }
  }

  // Single /filters call fetches global taxonomyCounts plus brands scoped to active taxonomy/category/search.
  const filterResp = await fetchJson<D1FiltersResponse>(
    `/filters${queryString({
      category: scopeL1Id || "",
      subcategory: filters.subcategory,
      taxonomy: filters.taxonomy,
      categories: filters.categories,
      subcategories: filters.subcategories,
      search: filters.search,
    })}`,
    { revalidate: REVALIDATE_FILTERS_SECONDS },
  ).catch((): D1FiltersResponse => ({}));

  const categories = [ALL_CATEGORY, ...sortCategories((filterResp.categories || []).filter(Boolean))];
  const initialOptions: CatalogFilterOptions = {
    categories,
    subcategories: filterResp.subcategories || [],
    brands: sortBrands(filterResp.brands || []),
    models: sortModels(filterResp.models || []),
  };
  const globalTaxonomyCounts = filterResp.taxonomyCounts || {};
  const taxonomyTree = buildNonEmptyTaxonomyTree(globalTaxonomyCounts, scopeL1Id);

  if (hasExplicitCategory && !scopeL1Id) {
    return {
      ...emptyD1CatalogResult(
        1,
        pageSize,
        { category: requestedCategory, subcategory: clean(filters.subcategory), brand: clean(filters.brand), model: clean(filters.model), search: clean(filters.search) },
        initialOptions,
      ),
      taxonomyTree,
    };
  }

  if (scopeL1Id === "fragrances" && !(globalTaxonomyCounts["fragrances"] > 0)) {
    return {
      ...emptyD1CatalogResult(
        1,
        pageSize,
        { category: "Fragrances", subcategory: "", brand: "", model: "", search: clean(filters.search) },
        { ...initialOptions, subcategories: [], brands: [], models: [] },
      ),
      taxonomyTree,
    };
  }

  const normalized = normalizeActiveFilters(filters, initialOptions);

  let response: D1CatalogResponse;
  try {
    response = await fetchJson<D1CatalogResponse>(`/catalog${queryString({
      category: scopeL1Id || "",
      subcategory: normalized.subcategory,
      taxonomy: filters.taxonomy,
      brand: normalized.brand,
      model: normalized.model,
      search: normalized.search,
      page,
      pageSize,
      categories: filters.categories,
      subcategories: filters.subcategories,
      brands: filters.brands,
      sort: filters.sort,
    })}`, { revalidate: REVALIDATE_CATALOG_SECONDS });
  } catch (error) {
    if (error instanceof CatalogApiError && error.retryable) throw error;
    return { ...emptyD1CatalogResult(page, pageSize, normalized, initialOptions), taxonomyTree };
  }

  return {
    products: (response.products || []).map(mapD1Product).filter((product) => product.product_code && product.slug),
    total: Number(response.total || 0),
    page: Number(response.page || page),
    pageSize: Number(response.pageSize || pageSize),
    totalPages: Number(response.totalPages || Math.max(1, Math.ceil(Number(response.total || 0) / pageSize))),
    filters: normalized,
    filterOptions: initialOptions,
    taxonomyTree,
  };
}

export async function getCatalogCollectionProductsFromD1({
  category,
  subcategories,
  page = 1,
  pageSize = 24,
}: {
  category: string;
  subcategories: string[];
  page?: number | string | null;
  pageSize?: number;
}): Promise<CatalogCollectionResult> {
  const requestedPage = parsePage(page);
  const safePageSize = Math.max(1, Math.min(50, pageSize));
  const scopeL1Id = resolveLegacyCategoryToL1Id(category);
  const taxonomyIds = [...new Set(
    subcategories
      .map(clean)
      .filter(Boolean)
      .flatMap((sub) => resolveLegacySubcategoryToTaxonomyIds(category, sub)),
  )].sort();

  if (!scopeL1Id || taxonomyIds.length === 0) {
    return { products: [], total: 0, page: 1, pageSize: safePageSize, totalPages: 1 };
  }

  try {
    // Single indexed /catalog call via canonical Taxonomy V1.0 IDs (0 /filters calls, 0 multi-page fan-out).
    const response = await fetchJson<D1CatalogResponse>(`/catalog${queryString({
      category: scopeL1Id,
      taxonomy: JSON.stringify(taxonomyIds),
      page: requestedPage,
      pageSize: safePageSize,
    })}`, { revalidate: REVALIDATE_CATALOG_SECONDS });

    const products = (response.products || [])
      .map(mapD1Product)
      .filter((product) => product.product_code && product.slug);
    const total = Number(response.total || 0);
    const totalPages = Math.max(1, Number(response.totalPages || Math.ceil(total / safePageSize) || 1));
    const safePage = Math.min(requestedPage, totalPages);

    return {
      products,
      total,
      page: Number(response.page || safePage),
      pageSize: Number(response.pageSize || safePageSize),
      totalPages,
    };
  } catch (error) {
    if (error instanceof CatalogApiError && error.retryable) throw error;
    return { products: [], total: 0, page: 1, pageSize: safePageSize, totalPages: 1 };
  }
}

export async function getCatalogProductBySlugFromD1(slugOrCode: string) {
  const product = await fetchJson<D1DetailProduct>(`/product/${encodeURIComponent(slugOrCode)}`, { revalidate: REVALIDATE_PRODUCT_SECONDS });
  return mapD1Product(product);
}

export async function getHomeCategoryLatestFromD1(category: string | null, limit = 12): Promise<CatalogProduct[]> {
  if (!isD1WorkerProductSource()) return [];
  const safeLimit = Math.max(1, Math.min(25, limit));
  const scopeL1Id = category ? resolveLegacyCategoryToL1Id(category) : null;
  const response = await fetchJson<D1CatalogResponse>(
    `/latest${queryString({ category: scopeL1Id || category || "", page: 1, pageSize: safeLimit })}`,
    { revalidate: REVALIDATE_LATEST_SECONDS },
  );
  return removeClearlyWrongProducts(
    (response.products || []).map(mapD1Product).filter((p) => p.product_code && p.slug),
  ).slice(0, safeLimit);
}

export async function getRelatedProductsFromD1(code: string) {
  if (!isD1WorkerProductSource()) return [];
  try {
    const response = await fetchJson<D1CatalogResponse>(`/related${queryString({ code })}`, {
      revalidate: REVALIDATE_RELATED_SECONDS,
    });
    return (response.products || []).map(mapD1Product);
  } catch {
    // Never fail the product detail page if related products are temporarily unavailable.
    return [];
  }
}
