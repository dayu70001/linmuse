import { cleanProductDescription } from "@/lib/cleanProductDescription";
import {
  ALL_CATEGORY,
  HOME_FEATURED_CATEGORIES,
  cleanTaxonomyValue,
  isVisibleTaxonomyValue,
  sortBrands,
  sortCategories,
  isAllowedSubcategoryForCategory,
  canonicalizeBrand,
} from "@/lib/catalogTaxonomy";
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
const REVALIDATE_CATALOG_SECONDS = 60;
const REVALIDATE_LATEST_SECONDS = 60;
const REVALIDATE_PRODUCT_SECONDS = 300;
const REVALIDATE_FILTERS_SECONDS = 300;

function newestTime(product: CatalogProduct) {
  return Date.parse(product.imported_at || product.created_at || "") || 0;
}

function productCodeNumber(product: CatalogProduct) {
  const match = String(product.product_code || "").match(/^LM-(APP|BAG|SHO|ACC|WAT)-(\d+)$/);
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

async function fetchJson<T>(path: string, options: { revalidate?: number } = {}): Promise<T> {
  const serviceToken = process.env.PRODUCT_API_TOKEN;
  if (!serviceToken?.trim()) {
    throw new Error("Missing required server environment variable: PRODUCT_API_TOKEN");
  }

  const response = await fetch(`${apiBase()}${path}`, {
    headers: {
      "x-linmuse-service-token": serviceToken,
    },
    ...(options.revalidate ? { next: { revalidate: options.revalidate } } : { cache: "no-store" as const }),
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new Error(`D1 product API failed: ${response.status}${text ? ` ${text.slice(0, 240)}` : ""}`);
  }
  return response.json() as Promise<T>;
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
  const rawCategory = cleanTaxonomyValue(filters.category || "");
  const category = rawCategory && filterOptions.categories.includes(rawCategory) ? rawCategory : ALL_CATEGORY;
  const subcategory = clean(filters.subcategory);
  const brand = clean(filters.brand);
  const model = clean(filters.model);

  return {
    category,
    subcategory: subcategory && filterOptions.subcategories.includes(subcategory) ? subcategory : "",
    brand: brand && filterOptions.brands.includes(brand) ? brand : "",
    model: model && filterOptions.models.includes(model) ? model : "",
    search: clean(filters.search),
  };
}

export async function getD1FilterOptions(category = ALL_CATEGORY): Promise<CatalogFilterOptions> {
  const requestedCategory = cleanTaxonomyValue(category || "") || ALL_CATEGORY;
  const categoryQuery = requestedCategory !== ALL_CATEGORY ? queryString({ category: requestedCategory }) : "";
  const [allFilters, categoryFilters] = await Promise.all([
    fetchJson<D1FiltersResponse>("/filters", { revalidate: REVALIDATE_FILTERS_SECONDS }).catch((): D1FiltersResponse => ({})),
    requestedCategory === ALL_CATEGORY
      ? Promise.resolve<D1FiltersResponse>({})
      : fetchJson<D1FiltersResponse>(`/filters${categoryQuery}`, { revalidate: REVALIDATE_FILTERS_SECONDS }).catch((): D1FiltersResponse => ({})),
  ]);
  const categories = [ALL_CATEGORY, ...sortCategories((allFilters.categories || []).filter(Boolean))];
  const activeCategory = categories.includes(requestedCategory) ? requestedCategory : ALL_CATEGORY;
  const scoped = activeCategory === ALL_CATEGORY
    ? { subcategories: [], brands: allFilters.brands || [], models: allFilters.models || [] }
    : categoryFilters;

  return {
    categories,
    subcategories: scoped.subcategories || [],
    brands: sortBrands(scoped.brands || []),
    models: sortModels(scoped.models || []),
  };
}

async function getLimitedNewArrivalsFromD1(
  page: number,
  pageSize: number,
  filterOptions: CatalogFilterOptions,
  normalized: CatalogActiveFilters,
): Promise<CatalogProductsResult> {
  const perCategoryLimit = 50;
  let rows: CatalogProduct[] = [];

  if (normalized.category === ALL_CATEGORY) {
    const visibleHomeCategories = HOME_FEATURED_CATEGORIES.filter((category) =>
      filterOptions.categories.includes(category),
    );
    const batches = await Promise.all(
      visibleHomeCategories.map(async (category) => {
        const response = await fetchJson<D1CatalogResponse>(`/latest${queryString({
          category,
          page: 1,
          pageSize: perCategoryLimit,
        })}`, { revalidate: REVALIDATE_LATEST_SECONDS });
        return (response.products || []).map(mapD1Product);
      }),
    );
    rows = batches.flat();
  } else {
    const response = await fetchJson<D1CatalogResponse>(`/latest${queryString({
      category: normalized.category,
      page: 1,
      pageSize: perCategoryLimit,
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
  const pageSize = filters.pageSize || 25;
  const requestedCategory = clean(filters.category);
  const initialOptions = await getD1FilterOptions(requestedCategory || ALL_CATEGORY);
  const groups = Object.fromEntries(await Promise.all(initialOptions.categories.filter(c => c !== ALL_CATEGORY).map(async c => {
    const options = await getD1FilterOptions(c);
    return [c, options.subcategories.filter(value => isAllowedSubcategoryForCategory(c, value))] as const;
  })));
  if (requestedCategory.toLowerCase() === "fragrances") {
    return {
      ...emptyD1CatalogResult(
        1,
        pageSize,
        { category: "Fragrances", subcategory: "", brand: "", model: "", search: clean(filters.search) },
        { ...initialOptions, subcategories: [], brands: [], models: [] },
      ),
      subcategoryGroups: groups,
    };
  }
  const normalized = normalizeActiveFilters(filters, initialOptions);
  const needsScopedBrands = Boolean(
    normalized.subcategory ||
    filters.categories ||
    filters.subcategories ||
    filters.search
  );
  if (needsScopedBrands) {
    const scopedOptions = await fetchJson<D1FiltersResponse>(`/filters${queryString({category: normalized.category, subcategory: normalized.subcategory, categories: filters.categories, subcategories: filters.subcategories, search: filters.search})}`, { revalidate: REVALIDATE_FILTERS_SECONDS }).catch((): D1FiltersResponse => ({}));
    initialOptions.brands = sortBrands(scopedOptions.brands || []);
  }
  if (filters.onlyNew) {
    try {
      const result = await getLimitedNewArrivalsFromD1(1, 250, initialOptions, { ...normalized, search: "", brand: "", subcategory: "" });
      const parse = (value?: string | null): string[] => { try { const parsed = JSON.parse(value || "[]"); return Array.isArray(parsed) ? parsed.filter(x => typeof x === "string") : []; } catch { return []; } };
      const categories = parse(filters.categories), subs = parse(filters.subcategories), brands = parse(filters.brands);
      const bagAliases: Record<string, string[]> = {
        Handbags: ["Handbags", "Handbag"],
        "Shoulder Bags": ["Shoulder Bags"],
        "Crossbody Bags": ["Crossbody Bags", "Crossbody & Shoulder Bags"],
        "Tote Bags": ["Tote Bags", "Tote"],
        "Travel Bags": ["Travel Bags", "Travel", "Keepall"],
        Backpacks: ["Backpacks", "Backpack"],
        "Wallets & Cardholders": ["Wallets & Cardholders", "Wallets & Small Leather Goods", "Wallet", "Card Holder", "Cardholder"],
        Clutches: ["Clutches", "Clutch"],
      };
      const subMatches = (p: CatalogProduct) => subs.some(raw => {
        try {
          const pair = JSON.parse(raw);
          if (!Array.isArray(pair) || pair.length !== 2) return false;
          const [owner, sub] = pair;
          if (p.category !== owner) return false;
          const allowed = owner === "Bags" ? bagAliases[sub] || [sub] : [sub];
          return allowed.includes(p.subcategory || "");
        } catch {
          return false;
        }
      });
      const scopedRows = result.products.filter(p =>
        (!(categories.length || subs.length) || categories.includes(p.category) || subMatches(p))
        && (!normalized.subcategory || p.subcategory === normalized.subcategory)
        && (!normalized.search || `${p.product_code} ${p.title_en} ${p.seo_content?.display_title || ""} ${p.brand || ""} ${p.model || ""}`.toLowerCase().includes(normalized.search.toLowerCase()))
      );
      initialOptions.brands = sortBrands(scopedRows.map(p => p.brand || ""));
      const rows = scopedRows.filter(p => (!brands.length || brands.includes(canonicalizeBrand(p.brand))) && (!normalized.brand || canonicalizeBrand(p.brand) === normalized.brand));
      if (filters.sort === "oldest") rows.reverse();
      const totalPages = Math.max(1, Math.ceil(rows.length / pageSize)), safePage = Math.min(page, totalPages);
      return { ...result, products: rows.slice((safePage - 1) * pageSize, safePage * pageSize), page: safePage, pageSize, total: rows.length, totalPages, filters: normalized, subcategoryGroups: groups };
    } catch {
      return emptyD1CatalogResult(page, pageSize, normalized, initialOptions);
    }
  }

  const endpoint = filters.onlyNew ? "/latest" : "/catalog";
  let response: D1CatalogResponse;
  try {
    response = await fetchJson<D1CatalogResponse>(`${endpoint}${queryString({
      category: normalized.category,
      subcategory: filters.onlyNew ? "" : normalized.subcategory,
      brand: filters.onlyNew ? "" : normalized.brand,
      model: filters.onlyNew ? "" : normalized.model,
      search: filters.onlyNew ? "" : normalized.search,
      page,
      pageSize,
      categories: filters.categories, subcategories: filters.subcategories, brands: filters.brands, sort: filters.sort,
    })}`, { revalidate: REVALIDATE_CATALOG_SECONDS });
  } catch {
    return emptyD1CatalogResult(page, pageSize, normalized, initialOptions);
  }
  const filterOptions = normalized.category === ALL_CATEGORY
    ? initialOptions
    : await getD1FilterOptions(normalized.category);

  return {
    products: (response.products || []).map(mapD1Product).filter((product) => product.product_code && product.slug),
    total: Number(response.total || 0),
    page: Number(response.page || page),
    pageSize: Number(response.pageSize || pageSize),
    totalPages: Number(response.totalPages || Math.max(1, Math.ceil(Number(response.total || 0) / pageSize))),
    filters: normalized,
    filterOptions: { ...filterOptions, brands: initialOptions.brands },
    subcategoryGroups: groups,
  };
}

export async function getCatalogCollectionProductsFromD1({
  category,
  subcategories,
  page = 1,
  pageSize = 25,
}: {
  category: string;
  subcategories: string[];
  page?: number | string | null;
  pageSize?: number;
}): Promise<CatalogCollectionResult> {
  const requestedPage = parsePage(page);
  const safePageSize = Math.max(1, Math.min(50, pageSize));
  const filterOptions = await getD1FilterOptions(category);
  const validSubcategories = [...new Set(subcategories.map(clean).filter((value) =>
    filterOptions.subcategories.includes(value),
  ))];

  if (!filterOptions.categories.includes(category) || validSubcategories.length === 0) {
    return { products: [], total: 0, page: 1, pageSize: safePageSize, totalPages: 1 };
  }

  try {
    const firstPages = await Promise.all(validSubcategories.map(async (subcategory) => {
      const response = await fetchJson<D1CatalogResponse>(`/catalog${queryString({
        category,
        subcategory,
        page: 1,
        pageSize: 50,
      })}`, { revalidate: REVALIDATE_CATALOG_SECONDS });
      return { subcategory, response };
    }));

    const total = firstPages.reduce((sum, item) => sum + Number(item.response.total || 0), 0);
    const totalPages = Math.max(1, Math.ceil(total / safePageSize));
    const safePage = Math.min(requestedPage, totalPages);
    const requiredPerSubcategory = safePage * safePageSize;

    const additionalPages = await Promise.all(firstPages.flatMap(({ subcategory, response }) => {
      const subcategoryTotal = Number(response.total || 0);
      const requiredPages = Math.min(
        Math.ceil(subcategoryTotal / 50),
        Math.ceil(requiredPerSubcategory / 50),
      );
      return Array.from({ length: Math.max(0, requiredPages - 1) }, (_, index) =>
        fetchJson<D1CatalogResponse>(`/catalog${queryString({
          category,
          subcategory,
          page: index + 2,
          pageSize: 50,
        })}`, { revalidate: REVALIDATE_CATALOG_SECONDS }),
      );
    }));

    const products = [...firstPages.map((item) => item.response), ...additionalPages]
      .flatMap((response) => response.products || [])
      .map(mapD1Product)
      .filter((product) => product.product_code && product.slug);
    const uniqueProducts = [...new Map(
      sortNewestProducts(products).map((product) => [product.product_code, product]),
    ).values()];
    const offset = (safePage - 1) * safePageSize;

    return {
      products: uniqueProducts.slice(offset, offset + safePageSize),
      total,
      page: safePage,
      pageSize: safePageSize,
      totalPages,
    };
  } catch {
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
  const response = await fetchJson<D1CatalogResponse>(
    `/latest${queryString({ category: category || "", page: 1, pageSize: safeLimit })}`,
    { revalidate: REVALIDATE_LATEST_SECONDS },
  );
  return removeClearlyWrongProducts(
    (response.products || []).map(mapD1Product).filter((p) => p.product_code && p.slug),
  ).slice(0, safeLimit);
}

export async function getRelatedProductsFromD1(code: string) {
  if (!isD1WorkerProductSource()) return [];
  const response = await fetchJson<D1CatalogResponse>(`/related${queryString({ code })}`, { revalidate: 1800 });
  return (response.products || []).map(mapD1Product);
}
