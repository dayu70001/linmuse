import { PRODUCT_CODE, PRODUCT_LOOKUP_LIMIT, readSelectionRequest, SELECTION_TOKEN, SHARE_LIMIT } from "../../../lib/selectionPolicy.mjs";
import {
  getTaxonomyNode,
  resolveLegacyCategoryToL1Id,
  resolveLegacySubcategoryToTaxonomyIds,
} from "../../../lib/taxonomyV1.mjs";

type D1Result<T = unknown> = {
  results?: T[];
};

type D1PreparedStatement = {
  bind: (...values: unknown[]) => D1PreparedStatement;
  first: <T = unknown>() => Promise<T | null>;
  all: <T = unknown>() => Promise<D1Result<T>>;
  run?: () => Promise<{ meta?: { changes?: number } }>;
};

type D1Database = {
  prepare: (sql: string) => D1PreparedStatement;
};

export interface Env {
  DB: D1Database;
  SELECTION_DB?: D1Database;
  CATALOG_API_AUTH_ENFORCED?: string;
  CATALOG_API_TOKEN?: string;
}

const SERVICE_TOKEN_HEADER = "x-linmuse-service-token";
const textEncoder = new TextEncoder();

function timingSafeStringEqual(a: string, b: string): boolean {
  const bytesA = textEncoder.encode(a);
  const bytesB = textEncoder.encode(b);
  const maxLen = Math.max(bytesA.length, bytesB.length);
  let diff = bytesA.length ^ bytesB.length;
  for (let i = 0; i < maxLen; i += 1) {
    diff |= (bytesA[i] ?? 0) ^ (bytesB[i] ?? 0);
  }
  return diff === 0;
}

function isAuthEnforced(env: Env): boolean {
  const flag = String(env.CATALOG_API_AUTH_ENFORCED ?? "").trim().toLowerCase();
  // Fail-closed by default: only explicit "false" or "0" disables enforcement (for explicit local dev opt-out).
  return flag !== "false" && flag !== "0";
}

function isAuthorizedRequest(request: Request, env: Env): boolean {
  if (!isAuthEnforced(env)) return true;
  const expected = String(env.CATALOG_API_TOKEN ?? "").trim();
  if (!expected) return false;
  const provided = String(request.headers.get(SERVICE_TOKEN_HEADER) ?? "").trim();
  if (!provided) return false;
  return timingSafeStringEqual(provided, expected);
}

type ExecutionCtx = {
  waitUntil: (promise: Promise<unknown>) => void;
};

type CloudflareCacheStorage = CacheStorage & {
  default: Cache;
};

type QueryBuild = {
  where: string[];
  params: unknown[];
};

type SitemapProductRow = {
  slug?: string | null;
  product_code?: string | null;
  category?: string | null;
  updated_at?: string | null;
  imported_at?: string | null;
  created_at?: string | null;
};

const LIGHT_FIELDS = [
  "product_code",
  "slug",
  "title",
  "category",
  "subcategory",
  "taxonomy_id",
  "taxonomy_l1_id",
  "taxonomy_l2_id",
  "taxonomy_l3_id",
  "brand",
  "model",
  "gender",
  "color",
  "main_thumbnail_url",
  "imported_at",
].join(", ");

// Same LIGHT_FIELDS but qualified with the alias `p` for the LEFT JOIN list
// query. We expose ONE extra column (seo_display_title) so cards can prefer
// the cleaned display title without paying for the full SEO bundle on every
// list response.
const LIGHT_QUALIFIED = LIGHT_FIELDS
  .split(", ")
  .map((c) => `p.${c}`)
  .join(", ");

const DETAIL_FIELDS = [
  "product_code",
  "slug",
  "title",
  "description",
  "category",
  "subcategory",
  "taxonomy_id",
  "taxonomy_l1_id",
  "taxonomy_l2_id",
  "taxonomy_l3_id",
  "brand",
  "model",
  "gender",
  "color",
  "main_thumbnail_url",
  "main_image_url",
  "gallery_thumbnail_urls",
  "gallery_image_urls",
  "source_album_url",
  "source_fingerprint",
  "import_batch_id",
  "imported_at",
  "created_at",
  "status",
  "is_active",
].join(", ");

const SORT_SQL = "ORDER BY CAST(substr(product_code, 8) AS INTEGER) DESC, imported_at DESC, created_at DESC, product_code DESC";

// product_seo_content columns the front-end short-card actually consumes.
// product_seo_content is a SEPARATE table; the worker LEFT JOINs it onto
// /product/:code so existing rows keep working when no SEO row exists yet.
const SEO_CONTENT_COLUMNS = [
  "display_title",
  "short_subtitle",
  "product_overview",
  "material_details_json",
  "size_note",
  "care_note",
  "order_information",
  "how_to_ask",
  "service_note",
  "seo_title",
  "seo_description",
  "image_alt",
  "content_status",
  "content_version",
  "updated_at",
] as const;

const DETAIL_QUALIFIED = DETAIL_FIELDS
  .split(", ")
  .map((c) => `p.${c}`)
  .join(", ");

const SEO_QUALIFIED = SEO_CONTENT_COLUMNS
  .map((c) => `seo.${c} AS seo_${c}`)
  .join(", ");

type SeoContentRow = Partial<Record<`seo_${(typeof SEO_CONTENT_COLUMNS)[number]}`, unknown>>;

const HIDDEN_FILTER_VALUES = new Set(["", "other / unknown", "unknown", "other", "selected apparel", "selected shoes", "selected bags"]);

const BRAND_ALIASES: Record<string, string[]> = {
  "Louis Vuitton": ["Louis Vuitton", "LV", "L.V.", "Lv", "lv", "louis vuitton", "路易威登"],
  "Saint Laurent": ["Saint Laurent", "YSL", "Yves Saint Laurent", "ysl", "圣罗兰"],
  "Miu Miu": ["Miu Miu", "MiuMiu", "Miumiu", "MIUMIU", "miu miu", "miumiu", "缪缪"],
  Hermes: ["Hermes", "Hermès", "HERMES", "hermes", "爱马仕"],
  Gucci: ["Gucci", "GUCCI", "gucci", "古驰", "cucci", "Cucci"],
  Dior: ["Dior", "DIOR", "dior", "D家", "迪奥"],
  Chanel: ["Chanel", "CHANEL", "chanel", "香奈儿"],
};

const BRAND_BY_ALIAS = new Map(
  Object.entries(BRAND_ALIASES).flatMap(([canonical, aliases]) =>
    aliases.map((alias) => [taxonomyKey(alias), canonical] as const),
  ),
);

const BAG_SUBCATEGORY_ALIASES: Record<string, string[]> = {
  Handbags: ["Handbags", "Handbag"],
  "Shoulder Bags": ["Shoulder Bags"],
  "Crossbody Bags": ["Crossbody Bags", "Crossbody & Shoulder Bags"],
  "Tote Bags": ["Tote Bags", "Tote"],
  "Travel Bags": ["Travel Bags", "Travel", "Keepall"],
  Backpacks: ["Backpacks", "Backpack"],
  "Wallets & Cardholders": ["Wallets & Cardholders", "Wallets & Small Leather Goods", "Wallet", "Card Holder", "Cardholder"],
  Clutches: ["Clutches", "Clutch"],
};

const BAG_SUBCATEGORY_ORDER = [
  "Handbags",
  "Shoulder Bags",
  "Crossbody Bags",
  "Tote Bags",
  "Travel Bags",
  "Backpacks",
  "Wallets & Cardholders",
  "Clutches",
];

// Cache-Control strings used both as the response header AND as the TTL the
// Cloudflare Cache API honors when we cache.put() the response. Every hot GET
// endpoint is now backed by the edge Cache API (see serveCached) so a repeat
// request for the same normalized key never reaches D1.
// Bump this version whenever D1 taxonomy schema or filter response shape changes
// so stale Cloudflare Edge Cache entries from prior versions are never served.
const CACHE_SCHEMA_VERSION = "v311";

const CACHE_CATALOG = "public, max-age=600, s-maxage=600, stale-while-revalidate=1800";
const CACHE_LATEST = "public, max-age=900, s-maxage=900, stale-while-revalidate=1800";
const CACHE_PRODUCT = "public, max-age=1800, s-maxage=1800, stale-while-revalidate=3600";
const CACHE_RELATED = "public, max-age=1800, s-maxage=1800, stale-while-revalidate=3600";
const CACHE_COUNT = "public, max-age=600, s-maxage=600, stale-while-revalidate=1800";
// Short negative cache so a flood of non-existent slugs (scrapers / stale links)
// can't keep hammering D1 with full lookups.
const CACHE_PRODUCT_404 = "public, max-age=60, s-maxage=60";
const CACHE_FILTERS = "public, max-age=21600, s-maxage=21600, stale-while-revalidate=43200";
const CACHE_SITEMAP_PRODUCTS = "public, max-age=21600, s-maxage=21600, stale-while-revalidate=43200";

// Tracking / ad-click / cache-buster params that must NEVER affect the cache
// key — otherwise every Googlebot or ad referral with a unique utm/fbclid would
// punch straight through to D1.
const IGNORED_CACHE_PARAMS = new Set([
  "utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "utm_id",
  "fbclid", "gclid", "gclsrc", "dclid", "msclkid", "ttclid", "yclid", "twclid",
  "ref", "referrer", "source", "spm", "scm",
  "_", "t", "ts", "timestamp", "random", "rand", "cb", "v", "cache",
]);

// Only these business params are allowed into the normalized cache key for each
// endpoint. Anything else (including the ignored set above) is dropped.
const ALLOWED_CACHE_PARAMS: Record<string, readonly string[]> = {
  catalog: ["category", "subcategory", "taxonomy", "brand", "model", "search", "page", "pageSize", "categories", "subcategories", "brands", "sort"],
  latest: ["category", "page", "pageSize"],
  filters: ["category", "subcategory", "taxonomy", "categories", "subcategories", "search"],
  related: ["code"],
  "sitemap-products": ["page", "pageSize", "meta"],
};

function json(value: unknown, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "access-control-allow-origin": "*",
      "access-control-allow-methods": "GET, OPTIONS",
      "access-control-allow-headers": "content-type",
    },
  });
}

function jsonCached(value: unknown, cacheControl: string, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": cacheControl,
      "access-control-allow-origin": "*",
      "access-control-allow-methods": "GET, OPTIONS",
      "access-control-allow-headers": "content-type",
    },
  });
}

// Build a normalized GET Request to use as the Cache API key. Only the
// whitelisted business params for the endpoint are kept (trimmed + sorted), so
// `?page=1&utm_source=x&fbclid=y` and `?page=1` collapse to the same key.
// `pathOverride` lets /product/:id pass its decoded id as the cache path.
function normalizedCacheKey(request: Request, endpoint: string, pathOverride?: string) {
  const src = new URL(request.url);
  const key = new URL(src.origin + (pathOverride ?? src.pathname));
  const allowed = ALLOWED_CACHE_PARAMS[endpoint] || [];
  const pairs: Array<[string, string]> = [];
  for (const name of allowed) {
    const raw = src.searchParams.get(name);
    if (raw == null) continue;
    const value = clean(raw, 4000);
    if (!value || IGNORED_CACHE_PARAMS.has(name)) continue;
    pairs.push([name, value]);
  }
  pairs.sort((a, b) => a[0].localeCompare(b[0]));
  for (const [name, value] of pairs) key.searchParams.set(name, value);
  key.searchParams.set("_cv", CACHE_SCHEMA_VERSION);
  return new Request(key.toString(), { method: "GET" });
}

type ServeCachedOptions = {
  endpoint: string;
  key: Request;
  okCacheControl: string;
  notFoundCacheControl?: string;
  extraHeaders?: Record<string, string>;
  produce: () => Promise<Response>;
};

// Generic Cloudflare Cache API wrapper for every hot GET endpoint. On a HIT the
// stored response is returned without touching D1. On a MISS we run `produce`
// (which queries D1), tag it, and — only for cacheable statuses — store it.
async function serveCached(ctx: ExecutionCtx, opts: ServeCachedOptions): Promise<Response> {
  const cache = (caches as CloudflareCacheStorage).default;
  const extra = opts.extraHeaders || {};

  const hit = await cache.match(opts.key);
  if (hit) {
    const headers = new Headers(hit.headers);
    headers.set("x-linmuse-cache", "HIT");
    headers.set("x-linmuse-cache-endpoint", opts.endpoint);
    for (const [k, v] of Object.entries(extra)) headers.set(k, v);
    return new Response(hit.body, { status: hit.status, statusText: hit.statusText, headers });
  }

  const fresh = await opts.produce();
  const freshCacheControl = fresh.headers.get("cache-control") || "";
  let storeCacheControl: string | undefined;
  if (freshCacheControl.includes("no-store")) storeCacheControl = undefined;
  else if (fresh.status === 200) storeCacheControl = opts.okCacheControl;
  else if (fresh.status === 404 && opts.notFoundCacheControl) storeCacheControl = opts.notFoundCacheControl;

  const headers = new Headers(fresh.headers);
  headers.set("x-linmuse-cache", "MISS");
  headers.set("x-linmuse-cache-endpoint", opts.endpoint);
  if (storeCacheControl) headers.set("cache-control", storeCacheControl);
  for (const [k, v] of Object.entries(extra)) headers.set(k, v);

  const out = new Response(fresh.body, { status: fresh.status, statusText: fresh.statusText, headers });
  if (storeCacheControl) ctx.waitUntil(cache.put(opts.key, out.clone()));
  return out;
}

function clean(value: string | null, maxLength = 120) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength);
}

function taxonomyKey(value: string | null | undefined) {
  return clean(value || "", 200)
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[\s&/._-]+/g, "");
}

function isVisibleFilterValue(value: string | null | undefined) {
  const text = clean(value || "", 200);
  return Boolean(text && !HIDDEN_FILTER_VALUES.has(text.toLowerCase()));
}

function canonicalBrand(value: string | null | undefined) {
  const text = clean(value || "", 200);
  if (!isVisibleFilterValue(text)) return "";
  return BRAND_BY_ALIAS.get(taxonomyKey(text)) || text;
}

function brandFilterValues(value: string | null | undefined) {
  const canonical = canonicalBrand(value);
  if (!canonical) return [];
  return Array.from(new Set([canonical, ...(BRAND_ALIASES[canonical] || [])].map((item) => clean(item, 200)).filter(Boolean)));
}

function canonicalSubcategory(category: string | null | undefined, value: string | null | undefined) {
  const text = clean(value || "", 200);
  if (!isVisibleFilterValue(text)) return "";
  if (category !== "Bags") return text;
  if (text.toLowerCase() === "bags") return "";

  const key = taxonomyKey(text);
  for (const [canonical, aliases] of Object.entries(BAG_SUBCATEGORY_ALIASES)) {
    if (aliases.some((alias) => taxonomyKey(alias) === key)) return canonical;
  }
  return "";
}

function aggregateCanonicalCounts(rows: Array<{ value: string; count: number }>, canonicalize: (value: string) => string, order: string[] = []) {
  const counts = new Map<string, number>();
  for (const row of rows) {
    const value = canonicalize(row.value);
    if (!isVisibleFilterValue(value)) continue;
    counts.set(value, (counts.get(value) || 0) + Number(row.count || 0));
  }
  return [...counts.entries()]
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) => {
      const aIndex = order.indexOf(a.value);
      const bIndex = order.indexOf(b.value);
      if (aIndex !== -1 || bIndex !== -1) {
        if (aIndex === -1) return 1;
        if (bIndex === -1) return -1;
        return aIndex - bIndex;
      }
      return a.value.localeCompare(b.value);
    });
}

function positiveInt(value: string | null, fallback: number, max: number) {
  const parsed = Number(value || "");
  if (!Number.isFinite(parsed) || parsed < 1) return fallback;
  return Math.min(Math.floor(parsed), max);
}

function parseJsonArray(value: unknown) {
  if (Array.isArray(value)) return value;
  if (typeof value !== "string" || !value.trim()) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function baseWhere() {
  return {
    where: ["status = ?", "is_active = ?"],
    params: ["published", 1],
  };
}

const LEGACY_CATEGORY_BY_L1: Record<string, string> = {
  clothing: "Apparel",
  shoes: "Shoes",
  bags: "Bags",
  watches: "Watches",
  accessories: "Accessories",
  fragrances: "Fragrances",
};

function legacyCategoryForL1Id(l1Id: string): string {
  return LEGACY_CATEGORY_BY_L1[l1Id] || l1Id;
}

function appendTaxonomyFilterClause(query: QueryBuild, nodeIds: string[]) {
  const l1Ids = new Set<string>();
  const l2Ids = new Set<string>();
  const l3Ids = new Set<string>();
  for (const id of nodeIds) {
    const node = getTaxonomyNode(id);
    if (!node) continue;
    if (node.level === 1) l1Ids.add(node.id);
    else if (node.level === 2) l2Ids.add(node.id);
    else if (node.level === 3) l3Ids.add(node.id);
  }
  const clauses: string[] = [];
  const params: string[] = [];
  if (l1Ids.size > 0) {
    const list = [...l1Ids];
    const legacyList = list.map(legacyCategoryForL1Id);
    const l1Match = list.length === 1 ? "taxonomy_l1_id = ?" : `taxonomy_l1_id IN (${list.map(() => "?").join(", ")})`;
    const legMatch = legacyList.length === 1 ? "category = ?" : `category IN (${legacyList.map(() => "?").join(", ")})`;
    clauses.push(`(${l1Match} OR (taxonomy_l1_id IS NULL AND ${legMatch}))`);
    params.push(...list, ...legacyList);
  }
  if (l2Ids.size > 0) {
    const list = [...l2Ids];
    clauses.push(list.length === 1 ? "taxonomy_l2_id = ?" : `taxonomy_l2_id IN (${list.map(() => "?").join(", ")})`);
    params.push(...list);
  }
  if (l3Ids.size > 0) {
    const list = [...l3Ids];
    clauses.push(list.length === 1 ? "taxonomy_l3_id = ?" : `taxonomy_l3_id IN (${list.map(() => "?").join(", ")})`);
    params.push(...list);
  }
  if (clauses.length > 0) {
    query.where.push(`(${clauses.join(" OR ")})`);
    query.params.push(...params);
    return true;
  }
  return false;
}

function addOptionalFilters(url: URL, query: QueryBuild, options: { includeSearch?: boolean; includeCategory?: boolean } = {}) {
  const includeCategory = options.includeCategory !== false;
  const category = clean(url.searchParams.get("category"));
  const subcategory = clean(url.searchParams.get("subcategory"));
  const brand = clean(url.searchParams.get("brand"));
  const model = clean(url.searchParams.get("model"));
  const search = clean(url.searchParams.get("search"), 180);

  const readList = (name: string) => parseJsonArray(url.searchParams.get(name)).filter((value): value is string => typeof value === "string" && value.length > 0).slice(0, 100);
  const rawTaxonomy = readList("taxonomy");
  const categories = readList("categories");
  const subcategories = readList("subcategories");
  const selectedBrands = readList("brands");

  if (includeCategory && category) {
    const l1Id = resolveLegacyCategoryToL1Id(category);
    if (l1Id) {
      query.where.push("(taxonomy_l1_id = ? OR (taxonomy_l1_id IS NULL AND category = ?))");
      query.params.push(l1Id, legacyCategoryForL1Id(l1Id));
    } else {
      query.where.push("category = ?");
      query.params.push(category);
    }
  }

  const resolvedTaxonomyIds = new Set<string>();
  let hadTaxonomyInput = false;

  if (rawTaxonomy.length > 0) {
    hadTaxonomyInput = true;
    for (const id of rawTaxonomy) {
      if (getTaxonomyNode(id)) resolvedTaxonomyIds.add(id);
    }
  }

  if (categories.length > 0) {
    hadTaxonomyInput = true;
    for (const cat of categories) {
      const l1 = resolveLegacyCategoryToL1Id(cat);
      if (l1) resolvedTaxonomyIds.add(l1);
    }
  }

  const unmappedLegacySubPairs: Array<[string, string]> = [];
  if (subcategories.length > 0) {
    hadTaxonomyInput = true;
    const pairs = subcategories.flatMap((value) => {
      try {
        const pair = JSON.parse(value);
        return Array.isArray(pair) && pair.length === 2 && pair.every((x) => typeof x === "string") ? [pair as [string, string]] : [];
      } catch {
        return [];
      }
    });
    for (const [owner, sub] of pairs) {
      const mapped = resolveLegacySubcategoryToTaxonomyIds(owner, sub);
      if (mapped.length > 0) {
        for (const id of mapped) resolvedTaxonomyIds.add(id);
      } else {
        unmappedLegacySubPairs.push([owner, sub]);
      }
    }
  }

  if (hadTaxonomyInput) {
    if (resolvedTaxonomyIds.size > 0 || unmappedLegacySubPairs.length > 0) {
      const clauses: string[] = [];
      const values: string[] = [];
      if (resolvedTaxonomyIds.size > 0) {
        const tempQuery: QueryBuild = { where: [], params: [] };
        appendTaxonomyFilterClause(tempQuery, [...resolvedTaxonomyIds]);
        if (tempQuery.where.length > 0) {
          clauses.push(tempQuery.where[0]);
          values.push(...(tempQuery.params as string[]));
        }
      }
      for (const [owner, sub] of unmappedLegacySubPairs) {
        const aliases = owner === "Bags" ? BAG_SUBCATEGORY_ALIASES[sub] || [sub] : [sub];
        clauses.push(`(category = ? AND subcategory IN (${aliases.map(() => "?").join(", ")}))`);
        values.push(owner, ...aliases);
      }
      if (clauses.length > 0) {
        query.where.push(clauses.length === 1 ? clauses[0] : `(${clauses.join(" OR ")})`);
        query.params.push(...values);
      }
    } else {
      query.where.push("1 = 0");
    }
  } else if (subcategory) {
    const mapped = resolveLegacySubcategoryToTaxonomyIds(category, subcategory);
    if (mapped.length > 0) {
      appendTaxonomyFilterClause(query, mapped);
    } else {
      query.where.push("subcategory = ?");
      query.params.push(subcategory);
    }
  }
  if (selectedBrands.length || brand) {
    const brands = [...new Set((selectedBrands.length ? selectedBrands : [brand]).flatMap(brandFilterValues))];
    if (brands.length > 1) {
      query.where.push(`brand IN (${brands.map(() => "?").join(", ")})`);
      query.params.push(...brands);
    } else if (brands.length === 1) {
      query.where.push("brand = ?");
      query.params.push(brands[0]);
    }
  }
  if (model) {
    query.where.push("model = ?");
    query.params.push(model);
  }
  if (options.includeSearch !== false && search) {
    if (/^LM-[A-Z]{2,5}-\d{3,6}$/i.test(search)) {
      query.where.push("product_code = ?");
      query.params.push(search.toUpperCase());
    } else {
      const like = `%${search.replace(/[%_]/g, " ")}%`;
      query.where.push("(product_code LIKE ? OR title LIKE ? OR brand LIKE ? OR model LIKE ?)");
      query.params.push(like, like, like, like);
    }
  }
}

function whereSql(query: QueryBuild) {
  return query.where.length ? `WHERE ${query.where.join(" AND ")}` : "";
}

// Prefix bare column references with the `p.` alias for the JOIN query, so
// columns shared with product_seo_content (e.g. `product_code`) are unambiguous.
const PRODUCTS_COLUMN_RE = /\b(product_code|status|is_active|category|subcategory|taxonomy_id|taxonomy_l1_id|taxonomy_l2_id|taxonomy_l3_id|brand|model|title|imported_at|created_at|slug)\b/g;
function qualifyWhereForJoin(clause: string): string {
  return clause.replace(PRODUCTS_COLUMN_RE, "p.$1");
}

async function getCachedCount(ctx: ExecutionCtx, env: Env, origin: string, where: string, params: unknown[]): Promise<number> {
  const cache = (caches as CloudflareCacheStorage).default;
  const sig = JSON.stringify([CACHE_SCHEMA_VERSION, where, params]);
  const digest = await crypto.subtle.digest("SHA-256", textEncoder.encode(sig));
  const hash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("").slice(0, 32);
  const key = new Request(`${origin}/__internal/count/${hash}`, { method: "GET" });
  const hit = await cache.match(key);
  if (hit) {
    const data = await hit.json().catch(() => null) as { total?: number } | null;
    if (data && typeof data.total === "number") return data.total;
  }
  const totalRow = await env.DB
    .prepare(`SELECT COUNT(*) AS total FROM products ${where}`)
    .bind(...params)
    .first<{ total: number }>();
  const total = Number(totalRow?.total || 0);
  const stored = jsonCached({ total }, CACHE_COUNT);
  ctx.waitUntil(cache.put(key, stored.clone()));
  return total;
}

async function listProducts(ctx: ExecutionCtx, env: Env, url: URL, options: { latest?: boolean } = {}) {
  const page = positiveInt(url.searchParams.get("page"), 1, 100000);
  const pageSize = positiveInt(url.searchParams.get("pageSize"), 24, 50);
  const query = baseWhere();
  addOptionalFilters(url, query, { includeSearch: !options.latest });
  const where = whereSql(query);

  const total = await getCachedCount(ctx, env, url.origin, where, query.params);
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(page, totalPages);
  const safeOffset = (safePage - 1) * pageSize;

  // LEFT JOIN product_seo_content so list cards can prefer the cleaned
  // display_title when an approved SEO row exists. Only ONE extra column is
  // exposed (seo_display_title) to keep list payloads small.
  const qualifiedWhere = where ? `WHERE ${query.where.map(qualifyWhereForJoin).join(" AND ")}` : "";
  const direction = url.searchParams.get("sort") === "oldest" ? "ASC" : "DESC";
  const qualifiedSort = options.latest ? SORT_SQL.replace(PRODUCTS_COLUMN_RE, "p.$1") : `ORDER BY COALESCE(NULLIF(p.imported_at, ''), p.created_at) ${direction}, p.product_code ${direction}`;
  const products = await env.DB
    .prepare(
      `SELECT ${LIGHT_QUALIFIED}, seo.display_title AS seo_display_title ` +
      `FROM products p ` +
      `LEFT JOIN product_seo_content seo ON seo.product_code = p.product_code ` +
      `${qualifiedWhere} ${qualifiedSort} LIMIT ? OFFSET ?`,
    )
    .bind(...query.params, pageSize, safeOffset)
    .all();

  return jsonCached(
    {
      products: products.results || [],
      total,
      page: safePage,
      pageSize,
      totalPages,
    },
    CACHE_CATALOG,
  );
}

async function relatedProducts(env: Env, code: string) {
  const source = await env.DB.prepare(
    "SELECT category, subcategory, taxonomy_id, taxonomy_l1_id, taxonomy_l2_id, taxonomy_l3_id, brand FROM products WHERE product_code = ? AND status = 'published' AND is_active = 1",
  ).bind(code).first<{
    category: string;
    subcategory: string | null;
    taxonomy_id: string | null;
    taxonomy_l1_id: string | null;
    taxonomy_l2_id: string | null;
    taxonomy_l3_id: string | null;
    brand: string | null;
  }>();
  if (!source) return jsonCached({ products: [] }, CACHE_PRODUCT_404);

  const category = clean(source.category, 120);
  const subcategory = clean(source.subcategory, 120);
  const taxonomyId = clean(source.taxonomy_id, 120);
  const taxonomyL1Id = clean(source.taxonomy_l1_id, 120);
  const taxonomyL2Id = clean(source.taxonomy_l2_id, 120);
  const brand = clean(source.brand, 120);
  const picked: string[] = [];
  const seen = new Set<string>([code]);

  const appendRows = (rows?: Array<{ product_code?: string }>) => {
    for (const row of rows || []) {
      const pc = row.product_code;
      if (pc && !seen.has(pc) && picked.length < 6) {
        seen.add(pc);
        picked.push(pc);
      }
    }
  };

  if (taxonomyId) {
    // Tier 1: same Taxonomy V1.0 leaf + brand
    if (brand) {
      const t1 = await env.DB.prepare(
        `SELECT product_code FROM products
         WHERE status = 'published' AND is_active = 1 AND taxonomy_id = ? AND brand = ? AND product_code <> ?
         ORDER BY COALESCE(NULLIF(imported_at, ''), created_at) DESC, product_code DESC LIMIT 6`,
      ).bind(taxonomyId, brand, code).all<{ product_code: string }>();
      appendRows(t1.results);
    }

    // Tier 2: same Taxonomy V1.0 leaf
    if (picked.length < 6) {
      const exclude = [code, ...picked];
      const t2 = await env.DB.prepare(
        `SELECT product_code FROM products
         WHERE status = 'published' AND is_active = 1 AND taxonomy_id = ? AND product_code NOT IN (${exclude.map(() => "?").join(", ")})
         ORDER BY COALESCE(NULLIF(imported_at, ''), created_at) DESC, product_code DESC LIMIT ?`,
      ).bind(taxonomyId, ...exclude, 6 - picked.length).all<{ product_code: string }>();
      appendRows(t2.results);
    }

    // Tier 3: same Taxonomy V1.0 L2 branch
    if (picked.length < 6 && taxonomyL2Id) {
      const exclude = [code, ...picked];
      const t3 = await env.DB.prepare(
        `SELECT product_code FROM products
         WHERE status = 'published' AND is_active = 1 AND taxonomy_l2_id = ? AND product_code NOT IN (${exclude.map(() => "?").join(", ")})
         ORDER BY COALESCE(NULLIF(imported_at, ''), created_at) DESC, product_code DESC LIMIT ?`,
      ).bind(taxonomyL2Id, ...exclude, 6 - picked.length).all<{ product_code: string }>();
      appendRows(t3.results);
    }
  } else {
    // Fallback for unclassified items: legacy subcategory + brand
    if (subcategory && brand) {
      const t1 = await env.DB.prepare(
        `SELECT product_code FROM products
         WHERE status = 'published' AND is_active = 1 AND category = ? AND subcategory = ? AND brand = ? AND product_code <> ?
         ORDER BY COALESCE(NULLIF(imported_at, ''), created_at) DESC, product_code DESC LIMIT 6`,
      ).bind(category, subcategory, brand, code).all<{ product_code: string }>();
      appendRows(t1.results);
    }

    if (picked.length < 6 && subcategory) {
      const exclude = [code, ...picked];
      const t2 = await env.DB.prepare(
        `SELECT product_code FROM products
         WHERE status = 'published' AND is_active = 1 AND category = ? AND subcategory = ? AND product_code NOT IN (${exclude.map(() => "?").join(", ")})
         ORDER BY COALESCE(NULLIF(imported_at, ''), created_at) DESC, product_code DESC LIMIT ?`,
      ).bind(category, subcategory, ...exclude, 6 - picked.length).all<{ product_code: string }>();
      appendRows(t2.results);
    }
  }

  // Final tier: same L1 category fallback
  if (picked.length < 6) {
    const exclude = [code, ...picked];
    const t4 = taxonomyL1Id
      ? await env.DB.prepare(
          `SELECT product_code FROM products
           WHERE status = 'published' AND is_active = 1 AND taxonomy_l1_id = ? AND product_code NOT IN (${exclude.map(() => "?").join(", ")})
           ORDER BY COALESCE(NULLIF(imported_at, ''), created_at) DESC, product_code DESC LIMIT ?`,
        ).bind(taxonomyL1Id, ...exclude, 6 - picked.length).all<{ product_code: string }>()
      : await env.DB.prepare(
          `SELECT product_code FROM products
           WHERE status = 'published' AND is_active = 1 AND category = ? AND product_code NOT IN (${exclude.map(() => "?").join(", ")})
           ORDER BY COALESCE(NULLIF(imported_at, ''), created_at) DESC, product_code DESC LIMIT ?`,
        ).bind(category, ...exclude, 6 - picked.length).all<{ product_code: string }>();
    appendRows(t4.results);
  }

  if (!picked.length) return jsonCached({ products: [] }, CACHE_RELATED);

  // Deferred SEO JOIN: fetch full light fields + seo_display_title ONLY for the final <= 6 products.
  const detailRows = await env.DB.prepare(
    `SELECT ${LIGHT_QUALIFIED}, seo.display_title AS seo_display_title
     FROM products p LEFT JOIN product_seo_content seo ON seo.product_code = p.product_code
     WHERE p.product_code IN (${picked.map(() => "?").join(", ")})`,
  ).bind(...picked).all<{ product_code: string }>();

  const byCode = new Map((detailRows.results || []).map((row) => [row.product_code, row]));
  const ordered = picked.map((pc) => byCode.get(pc)).filter(Boolean);
  return jsonCached({ products: ordered }, CACHE_RELATED);
}

async function selectionProducts(db: D1Database, codes: string[]) {
  const products = new Map<string, unknown>();
  for (let offset = 0; offset < codes.length; offset += PRODUCT_LOOKUP_LIMIT) {
    const batch = codes.slice(offset, offset + PRODUCT_LOOKUP_LIMIT);
    const response = await db.prepare(
      `SELECT p.product_code, p.slug, COALESCE(NULLIF(seo.display_title, ''), p.title) AS title_en, p.main_thumbnail_url
       FROM products p LEFT JOIN product_seo_content seo ON seo.product_code = p.product_code
       WHERE p.status = 'published' AND p.is_active = 1 AND p.product_code IN (${batch.map(() => "?").join(", ")})`,
    ).bind(...batch).all<{ product_code: string }>();
    for (const row of response.results || []) products.set(row.product_code, row);
  }
  return codes.flatMap(code => products.has(code) ? [products.get(code)] : []);
}

type ScheduledController = {
  scheduledTime: number;
  cron: string;
};

const SHARE_TTL_MS = 24 * 60 * 60 * 1000;
const RATE_LIMIT_IP_MINUTE_WINDOW_MS = 60 * 1000;
const RATE_LIMIT_IP_MINUTE_MAX = 5;
const RATE_LIMIT_IP_HOUR_WINDOW_MS = 60 * 60 * 1000;
const RATE_LIMIT_IP_HOUR_MAX = 30;
const RATE_LIMIT_GLOBAL_10M_WINDOW_MS = 10 * 60 * 1000;
const RATE_LIMIT_GLOBAL_10M_MAX = 300;
const CLEANUP_BATCH_SIZE = 500;
const CLEANUP_MAX_BATCHES = 20;
const CLIENT_IP_HEADER = "x-linmuse-client-ip";

async function hashClientIp(rawIp: string, env: Env): Promise<string> {
  const salt = String(env.CATALOG_API_TOKEN ?? "linmuse-local-rate-salt").trim() || "linmuse-local-rate-salt";
  const digest = await crypto.subtle.digest("SHA-256", textEncoder.encode(`${salt}:${rawIp}`));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

function resolveTrustedClientIp(request: Request): string {
  // Worker routes are authenticated via x-linmuse-service-token, so x-linmuse-client-ip
  // can only be provided by the trusted Next.js server after reading platform headers.
  const forwardedByServer = clean(request.headers.get(CLIENT_IP_HEADER), 64);
  if (forwardedByServer) return forwardedByServer;
  const cfIp = clean(request.headers.get("cf-connecting-ip"), 64);
  if (cfIp) return cfIp;
  return "";
}

async function createSelection(request: Request, env: Env) {
  const store = env.SELECTION_DB;
  if (!store) return json({ error: "Sharing is temporarily unavailable." }, 503);
  const body = await readSelectionRequest(request);
  if (body.status !== 200) return json({ error: body.status === 413 ? "The selection request is too large." : "Send a valid JSON selection." }, body.status);
  const incoming: unknown = body.value?.codes;
  if (!Array.isArray(incoming) || incoming.length === 0 || incoming.some(code => typeof code !== "string" || !PRODUCT_CODE.test(code))) {
    return json({ error: "Choose at least one valid product to share." }, 400);
  }
  const codes = [...new Set(incoming as string[])];
  if (codes.length > SHARE_LIMIT) return json({ error: `Share up to ${SHARE_LIMIT} products at a time.` }, 422);

  const now = Date.now();
  const expiresAt = now + SHARE_TTL_MS;
  const globalWindowStart = now - RATE_LIMIT_GLOBAL_10M_WINDOW_MS;

  // 1. Check global 10-minute cap before running product queries.
  const globalAttempts = await store
    .prepare("SELECT COUNT(*) AS count FROM shared_selections WHERE created_at > ?")
    .bind(globalWindowStart)
    .first<{ count: number }>();
  if ((globalAttempts?.count || 0) >= RATE_LIMIT_GLOBAL_10M_MAX) {
    return rateLimitedSelection(600);
  }

  // 2. Enforce atomic per-IP minute (5/min) and hour (30/hr) caps using a one-way hashed IP.
  const clientIp = resolveTrustedClientIp(request);
  if (clientIp) {
    const ipHash = await hashClientIp(clientIp, env);
    const minuteStart = now - RATE_LIMIT_IP_MINUTE_WINDOW_MS;
    const hourStart = now - RATE_LIMIT_IP_HOUR_WINDOW_MS;
    const rateRow = await store
      .prepare(
        `INSERT INTO selection_rate_limits (ip_hash, created_at, expires_at)
         SELECT ?, ?, ?
         WHERE (SELECT COUNT(*) FROM selection_rate_limits WHERE ip_hash = ? AND created_at > ?) < ?
           AND (SELECT COUNT(*) FROM selection_rate_limits WHERE ip_hash = ? AND created_at > ?) < ?
         RETURNING id`,
      )
      .bind(
        ipHash,
        now,
        now + RATE_LIMIT_IP_HOUR_WINDOW_MS,
        ipHash,
        minuteStart,
        RATE_LIMIT_IP_MINUTE_MAX,
        ipHash,
        hourStart,
        RATE_LIMIT_IP_HOUR_MAX,
      )
      .first<{ id: number }>();

    if (!rateRow) {
      const minuteStats = await store
        .prepare("SELECT COUNT(*) AS count, MIN(created_at) AS oldest FROM selection_rate_limits WHERE ip_hash = ? AND created_at > ?")
        .bind(ipHash, minuteStart)
        .first<{ count: number; oldest: number | null }>();
      if ((minuteStats?.count || 0) >= RATE_LIMIT_IP_MINUTE_MAX) {
        const retrySec = minuteStats?.oldest
          ? Math.max(1, Math.min(60, Math.ceil((minuteStats.oldest + RATE_LIMIT_IP_MINUTE_WINDOW_MS - now) / 1000)))
          : 60;
        return rateLimitedSelection(retrySec);
      }
      const hourStats = await store
        .prepare("SELECT MIN(created_at) AS oldest FROM selection_rate_limits WHERE ip_hash = ? AND created_at > ?")
        .bind(ipHash, hourStart)
        .first<{ oldest: number | null }>();
      const retrySec = hourStats?.oldest
        ? Math.max(1, Math.min(3600, Math.ceil((hourStats.oldest + RATE_LIMIT_IP_HOUR_WINDOW_MS - now) / 1000)))
        : 3600;
      return rateLimitedSelection(retrySec);
    }
  }

  if ((await selectionProducts(env.DB, codes)).length !== codes.length) {
    return json({ error: "Some selected products are unavailable. Remove them before sharing." }, 422);
  }

  const token = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))))
    .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

  // One atomic statement keeps the global 10-minute creation cap valid across concurrent requests.
  const saved = await store
    .prepare(
      `INSERT INTO shared_selections (token, created_at, expires_at, product_count, version, product_codes)
       SELECT ?, ?, ?, ?, 1, ?
       WHERE (SELECT COUNT(*) FROM shared_selections WHERE created_at > ?) < ?
       RETURNING token`,
    )
    .bind(token, now, expiresAt, codes.length, JSON.stringify(codes), globalWindowStart, RATE_LIMIT_GLOBAL_10M_MAX)
    .first();

  return saved ? json({ token, expiresAt }, 201) : rateLimitedSelection(600);
}

function rateLimitedSelection(retryAfterSeconds = 60) {
  const response = json({ error: "Too many share links were created. Please wait a moment and try again." }, 429);
  response.headers.set("retry-after", String(Math.max(1, Math.floor(retryAfterSeconds))));
  return response;
}

async function readSharedSelection(env: Env, token: string) {
  if (!SELECTION_TOKEN.test(token)) return json({ error: "This selection is no longer available." }, 404);
  if (!env.SELECTION_DB) return json({ error: "Sharing is temporarily unavailable." }, 503);
  const row = await env.SELECTION_DB
    .prepare("SELECT created_at, expires_at, product_count, product_codes FROM shared_selections WHERE token = ? AND version = 1")
    .bind(token)
    .first<{ created_at: number; expires_at: number | null; product_count: number; product_codes: string }>();
  if (!row) return json({ error: "This selection is no longer available." }, 404);
  const expiresAt = typeof row.expires_at === "number" ? row.expires_at : row.created_at + SHARE_TTL_MS;
  if (Date.now() >= expiresAt) {
    return json({ error: "This selection has expired.", expired: true }, 410);
  }
  return json({ total: row.product_count, expiresAt, products: await selectionProducts(env.DB, JSON.parse(row.product_codes)) });
}

export async function cleanupExpiredSelections(env: Env, now = Date.now()) {
  const store = env.SELECTION_DB;
  if (!store) return { deletedSelections: 0, deletedRateLimits: 0 };

  let deletedSelections = 0;
  let deletedRateLimits = 0;

  for (let i = 0; i < CLEANUP_MAX_BATCHES; i += 1) {
    const stmt = store
      .prepare(
        `DELETE FROM shared_selections
         WHERE token IN (
           SELECT token FROM shared_selections
           WHERE COALESCE(expires_at, created_at + ?) <= ?
           LIMIT ?
         )`,
      )
      .bind(SHARE_TTL_MS, now, CLEANUP_BATCH_SIZE);
    const res = stmt.run ? await stmt.run() : await stmt.all();
    const changes = Number((res as { meta?: { changes?: number } })?.meta?.changes || 0);
    deletedSelections += changes;
    if (changes < CLEANUP_BATCH_SIZE) break;
  }

  for (let i = 0; i < CLEANUP_MAX_BATCHES; i += 1) {
    const stmt = store
      .prepare(
        `DELETE FROM selection_rate_limits
         WHERE id IN (
           SELECT id FROM selection_rate_limits
           WHERE expires_at <= ?
           LIMIT ?
         )`,
      )
      .bind(now, CLEANUP_BATCH_SIZE);
    const res = stmt.run ? await stmt.run() : await stmt.all();
    const changes = Number((res as { meta?: { changes?: number } })?.meta?.changes || 0);
    deletedRateLimits += changes;
    if (changes < CLEANUP_BATCH_SIZE) break;
  }

  return { deletedSelections, deletedRateLimits };
}

function sitemapLastModified(row: SitemapProductRow) {
  return clean(row.updated_at || "", 80) || clean(row.imported_at || "", 80) || clean(row.created_at || "", 80) || null;
}

async function sitemapProducts(env: Env, url: URL) {
  const pageSize = positiveInt(url.searchParams.get("pageSize"), 1000, 1000);
  if (url.searchParams.get("meta") === "1") {
    const totalRow = await env.DB
      .prepare("SELECT COUNT(*) AS total FROM products WHERE status = ? AND is_active = ?")
      .bind("published", 1)
      .first<{ total: number }>();
    const total = Number(totalRow?.total || 0);
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    return jsonCached({ total, pageSize, totalPages }, CACHE_SITEMAP_PRODUCTS);
  }

  const page = positiveInt(url.searchParams.get("page"), 1, 100000);
  const offset = (page - 1) * pageSize;
  const rows = await env.DB
    .prepare(
      `SELECT
        slug,
        product_code,
        category,
        imported_at,
        created_at
      FROM products
      WHERE status = ? AND is_active = ?
      ORDER BY product_code ASC
      LIMIT ? OFFSET ?`,
    )
    .bind("published", 1, pageSize + 1, offset)
    .all<SitemapProductRow>();

  const resultRows = rows.results || [];
  const products = resultRows
    .slice(0, pageSize)
    .map((row) => {
      const productCode = clean(row.product_code || "", 120);
      const slug = clean(row.slug || productCode, 160).toLowerCase();
      return {
        slug,
        product_code: productCode,
        category: clean(row.category || "", 120),
        last_modified: sitemapLastModified(row),
      };
    })
    .filter((product) => product.slug && product.product_code);

  return jsonCached(
    {
      products,
      page,
      pageSize,
      count: products.length,
      hasMore: resultRows.length > pageSize,
    },
    CACHE_SITEMAP_PRODUCTS,
  );
}

async function getProduct(env: Env, slugOrCode: string) {
  const key = clean(decodeURIComponent(slugOrCode), 160);
  if (!key) return json({ error: "Missing product id" }, 400);

  // LEFT JOIN product_seo_content so existing rows still work when no SEO row exists.
  // The product_seo_content table is created by migrations/0001_product_seo_content.sql;
  // the LEFT JOIN returns NULL columns when the table is empty for this product, and
  // we never read products.title / products.description from anywhere — those stay
  // exactly as imported.
  const row = await env.DB
    .prepare(
      `SELECT ${DETAIL_QUALIFIED}, ${SEO_QUALIFIED} ` +
      `FROM products p ` +
      `LEFT JOIN product_seo_content seo ON seo.product_code = p.product_code ` +
      `WHERE p.status = ? AND p.is_active = ? AND (p.slug = ? OR p.product_code = ?) LIMIT 1`,
    )
    .bind("published", 1, key, key)
    .first<Record<string, unknown> & SeoContentRow>();

  if (!row) return json({ error: "Product not found" }, 404);

  // Pull every seo_* column off the joined row and rebuild a clean nested object.
  // If display_title is empty, treat the whole bundle as missing (no SEO row joined).
  const seoBundle = buildSeoContentBundle(row);

  // Strip the seo_* prefixed columns from the top-level response so the shape stays
  // identical to before for clients that don't know about seo_content yet.
  const cleanRow: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    if (!k.startsWith("seo_")) cleanRow[k] = v;
  }

  return jsonCached(
    {
      ...cleanRow,
      gallery_thumbnail_urls: parseJsonArray(row.gallery_thumbnail_urls),
      gallery_image_urls: parseJsonArray(row.gallery_image_urls),
      seo_content: seoBundle,
    },
    CACHE_PRODUCT,
  );
}

function strOrEmpty(v: unknown): string {
  return typeof v === "string" ? v : v == null ? "" : String(v);
}

function parseSeoArray(value: unknown): string[] {
  if (Array.isArray(value)) return value.map((s) => String(s || "")).filter(Boolean);
  if (typeof value !== "string" || !value.trim()) return [];
  try {
    const parsed = JSON.parse(value);
    if (Array.isArray(parsed)) return parsed.map((s) => String(s || "")).filter(Boolean);
    if (typeof parsed === "string" && parsed.trim()) return [parsed];
  } catch {
    // not JSON — fall through to splitting on common separators
  }
  return value.split(/\r?\n|·/).map((s) => s.trim()).filter(Boolean);
}

function buildSeoContentBundle(row: SeoContentRow) {
  const displayTitle = strOrEmpty(row.seo_display_title).trim();
  // The LEFT JOIN returns all NULLs when no SEO row exists; treat that as "no bundle"
  // so the client knows to fall back to the legacy fields.
  if (!displayTitle) return null;
  return {
    display_title: displayTitle,
    short_subtitle: strOrEmpty(row.seo_short_subtitle).trim(),
    product_overview: strOrEmpty(row.seo_product_overview).trim(),
    material_details: parseSeoArray(row.seo_material_details_json),
    size_note: strOrEmpty(row.seo_size_note).trim(),
    care_note: strOrEmpty(row.seo_care_note).trim(),
    order_information: parseSeoArray(row.seo_order_information),
    how_to_ask: strOrEmpty(row.seo_how_to_ask).trim(),
    service_note: strOrEmpty(row.seo_service_note).trim(),
    seo_title: strOrEmpty(row.seo_seo_title).trim(),
    seo_description: strOrEmpty(row.seo_seo_description).trim(),
    image_alt: strOrEmpty(row.seo_image_alt).trim(),
    content_status: strOrEmpty(row.seo_content_status).trim(),
    content_version: strOrEmpty(row.seo_content_version).trim(),
    updated_at: strOrEmpty(row.seo_updated_at).trim(),
  };
}

async function distinctValues(env: Env, column: string, category: string) {
  const query = baseWhere();
  if (category) {
    const l1Id = resolveLegacyCategoryToL1Id(category);
    if (l1Id) {
      query.where.push("(taxonomy_l1_id = ? OR (taxonomy_l1_id IS NULL AND category = ?))");
      query.params.push(l1Id, legacyCategoryForL1Id(l1Id));
    } else {
      query.where.push("category = ?");
      query.params.push(category);
    }
  }
  query.where.push(`${column} IS NOT NULL`);
  query.where.push(`${column} != ''`);
  const rows = await env.DB
    .prepare(`SELECT ${column} AS value, COUNT(*) AS count FROM products ${whereSql(query)} GROUP BY ${column} ORDER BY count DESC, value ASC`)
    .bind(...query.params)
    .all<{ value: string; count: number }>();
  return (rows.results || []).map((row) => ({ value: row.value, count: row.count }));
}

async function filters(env: Env, url: URL) {
  const category = clean(url.searchParams.get("category"));
  const [categoriesRows, taxonomyRows, subcategories, models] = await Promise.all([
    env.DB
      .prepare("SELECT category AS value, COUNT(*) AS count FROM products WHERE status = ? AND is_active = ? AND category IS NOT NULL AND category != '' GROUP BY category ORDER BY count DESC, value ASC")
      .bind("published", 1)
      .all<{ value: string; count: number }>(),
    env.DB
      .prepare("SELECT taxonomy_l1_id, taxonomy_l2_id, taxonomy_l3_id, COUNT(*) AS count FROM products WHERE status = ? AND is_active = ? GROUP BY taxonomy_l1_id, taxonomy_l2_id, taxonomy_l3_id")
      .bind("published", 1)
      .all<{ taxonomy_l1_id: string | null; taxonomy_l2_id: string | null; taxonomy_l3_id: string | null; count: number }>(),
    distinctValues(env, "subcategory", category),
    distinctValues(env, "model", category),
  ]);

  const taxonomyCounts: Record<string, number> = {};
  for (const row of taxonomyRows.results || []) {
    const count = Number(row.count || 0);
    if (count <= 0) continue;
    if (row.taxonomy_l1_id) taxonomyCounts[row.taxonomy_l1_id] = (taxonomyCounts[row.taxonomy_l1_id] || 0) + count;
    if (row.taxonomy_l2_id) taxonomyCounts[row.taxonomy_l2_id] = (taxonomyCounts[row.taxonomy_l2_id] || 0) + count;
    if (row.taxonomy_l3_id) taxonomyCounts[row.taxonomy_l3_id] = (taxonomyCounts[row.taxonomy_l3_id] || 0) + count;
  }

  const categories = (categoriesRows.results || []).map((row) => ({ value: row.value, count: row.count }));
  const brandQuery = baseWhere();
  const brandUrl = new URL(url);
  brandUrl.searchParams.delete("brand"); brandUrl.searchParams.delete("brands");
  addOptionalFilters(brandUrl, brandQuery);
  brandQuery.where.push("brand IS NOT NULL", "brand != ''");
  const brandRows = await env.DB.prepare(`SELECT brand AS value, COUNT(*) AS count FROM products ${whereSql(brandQuery)} GROUP BY brand`).bind(...brandQuery.params).all<{ value: string; count: number }>();
  const brands = brandRows.results || [];
  const cleanSubcategories = aggregateCanonicalCounts(
    subcategories,
    (value) => canonicalSubcategory(category, value),
    category === "Bags" ? BAG_SUBCATEGORY_ORDER : [],
  );
  const cleanBrands = aggregateCanonicalCounts(brands, canonicalBrand);
  const cleanModels = aggregateCanonicalCounts(models, (value) => (isVisibleFilterValue(value) ? clean(value, 200) : ""));

  const filtersCacheControl =
    Object.keys(taxonomyCounts).length === 0 && categories.length > 0
      ? "no-store"
      : CACHE_FILTERS;

  return jsonCached(
    {
      categories: categories.map((item) => item.value),
      subcategories: cleanSubcategories.map((item) => item.value),
      brands: cleanBrands.map((item) => item.value),
      models: cleanModels.map((item) => item.value),
      taxonomyCounts,
      counts: {
        categories,
        subcategories: cleanSubcategories,
        brands: cleanBrands,
        models: cleanModels,
      },
    },
    filtersCacheControl,
  );
}

const catalogApiWorker = {
  async fetch(request: Request, env: Env, ctx: ExecutionCtx): Promise<Response> {
    const url = new URL(request.url);
    const pathname = url.pathname.replace(/\/+$/, "") || "/";
    if (request.method === "OPTIONS") return json({ ok: true });
    if (pathname === "/health" && (request.method === "GET" || request.method === "HEAD")) {
      return json({ ok: true });
    }
    if (!isAuthorizedRequest(request, env)) {
      return json({ error: "Unauthorized" }, 403);
    }
    if (pathname === "/selections" || pathname.startsWith("/selections/")) {
      try {
        if (pathname === "/selections" && request.method === "POST") return await createSelection(request, env);
        if (pathname.startsWith("/selections/") && ["GET", "HEAD"].includes(request.method)) return await readSharedSelection(env, pathname.slice(12));
        return json({ error: "Not found" }, 404);
      } catch {
        return json({ error: "Sharing is temporarily unavailable." }, 503);
      }
    }
    // Cache GET and HEAD (curl -I). Everything else bypasses the cache entirely.
    if (request.method !== "GET" && request.method !== "HEAD") {
      return json({ error: "Method not allowed" }, 405);
    }

    try {
      if (pathname === "/related") {
        const code = clean(url.searchParams.get("code"), 160);
        if (!code) return json({ products: [] });
        return serveCached(ctx, {
          endpoint: "related",
          key: normalizedCacheKey(request, "related"),
          okCacheControl: CACHE_RELATED,
          produce: () => relatedProducts(env, code),
        });
      }

      if (pathname === "/selection-products") {
        const raw = url.searchParams.getAll("code");
        const codes = [...new Set(raw)];
        if (!codes.length || raw.length > PRODUCT_LOOKUP_LIMIT || codes.some(code => !PRODUCT_CODE.test(code))) {
          return json({ error: "Invalid product references." }, 400);
        }
        return json({ products: await selectionProducts(env.DB, codes) });
      }

      if (pathname === "/catalog") {
        const page = positiveInt(url.searchParams.get("page"), 1, 100000);
        const pageSize = positiveInt(url.searchParams.get("pageSize"), 24, 50);
        return serveCached(ctx, {
          endpoint: "catalog",
          key: normalizedCacheKey(request, "catalog"),
          okCacheControl: CACHE_CATALOG,
          extraHeaders: { "x-linmuse-page": String(page), "x-linmuse-limit": String(pageSize) },
          produce: () => listProducts(ctx, env, url),
        });
      }

      if (pathname === "/latest") {
        const page = positiveInt(url.searchParams.get("page"), 1, 100000);
        const pageSize = positiveInt(url.searchParams.get("pageSize"), 24, 50);
        return serveCached(ctx, {
          endpoint: "latest",
          key: normalizedCacheKey(request, "latest"),
          okCacheControl: CACHE_LATEST,
          extraHeaders: { "x-linmuse-page": String(page), "x-linmuse-limit": String(pageSize) },
          produce: () => listProducts(ctx, env, url, { latest: true }),
        });
      }

      if (pathname === "/filters") {
        return serveCached(ctx, {
          endpoint: "filters",
          key: normalizedCacheKey(request, "filters"),
          okCacheControl: CACHE_FILTERS,
          produce: () => filters(env, url),
        });
      }

      if (pathname === "/sitemap-products") {
        return serveCached(ctx, {
          endpoint: "sitemap-products",
          key: normalizedCacheKey(request, "sitemap-products"),
          okCacheControl: CACHE_SITEMAP_PRODUCTS,
          produce: () => sitemapProducts(env, url),
        });
      }

      if (pathname.startsWith("/product/")) {
        const id = pathname.slice("/product/".length);
        const decoded = clean(decodeURIComponent(id), 160);
        return serveCached(ctx, {
          endpoint: "product",
          key: normalizedCacheKey(request, "product", `/product/${encodeURIComponent(decoded)}`),
          okCacheControl: CACHE_PRODUCT,
          notFoundCacheControl: CACHE_PRODUCT_404,
          produce: () => getProduct(env, id),
        });
      }

      return json({ error: "Not found" }, 404);
    } catch (error) {
      return json({ error: error instanceof Error ? error.message : "Internal error" }, 500);
    }
  },
  async scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionCtx): Promise<void> {
    ctx.waitUntil(
      cleanupExpiredSelections(env).catch(() => {
        // Cleanup failures must never disrupt scheduled runtime or catalog traffic.
      }),
    );
  },
};

export default catalogApiWorker;
