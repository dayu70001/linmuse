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
  batch?: (statements: D1PreparedStatement[]) => Promise<unknown[]>;
};

type R2PutOptions = {
  httpMetadata?: { contentType?: string; cacheControl?: string };
  customMetadata?: Record<string, string>;
};

type R2ObjectHead = {
  key: string;
  size: number;
  httpMetadata?: { contentType?: string; cacheControl?: string };
  customMetadata?: Record<string, string>;
};

type R2Bucket = {
  head: (key: string) => Promise<R2ObjectHead | null>;
  put: (key: string, value: ArrayBuffer | Uint8Array | ReadableStream | string, options?: R2PutOptions) => Promise<R2ObjectHead | null>;
  delete: (keys: string | string[]) => Promise<void>;
  list: (options?: { prefix?: string; limit?: number }) => Promise<{ objects: Array<{ key: string }> }>;
};

export interface Env {
  DB: D1Database;
  SELECTION_DB?: D1Database;
  PRODUCT_IMAGES?: R2Bucket;
  CATALOG_API_AUTH_ENFORCED?: string;
  CATALOG_API_TOKEN?: string;
  CATALOG_PUBLISH_TOKEN?: string;
}

const SERVICE_TOKEN_HEADER = "x-linmuse-service-token";
const MEDIA_ORIGIN = "https://img.linmuse.com";
const PUBLISH_CODE_RE = /^LM-(?:APP|SHO|BAG|WAT|ACC|FRA|TST)-\d{4,12}$/;
const REAL_PUBLISH_CODE_RE = /^LM-(?:APP|SHO|BAG|WAT|ACC|FRA)-\d{4,12}$/;
const R2_MEDIA_KEY_RE = /^products\/(apparel|shoes|bags|watches|accessories|fragrances|test)\/(LM-(?:APP|SHO|BAG|WAT|ACC|FRA|TST)-\d{4,12})\/(thumbs|display)\/(0[1-9])\.webp$/;
const L1_PUBLISH_CONFIG: Record<string, { prefix: string; folder: string; legacyCategory: string }> = {
  clothing: { prefix: "APP", folder: "apparel", legacyCategory: "Apparel" },
  shoes: { prefix: "SHO", folder: "shoes", legacyCategory: "Shoes" },
  bags: { prefix: "BAG", folder: "bags", legacyCategory: "Bags" },
  watches: { prefix: "WAT", folder: "watches", legacyCategory: "Watches" },
  accessories: { prefix: "ACC", folder: "accessories", legacyCategory: "Accessories" },
  fragrances: { prefix: "FRA", folder: "fragrances", legacyCategory: "Fragrances" },
};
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

function isPublishAuthorized(request: Request, env: Env): boolean {
  const expected = String(env.CATALOG_PUBLISH_TOKEN ?? "").trim();
  if (expected.length < 32) return false;
  const auth = String(request.headers.get("authorization") ?? "").trim();
  const match = /^Bearer\s+(.+)$/i.exec(auth);
  if (!match) return false;
  const provided = match[1].trim();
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

const SORT_SQL = "ORDER BY COALESCE(NULLIF(imported_at, ''), created_at) DESC, product_code DESC";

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

// Multi-layer cache architecture (V3.1.4):
// Cloudflare Cache API (`caches.default`) is a no-op on `*.workers.dev` subdomains.
// We therefore layer:
//   L1: Per-isolate bounded LRU Memory Cache with TTL + 24h stale-if-error grace
//       + singleflight in-flight deduplication (eliminates repeat D1 reads & stampedes).
//   L2: Cloudflare Cache API (`caches.default`, activates automatically on custom domains).
//   L3: Precomputed 1-row D1 `catalog_stats_cache` (`global_snapshot`) for cold isolates.
//
// Cache scope separation:
//   - Listing / aggregation endpoints (`/catalog`, `/latest`, `/filters`, `/sitemap-products`, dynamic COUNT)
//     are versioned by `catalog_epoch`.
//   - Individual product & related endpoints (`/product/:id`, `/related`) use static `CACHE_SCHEMA_VERSION`
//     so publishing a new product NEVER wipes the cache of 8,127 unchanged products; only the modified
//     product's own cache keys are explicitly evicted.
const CACHE_SCHEMA_VERSION = "v322";
let cachedEpoch = `${CACHE_SCHEMA_VERSION}-0`;
let cachedProductEpoch = `${CACHE_SCHEMA_VERSION}-p0`;
let cachedEpochCheckedAt = 0;
const EPOCH_MEM_TTL_MS = 60_000;

const MEM_CACHE_MAX_ENTRIES = 1200;
const STALE_IF_ERROR_GRACE_MS = 24 * 60 * 60 * 1000;
const D1_CIRCUIT_COOLDOWN_MS = 30_000;
let d1CircuitOpenUntil = 0;

class BadRequestError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = "BadRequestError";
    this.status = status;
  }
}

const MAX_LIST_FILTER_ITEMS = 25;
const MAX_QUERY_BIND_PARAMS = 80;

type MemCacheEntry = {
  body: string;
  status: number;
  contentType: string;
  cacheControl: string;
  freshUntil: number;
  staleUntil: number;
};

const memCache = new Map<string, MemCacheEntry>();
const inFlightRequests = new Map<string, Promise<MemCacheEntry>>();

type GlobalStatsSnapshot = {
  totalPublished: number;
  taxonomyCounts: Record<string, number>;
  brandCountsAll: Record<string, number>;
  brandCountsByL1: Record<string, Record<string, number>>;
  epoch: string;
  updatedAt: string;
};

let memGlobalStats: { snapshot: GlobalStatsSnapshot; checkedAt: number } | null = null;
let globalStatsInFlight: Promise<GlobalStatsSnapshot> | null = null;
const GLOBAL_STATS_MEM_TTL_MS = 120_000;

function isD1OutageError(error: unknown): boolean {
  if (error instanceof BadRequestError) return false;
  const msg = error instanceof Error ? error.message : String(error || "");
  // Strictly match real D1 quota / overload / transient availability outages.
  // Do NOT match generic `D1_ERROR` (which includes SQL syntax / too many SQL variables / constraint errors).
  if (/too many SQL variables|SQLITE_CONSTRAINT|SQLITE_ERROR|syntax error/i.test(msg)) return false;
  return /exceeded|daily limit|quota|database is locked|overloaded|temporarily unavailable|too many requests|503|timed out|connection reset/i.test(msg);
}

function isD1CircuitOpen(now = Date.now()): boolean {
  return now < d1CircuitOpenUntil;
}

function tripD1Circuit(now = Date.now()): void {
  d1CircuitOpenUntil = now + D1_CIRCUIT_COOLDOWN_MS;
}

function memCacheGet(key: string): MemCacheEntry | undefined {
  const entry = memCache.get(key);
  if (!entry) return undefined;
  // Refresh LRU order
  memCache.delete(key);
  memCache.set(key, entry);
  return entry;
}

function memCacheSet(key: string, entry: MemCacheEntry): void {
  if (memCache.has(key)) memCache.delete(key);
  memCache.set(key, entry);
  while (memCache.size > MEM_CACHE_MAX_ENTRIES) {
    const oldest = memCache.keys().next().value;
    if (oldest === undefined) break;
    memCache.delete(oldest);
  }
}

function memCacheDeleteByPrefix(prefix: string): void {
  for (const key of memCache.keys()) {
    if (key.startsWith(prefix)) memCache.delete(key);
  }
}

function parseMaxAgeSeconds(cacheControl: string, fallbackSeconds = 300): number {
  const match = /(?:s-maxage|max-age)=(\d+)/i.exec(cacheControl);
  if (!match) return fallbackSeconds;
  const parsed = Number(match[1]);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallbackSeconds;
}

function responseFromMemEntry(entry: MemCacheEntry, cacheStatus: string, endpoint: string, extra: Record<string, string>, overrideCacheControl?: string): Response {
  const headers = new Headers({
    "content-type": entry.contentType || "application/json; charset=utf-8",
    "cache-control": overrideCacheControl ?? entry.cacheControl,
    "access-control-allow-origin": "*",
    "access-control-allow-methods": "GET, OPTIONS",
    "access-control-allow-headers": "content-type",
    "x-linmuse-cache": cacheStatus,
    "x-linmuse-cache-endpoint": endpoint,
  });
  for (const [k, v] of Object.entries(extra)) headers.set(k, v);
  return new Response(entry.body, { status: entry.status, headers });
}

function serviceUnavailableResponse(endpoint: string, extra: Record<string, string> = {}): Response {
  const headers = new Headers({
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "retry-after": "60",
    "access-control-allow-origin": "*",
    "access-control-allow-methods": "GET, OPTIONS",
    "access-control-allow-headers": "content-type",
    "x-linmuse-cache": "ERROR-503",
    "x-linmuse-cache-endpoint": endpoint,
  });
  for (const [k, v] of Object.entries(extra)) headers.set(k, v);
  return new Response(
    JSON.stringify({
      error: "Catalogue service temporarily unavailable. Please try again shortly.",
      retryable: true,
    }),
    { status: 503, headers },
  );
}

async function refreshEpochs(env: Env): Promise<{ catalogEpoch: string; productEpoch: string }> {
  const now = Date.now();
  if (now - cachedEpochCheckedAt < EPOCH_MEM_TTL_MS || isD1CircuitOpen(now)) {
    return { catalogEpoch: cachedEpoch, productEpoch: cachedProductEpoch };
  }
  cachedEpochCheckedAt = now;
  try {
    const res = await env.DB
      .prepare("SELECT key, value FROM catalog_meta WHERE key IN ('cache_epoch', 'product_evict_epoch')")
      .all<{ key?: string; value?: string }>();
    for (const row of res.results || []) {
      const k = clean(row.key || "", 64);
      const v = clean(row.value || "", 64);
      if (!v) continue;
      if (k === "cache_epoch") cachedEpoch = v;
      else if (k === "product_evict_epoch") cachedProductEpoch = v;
    }
  } catch (error) {
    if (isD1OutageError(error)) tripD1Circuit(now);
    // Graceful fallback: keep last known epochs without failing the request.
  }
  return { catalogEpoch: cachedEpoch, productEpoch: cachedProductEpoch };
}

async function getCacheVersion(env: Env): Promise<string> {
  return (await refreshEpochs(env)).catalogEpoch;
}

async function getProductCacheVersion(env: Env): Promise<string> {
  return (await refreshEpochs(env)).productEpoch;
}

function makeUniqueEpoch(prefix: string): string {
  const rand = crypto.randomUUID().replace(/-/g, "").slice(0, 6);
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
}

function evictProductCache(ctx: ExecutionCtx, origin: string, product?: { slug?: string; product_code?: string }, epoch = cachedProductEpoch): void {
  const cache = (caches as CloudflareCacheStorage).default;
  const targets: string[] = [];
  if (product?.slug) {
    const slugKey = `${origin}/product/${encodeURIComponent(product.slug)}?_cv=${encodeURIComponent(epoch)}`;
    targets.push(slugKey);
    memCache.delete(slugKey);
  }
  if (product?.product_code) {
    const codeKey = `${origin}/product/${encodeURIComponent(product.product_code)}?_cv=${encodeURIComponent(epoch)}`;
    const codeLowerKey = `${origin}/product/${encodeURIComponent(product.product_code.toLowerCase())}?_cv=${encodeURIComponent(epoch)}`;
    const relatedKey = `${origin}/related?code=${encodeURIComponent(product.product_code)}&_cv=${encodeURIComponent(epoch)}`;
    targets.push(codeKey, codeLowerKey, relatedKey);
    memCache.delete(codeKey);
    memCache.delete(codeLowerKey);
    memCache.delete(relatedKey);
  }
  if (targets.length > 0) {
    ctx.waitUntil(Promise.allSettled(targets.map((target) => cache.delete(new Request(target, { method: "GET" })))));
  }
}

// AUD-14: Cross-isolate invalidation for edited/unpublished/deleted existing products.
// Brand-new product inserts do NOT bump `product_evict_epoch` (preserving warm caches of unchanged products);
// only edits/unpublishes/deletes of existing published products bump it so all isolates converge within 60s.
async function bumpProductEvictEpoch(
  ctx: ExecutionCtx,
  env: Env,
  origin: string,
  product?: { slug?: string; product_code?: string },
): Promise<string> {
  const prevEpoch = cachedProductEpoch;
  const next = makeUniqueEpoch(`${CACHE_SCHEMA_VERSION}p`);
  const nowIso = new Date().toISOString();
  try {
    await env.DB
      .prepare(
        "INSERT INTO catalog_meta (key, value, updated_at) VALUES ('product_evict_epoch', ?, ?) " +
        "ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
      )
      .bind(next, nowIso)
      .run?.();
    cachedProductEpoch = next;
    cachedEpochCheckedAt = Date.now();
  } catch (error) {
    console.error("[linmuse-worker] bumpProductEvictEpoch failed:", error);
  }
  memCacheDeleteByPrefix(`${origin}/product/`);
  memCacheDeleteByPrefix(`${origin}/related`);
  if (product) evictProductCache(ctx, origin, product, prevEpoch);
  return cachedProductEpoch;
}

async function bumpCacheEpoch(
  ctx: ExecutionCtx,
  env: Env,
  origin: string,
  product?: { slug?: string; product_code?: string },
  options: { rebuildStats?: boolean } = {},
): Promise<string> {
  const prevEpoch = cachedEpoch;
  const next = makeUniqueEpoch(CACHE_SCHEMA_VERSION);
  const nowIso = new Date().toISOString();
  try {
    await env.DB
      .prepare(
        "INSERT INTO catalog_meta (key, value, updated_at) VALUES ('cache_epoch', ?, ?) " +
        "ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
      )
      .bind(next, nowIso)
      .run?.();
    cachedEpoch = next;
    cachedEpochCheckedAt = Date.now();
  } catch (error) {
    console.error("[linmuse-worker] bumpCacheEpoch failed:", error);
  }
  if (options.rebuildStats) {
    await rebuildGlobalStatsSnapshot(env, cachedEpoch);
  }
  // Evict listing & stats entries in local isolate memory; keep unchanged /product/* and /related warm.
  memCacheDeleteByPrefix(`${origin}/catalog`);
  memCacheDeleteByPrefix(`${origin}/latest`);
  memCacheDeleteByPrefix(`${origin}/filters`);
  memCacheDeleteByPrefix(`${origin}/sitemap-products`);
  memCacheDeleteByPrefix(`${origin}/__internal/count/`);
  if (product) evictProductCache(ctx, origin, product);

  const cache = (caches as CloudflareCacheStorage).default;
  const targets = [
    `${origin}/catalog?_cv=${encodeURIComponent(prevEpoch)}`,
    `${origin}/latest?_cv=${encodeURIComponent(prevEpoch)}`,
    `${origin}/filters?_cv=${encodeURIComponent(prevEpoch)}`,
    `${origin}/sitemap-products?meta=1&pageSize=1000&_cv=${encodeURIComponent(prevEpoch)}`,
  ];
  ctx.waitUntil(Promise.allSettled(targets.map((target) => cache.delete(new Request(target, { method: "GET" })))));
  return cachedEpoch;
}

const CACHE_CATALOG = "public, max-age=600, s-maxage=600, stale-while-revalidate=1800";
const CACHE_LATEST = "public, max-age=600, s-maxage=600, stale-while-revalidate=1800";
const CACHE_PRODUCT = "public, max-age=1800, s-maxage=1800, stale-while-revalidate=3600";
const CACHE_RELATED = "public, max-age=3600, s-maxage=3600, stale-while-revalidate=7200";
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

// Only these business params are allowed into the normalized cache key AND SQL
// builder for each endpoint (AUD-01). Anything else is ignored by BOTH layers.
const ALLOWED_CACHE_PARAMS: Record<string, readonly string[]> = {
  catalog: ["category", "subcategory", "taxonomy", "brand", "search", "page", "pageSize", "categories", "subcategories", "brands", "sort"],
  latest: ["category", "page", "pageSize"],
  filters: ["category", "subcategory", "taxonomy", "categories", "subcategories", "search"],
  related: ["code"],
  "sitemap-products": ["page", "pageSize", "meta"],
};

function sanitizeEndpointUrl(src: URL, endpoint: string): URL {
  const cleanUrl = new URL(src.origin + src.pathname);
  const allowed = ALLOWED_CACHE_PARAMS[endpoint] || [];
  for (const name of allowed) {
    const raw = src.searchParams.get(name);
    if (raw == null || IGNORED_CACHE_PARAMS.has(name)) continue;
    cleanUrl.searchParams.set(name, raw);
  }
  return cleanUrl;
}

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

function normalizeCacheParamValue(endpoint: string, name: string, raw: string): string {
  const value = clean(raw, 4000);
  if (!value) return "";
  if (name === "category") {
    const l1 = resolveLegacyCategoryToL1Id(value);
    return l1 || value.toLowerCase();
  }
  if (name === "taxonomy" || name === "categories" || name === "subcategories" || name === "brands") {
    const arr = parseJsonArray(value)
      .filter((item): item is string => typeof item === "string" && item.trim().length > 0)
      .map((item) => {
        if (name === "categories") return resolveLegacyCategoryToL1Id(item) || clean(item, 120);
        if (name === "brands") return canonicalBrand(item) || clean(item, 120);
        return clean(item, 200);
      })
      .filter(Boolean);
    if (arr.length === 0) return "";
    const uniqueSorted = [...new Set(arr)].sort((a, b) => a.localeCompare(b));
    return JSON.stringify(uniqueSorted);
  }
  if (name === "brand") {
    return canonicalBrand(value) || value;
  }
  if (name === "search") {
    const sanitized = sanitizeSearchInput(value);
    if (!sanitized) return "";
    return /^LM-[A-Z]{2,5}-\d{3,12}$/i.test(sanitized) ? sanitized.toUpperCase() : sanitized.toLowerCase();
  }
  if (name === "page") {
    const p = positiveInt(value, 1, 100000);
    return p === 1 ? "" : String(p);
  }
  if (name === "pageSize") {
    const max = endpoint === "sitemap-products" ? 1000 : endpoint === "latest" ? 200 : 50;
    const def = endpoint === "sitemap-products" ? 1000 : 24;
    const ps = positiveInt(value, def, max);
    return ps === def ? "" : String(ps);
  }
  if (name === "sort") {
    return value === "oldest" ? "oldest" : "";
  }
  if (name === "code") {
    return value.toUpperCase();
  }
  return value;
}

// Build a normalized GET Request to use as the Cache key. Only the whitelisted
// business params for the endpoint are kept (canonicalized + sorted), so
// `?category=Apparel&page=1&utm_source=x` and `?category=Clothing` collapse to
// the exact same key.
function normalizedCacheKey(request: Request, endpoint: string, cacheVersion: string, pathOverride?: string) {
  const src = new URL(request.url);
  const key = new URL(src.origin + (pathOverride ?? src.pathname));
  const allowed = ALLOWED_CACHE_PARAMS[endpoint] || [];
  const pairs: Array<[string, string]> = [];
  for (const name of allowed) {
    const raw = src.searchParams.get(name);
    if (raw == null || IGNORED_CACHE_PARAMS.has(name)) continue;
    const value = normalizeCacheParamValue(endpoint, name, raw);
    if (!value) continue;
    pairs.push([name, value]);
  }
  pairs.sort((a, b) => a[0].localeCompare(b[0]));
  for (const [name, value] of pairs) key.searchParams.set(name, value);
  key.searchParams.set("_cv", cacheVersion);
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

// Multi-layer Cache wrapper:
//   1. In-isolate MemCache (fresh HIT -> 0 D1 reads even on *.workers.dev)
//   2. Cloudflare Cache API (caches.default HIT on custom domains / local miniflare)
//   3. Circuit-breaker & Stale-If-Error fallback during D1 outages/quota exhaustion
//   4. Singleflight deduplication on cache MISS so concurrent requests share 1 D1 query
async function serveCached(ctx: ExecutionCtx, opts: ServeCachedOptions): Promise<Response> {
  const cache = (caches as CloudflareCacheStorage).default;
  const extra = opts.extraHeaders || {};
  const cacheKeyStr = opts.key.url;
  const now = Date.now();

  // Layer 1: In-isolate Memory Cache
  const memHit = memCacheGet(cacheKeyStr);
  if (memHit && memHit.freshUntil > now) {
    return responseFromMemEntry(memHit, "HIT-MEM", opts.endpoint, extra);
  }

  // Layer 2: Cloudflare Edge Cache API
  const edgeHit = await cache.match(opts.key).catch(() => undefined);
  if (edgeHit) {
    const body = await edgeHit.text();
    const cc = edgeHit.headers.get("cache-control") || opts.okCacheControl;
    const contentType = edgeHit.headers.get("content-type") || "application/json; charset=utf-8";
    if (edgeHit.status === 200 || (edgeHit.status === 404 && opts.notFoundCacheControl)) {
      const ttlMs = parseMaxAgeSeconds(cc, 300) * 1000;
      memCacheSet(cacheKeyStr, {
        body,
        status: edgeHit.status,
        contentType,
        cacheControl: cc,
        freshUntil: now + ttlMs,
        staleUntil: edgeHit.status === 200 ? now + Math.max(ttlMs, STALE_IF_ERROR_GRACE_MS) : now + ttlMs,
      });
    }
    const headers = new Headers(edgeHit.headers);
    headers.set("x-linmuse-cache", "HIT-EDGE");
    headers.set("x-linmuse-cache-endpoint", opts.endpoint);
    for (const [k, v] of Object.entries(extra)) headers.set(k, v);
    return new Response(body, { status: edgeHit.status, statusText: edgeHit.statusText, headers });
  }

  // Circuit breaker: avoid hammering D1 when quota is exhausted or D1 is unavailable.
  if (isD1CircuitOpen(now)) {
    if (memHit && memHit.status === 200 && memHit.staleUntil > now) {
      return responseFromMemEntry(memHit, "STALE-ON-ERROR", opts.endpoint, extra, "public, max-age=60, s-maxage=60");
    }
    return serviceUnavailableResponse(opts.endpoint, extra);
  }

  // Singleflight deduplication: coalesce concurrent misses for the exact same key.
  let pending = inFlightRequests.get(cacheKeyStr);
  let isOwner = false;
  if (!pending) {
    isOwner = true;
    pending = (async () => {
      const fresh = await opts.produce();
      const body = await fresh.text();
      const freshCacheControl = fresh.headers.get("cache-control") || "";
      const contentType = fresh.headers.get("content-type") || "application/json; charset=utf-8";
      let storeCacheControl: string | undefined;
      if (freshCacheControl.includes("no-store")) storeCacheControl = undefined;
      else if (fresh.status === 200) storeCacheControl = opts.okCacheControl;
      else if (fresh.status === 404 && opts.notFoundCacheControl) storeCacheControl = opts.notFoundCacheControl;

      const entry: MemCacheEntry = {
        body,
        status: fresh.status,
        contentType,
        cacheControl: storeCacheControl || freshCacheControl || "no-store",
        freshUntil: 0,
        staleUntil: 0,
      };
      if (storeCacheControl) {
        const producedAt = Date.now();
        const ttlMs = parseMaxAgeSeconds(storeCacheControl, 300) * 1000;
        entry.freshUntil = producedAt + ttlMs;
        entry.staleUntil = fresh.status === 200 ? producedAt + Math.max(ttlMs, STALE_IF_ERROR_GRACE_MS) : producedAt + ttlMs;
        memCacheSet(cacheKeyStr, entry);
        const toStore = responseFromMemEntry(entry, "MISS", opts.endpoint, extra);
        ctx.waitUntil(cache.put(opts.key, toStore.clone()).catch(() => {}));
      }
      return entry;
    })();
    inFlightRequests.set(cacheKeyStr, pending);
  }

  try {
    const entry = await pending;
    return responseFromMemEntry(entry, isOwner ? "MISS" : "HIT-COALESCED", opts.endpoint, extra);
  } catch (error) {
    if (error instanceof BadRequestError) {
      return json({ error: error.message }, error.status);
    }
    if (isD1OutageError(error)) {
      tripD1Circuit();
      if (memHit && memHit.status === 200 && memHit.staleUntil > Date.now()) {
        return responseFromMemEntry(memHit, "STALE-ON-ERROR", opts.endpoint, extra, "public, max-age=60, s-maxage=60");
      }
      return serviceUnavailableResponse(opts.endpoint, extra);
    }
    console.error(`[linmuse-worker] unexpected error in ${opts.endpoint}:`, error);
    return json({ error: "Internal server error" }, 500);
  } finally {
    if (isOwner) inFlightRequests.delete(cacheKeyStr);
  }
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

function sanitizeSearchInput(value: string | null | undefined): string {
  const cleaned = clean(value || "", 120);
  if (!cleaned) return "";
  // Strip pure wildcard/punctuation noise so invalid searches don't trigger expensive LIKE scans.
  const meaningful = cleaned.replace(/[%_*?.,;:'"`~!@#$^&()+={}[\]|\\/<>]+/g, " ").replace(/\s+/g, " ").trim();
  if (!meaningful) return "";
  return cleaned;
}

const EXACT_LM_CODE_RE = /^LM-[A-Z]{2,5}-\d{3,12}$/i;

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
    const list = [...l1Ids].sort();
    clauses.push(list.length === 1 ? "taxonomy_l1_id = ?" : `taxonomy_l1_id IN (${list.map(() => "?").join(", ")})`);
    params.push(...list);
  }
  if (l2Ids.size > 0) {
    const list = [...l2Ids].sort();
    clauses.push(list.length === 1 ? "taxonomy_l2_id = ?" : `taxonomy_l2_id IN (${list.map(() => "?").join(", ")})`);
    params.push(...list);
  }
  if (l3Ids.size > 0) {
    const list = [...l3Ids].sort();
    clauses.push(list.length === 1 ? "taxonomy_l3_id = ?" : `taxonomy_l3_id IN (${list.map(() => "?").join(", ")})`);
    params.push(...list);
  }
  if (clauses.length > 0) {
    query.where.push(clauses.length === 1 ? clauses[0] : `(${clauses.join(" OR ")})`);
    query.params.push(...params);
    return true;
  }
  return false;
}

type ParsedFilterSpec = {
  scopeL1Id: string;
  taxonomyNodeIds: string[];
  hasUnmappedLegacySub: boolean;
  canonicalBrands: string[];
  model: string;
  search: string;
  exactProductCode: string;
  hasLikeSearch: boolean;
  impossible: boolean;
};

function addOptionalFilters(
  url: URL,
  query: QueryBuild,
  options: { includeSearch?: boolean; includeCategory?: boolean; latestOnly?: boolean } = {},
): ParsedFilterSpec {
  const includeCategory = options.includeCategory !== false;
  const latestOnly = options.latestOnly === true;
  const category = clean(url.searchParams.get("category"));
  const subcategory = latestOnly ? "" : clean(url.searchParams.get("subcategory"));
  const brand = latestOnly ? "" : clean(url.searchParams.get("brand"));
  const model = "";
  const rawSearch = !latestOnly && options.includeSearch !== false ? sanitizeSearchInput(url.searchParams.get("search")) : "";

  const readList = (name: string) => {
    if (latestOnly) return [];
    const rawParam = url.searchParams.get(name);
    if (rawParam && rawParam.length > 4000) {
      throw new BadRequestError(`Filter parameter '${name}' is too large.`);
    }
    const items = parseJsonArray(rawParam).filter((value): value is string => typeof value === "string" && value.trim().length > 0);
    if (items.length > MAX_LIST_FILTER_ITEMS) {
      throw new BadRequestError(`Too many values in filter parameter '${name}' (max ${MAX_LIST_FILTER_ITEMS}).`);
    }
    return items;
  };
  const rawTaxonomy = readList("taxonomy");
  const categories = readList("categories");
  const subcategories = readList("subcategories");
  const selectedBrands = readList("brands");

  let scopeL1Id = "";
  let impossible = false;

  if (includeCategory && category) {
    const l1Id = resolveLegacyCategoryToL1Id(category);
    if (l1Id) {
      scopeL1Id = l1Id;
      query.where.push("taxonomy_l1_id = ?");
      query.params.push(l1Id);
    } else {
      query.where.push("category = ?");
      query.params.push(category);
      impossible = true;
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

  let hasUnmappedLegacySub = false;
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
      if (unmappedLegacySubPairs.length > 0) hasUnmappedLegacySub = true;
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
      impossible = true;
    }
  } else if (subcategory) {
    const mapped = resolveLegacySubcategoryToTaxonomyIds(category, subcategory);
    if (mapped.length > 0) {
      for (const id of mapped) resolvedTaxonomyIds.add(id);
      appendTaxonomyFilterClause(query, mapped);
    } else {
      hasUnmappedLegacySub = true;
      query.where.push("subcategory = ?");
      query.params.push(subcategory);
    }
  }

  const canonicalBrands: string[] = [];
  if (selectedBrands.length || brand) {
    const rawBrandInputs = selectedBrands.length ? selectedBrands : [brand];
    const canonSet = new Set<string>();
    for (const b of rawBrandInputs) {
      const c = canonicalBrand(b);
      if (c) canonSet.add(c);
    }
    canonicalBrands.push(...[...canonSet].sort());
    // AUD-12: Production D1 brand values are normalized to canonical names (0 non-canonical alias rows),
    // and PUT /internal/v1/products enforces canonicalBrand(). Querying `brand = ?` for single brands
    // directly hits `idx_products_visible_brand_date_sort` and `idx_products_visible_tax_l*_brand_date_sort`
    // without falling back to a full date-index scan or TEMP B-TREE.
    if (canonicalBrands.length > 1) {
      query.where.push(`brand IN (${canonicalBrands.map(() => "?").join(", ")})`);
      query.params.push(...canonicalBrands);
    } else if (canonicalBrands.length === 1) {
      query.where.push("brand = ?");
      query.params.push(canonicalBrands[0]);
    }
  }
  if (model) {
    query.where.push("model = ?");
    query.params.push(model);
  }

  let exactProductCode = "";
  let hasLikeSearch = false;
  if (rawSearch) {
    if (EXACT_LM_CODE_RE.test(rawSearch)) {
      exactProductCode = rawSearch.toUpperCase();
      query.where.push("product_code = ?");
      query.params.push(exactProductCode);
    } else {
      hasLikeSearch = true;
      const like = `%${rawSearch.replace(/[%_]/g, " ")}%`;
      query.where.push("(product_code LIKE ? OR title LIKE ? OR brand LIKE ? OR model LIKE ?)");
      query.params.push(like, like, like, like);
    }
  }

  if (query.params.length > MAX_QUERY_BIND_PARAMS) {
    throw new BadRequestError(`Too many filter parameters combined (max ${MAX_QUERY_BIND_PARAMS}).`);
  }

  return {
    scopeL1Id,
    taxonomyNodeIds: [...resolvedTaxonomyIds].sort(),
    hasUnmappedLegacySub,
    canonicalBrands,
    model,
    search: rawSearch,
    exactProductCode,
    hasLikeSearch,
    impossible,
  };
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

function legacyCategoriesFromTaxonomyCounts(taxonomyCounts: Record<string, number>): Array<{ value: string; count: number }> {
  const rows: Array<{ value: string; count: number }> = [];
  for (const [l1Id, legacyName] of Object.entries(LEGACY_CATEGORY_BY_L1)) {
    const count = Number(taxonomyCounts[l1Id] || 0);
    if (count > 0) rows.push({ value: legacyName, count });
  }
  return rows.sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));
}

function sortedBrandEntriesFromRecord(map: Record<string, number> | undefined): Array<{ value: string; count: number }> {
  if (!map) return [];
  return Object.entries(map)
    .filter(([, count]) => Number(count) > 0)
    .map(([value, count]) => ({ value, count: Number(count) }))
    .sort((a, b) => a.value.localeCompare(b.value));
}

async function rebuildGlobalStatsSnapshot(env: Env, catalogEpoch: string): Promise<GlobalStatsSnapshot> {
  // Only 2 covering-index aggregations (never scans product_seo_content, descriptions, or dead columns).
  const [taxonomyRows, brandRows] = await Promise.all([
    env.DB
      .prepare(
        "SELECT taxonomy_l1_id, taxonomy_l2_id, taxonomy_l3_id, COUNT(*) AS count " +
        "FROM products WHERE status = ? AND is_active = ? " +
        "GROUP BY taxonomy_l1_id, taxonomy_l2_id, taxonomy_l3_id",
      )
      .bind("published", 1)
      .all<{ taxonomy_l1_id: string | null; taxonomy_l2_id: string | null; taxonomy_l3_id: string | null; count: number }>(),
    env.DB
      .prepare(
        "SELECT taxonomy_l1_id, brand, COUNT(*) AS count " +
        "FROM products WHERE status = ? AND is_active = ? AND brand IS NOT NULL AND brand != '' " +
        "GROUP BY taxonomy_l1_id, brand",
      )
      .bind("published", 1)
      .all<{ taxonomy_l1_id: string | null; brand: string | null; count: number }>(),
  ]);

  let totalPublished = 0;
  const taxonomyCounts: Record<string, number> = {};
  for (const row of taxonomyRows.results || []) {
    const count = Number(row.count || 0);
    if (count <= 0) continue;
    totalPublished += count;
    if (row.taxonomy_l1_id) taxonomyCounts[row.taxonomy_l1_id] = (taxonomyCounts[row.taxonomy_l1_id] || 0) + count;
    if (row.taxonomy_l2_id) taxonomyCounts[row.taxonomy_l2_id] = (taxonomyCounts[row.taxonomy_l2_id] || 0) + count;
    if (row.taxonomy_l3_id) taxonomyCounts[row.taxonomy_l3_id] = (taxonomyCounts[row.taxonomy_l3_id] || 0) + count;
  }

  const brandCountsAll: Record<string, number> = {};
  const brandCountsByL1: Record<string, Record<string, number>> = {};
  for (const row of brandRows.results || []) {
    const count = Number(row.count || 0);
    if (count <= 0) continue;
    const canon = canonicalBrand(row.brand);
    if (!canon) continue;
    brandCountsAll[canon] = (brandCountsAll[canon] || 0) + count;
    if (row.taxonomy_l1_id) {
      const bucket = brandCountsByL1[row.taxonomy_l1_id] || (brandCountsByL1[row.taxonomy_l1_id] = {});
      bucket[canon] = (bucket[canon] || 0) + count;
    }
  }

  const updatedAt = new Date().toISOString();
  const snapshot: GlobalStatsSnapshot = {
    totalPublished,
    taxonomyCounts,
    brandCountsAll,
    brandCountsByL1,
    epoch: catalogEpoch,
    updatedAt,
  };

  try {
    await env.DB
      .prepare(
        "INSERT INTO catalog_stats_cache (stat_key, payload, epoch, updated_at) VALUES ('global_snapshot', ?, ?, ?) " +
        "ON CONFLICT(stat_key) DO UPDATE SET payload = excluded.payload, epoch = excluded.epoch, updated_at = excluded.updated_at",
      )
      .bind(JSON.stringify(snapshot), catalogEpoch, updatedAt)
      .run?.();
  } catch {
    // Graceful fallback before migration 0006 or in minimal mocks.
  }

  memGlobalStats = { snapshot, checkedAt: Date.now() };
  return snapshot;
}

async function getGlobalStatsSnapshot(env: Env, catalogEpoch: string): Promise<GlobalStatsSnapshot> {
  const now = Date.now();
  if (
    memGlobalStats &&
    memGlobalStats.snapshot.epoch === catalogEpoch &&
    now - memGlobalStats.checkedAt < GLOBAL_STATS_MEM_TTL_MS
  ) {
    return memGlobalStats.snapshot;
  }

  if (isD1CircuitOpen(now) && memGlobalStats) {
    return memGlobalStats.snapshot;
  }

  if (globalStatsInFlight) return globalStatsInFlight;

  globalStatsInFlight = (async () => {
    try {
      // Cold isolate fast path: 1-row lookup in catalog_stats_cache.
      try {
        const cachedRow = await env.DB
          .prepare("SELECT payload, epoch, updated_at FROM catalog_stats_cache WHERE stat_key = 'global_snapshot' LIMIT 1")
          .first<{ payload?: string; epoch?: string; updated_at?: string }>();
        if (cachedRow?.payload) {
          const parsed = JSON.parse(cachedRow.payload) as Partial<GlobalStatsSnapshot>;
          if (
            typeof parsed.totalPublished === "number" &&
            parsed.taxonomyCounts &&
            parsed.brandCountsAll &&
            parsed.brandCountsByL1
          ) {
            const rowEpoch = clean(cachedRow.epoch || parsed.epoch || "", 64);
            const snapshot: GlobalStatsSnapshot = {
              totalPublished: parsed.totalPublished,
              taxonomyCounts: parsed.taxonomyCounts,
              brandCountsAll: parsed.brandCountsAll,
              brandCountsByL1: parsed.brandCountsByL1,
              epoch: rowEpoch || catalogEpoch,
              updatedAt: cachedRow.updated_at || parsed.updatedAt || new Date().toISOString(),
            };
            // AUD-13: Only accept persisted snapshot when its epoch matches `catalogEpoch`.
            // If epochs diverge (e.g. after batch publish or drift), self-heal via authoritative rebuild!
            if (rowEpoch === catalogEpoch) {
              memGlobalStats = { snapshot, checkedAt: Date.now() };
              return snapshot;
            }
          }
        }
      } catch (err) {
        if (isD1OutageError(err)) throw err;
        // Table may not exist yet before migration 0006 -> fall through to rebuild.
      }

      return await rebuildGlobalStatsSnapshot(env, catalogEpoch);
    } catch (error) {
      if (isD1OutageError(error)) tripD1Circuit();
      if (memGlobalStats) return memGlobalStats.snapshot;
      throw error;
    } finally {
      globalStatsInFlight = null;
    }
  })();

  return globalStatsInFlight;
}

type StatsProductTuple = {
  status?: string | null;
  is_active?: number | null;
  taxonomy_l1_id?: string | null;
  taxonomy_l2_id?: string | null;
  taxonomy_l3_id?: string | null;
  brand?: string | null;
};

function adjustCountRecord(map: Record<string, number>, key: string | null | undefined, delta: number): void {
  if (!key) return;
  const next = (map[key] || 0) + delta;
  if (next <= 0) delete map[key];
  else map[key] = next;
}

async function applyIncrementalStatsDelta(
  env: Env,
  previous: StatsProductTuple | null,
  next: StatsProductTuple | null,
  epoch: string,
): Promise<void> {
  const wasPublic = Boolean(previous && previous.status === "published" && Number(previous.is_active) === 1);
  const isPublic = Boolean(next && next.status === "published" && Number(next.is_active) === 1);
  if (!wasPublic && !isPublic) return;

  // Read existing 1-row snapshot if present; if absent, skip (lazy rebuild will populate on next read).
  let snapshot: GlobalStatsSnapshot | null = memGlobalStats?.snapshot
    ? JSON.parse(JSON.stringify(memGlobalStats.snapshot)) as GlobalStatsSnapshot
    : null;
  if (!snapshot) {
    try {
      const row = await env.DB
        .prepare("SELECT payload, epoch, updated_at FROM catalog_stats_cache WHERE stat_key = 'global_snapshot' LIMIT 1")
        .first<{ payload?: string; epoch?: string; updated_at?: string }>();
      if (row?.payload) {
        snapshot = JSON.parse(row.payload) as GlobalStatsSnapshot;
      }
    } catch {
      return;
    }
  }
  if (!snapshot) return;

  const applyTuple = (item: StatsProductTuple, delta: number) => {
    snapshot!.totalPublished = Math.max(0, snapshot!.totalPublished + delta);
    adjustCountRecord(snapshot!.taxonomyCounts, item.taxonomy_l1_id, delta);
    adjustCountRecord(snapshot!.taxonomyCounts, item.taxonomy_l2_id, delta);
    adjustCountRecord(snapshot!.taxonomyCounts, item.taxonomy_l3_id, delta);
    const canon = canonicalBrand(item.brand);
    if (canon) {
      adjustCountRecord(snapshot!.brandCountsAll, canon, delta);
      if (item.taxonomy_l1_id) {
        const l1Bucket = snapshot!.brandCountsByL1[item.taxonomy_l1_id] || (snapshot!.brandCountsByL1[item.taxonomy_l1_id] = {});
        adjustCountRecord(l1Bucket, canon, delta);
      }
    }
  };

  if (wasPublic && previous) applyTuple(previous, -1);
  if (isPublic && next) applyTuple(next, +1);

  const nowIso = new Date().toISOString();
  snapshot.epoch = epoch;
  snapshot.updatedAt = nowIso;

  try {
    await env.DB
      .prepare(
        "INSERT INTO catalog_stats_cache (stat_key, payload, epoch, updated_at) VALUES ('global_snapshot', ?, ?, ?) " +
        "ON CONFLICT(stat_key) DO UPDATE SET payload = excluded.payload, epoch = excluded.epoch, updated_at = excluded.updated_at",
      )
      .bind(JSON.stringify(snapshot), epoch, nowIso)
      .run?.();
  } catch {
    // Ignore if catalog_stats_cache absent in minimal mock.
  }
  memGlobalStats = { snapshot, checkedAt: Date.now() };
}

function resolveExactCountFromSnapshot(snapshot: GlobalStatsSnapshot, spec: ParsedFilterSpec): number | null {
  if (spec.impossible) return 0;
  if (spec.hasUnmappedLegacySub || spec.model || spec.search) return null;

  const hasBrands = spec.canonicalBrands.length > 0;
  const hasTaxonomy = spec.taxonomyNodeIds.length > 0;

  // 1. Unfiltered catalogue
  if (!spec.scopeL1Id && !hasTaxonomy && !hasBrands) {
    return snapshot.totalPublished;
  }

  // 2. Single L1 category only
  if (spec.scopeL1Id && !hasTaxonomy && !hasBrands) {
    return snapshot.taxonomyCounts[spec.scopeL1Id] || 0;
  }

  // 3. Taxonomy filter(s) only (with optional L1 scope), no brand/search
  if (hasTaxonomy && !hasBrands) {
    const selectedSet = new Set<string>();
    for (const id of spec.taxonomyNodeIds) {
      const node = getTaxonomyNode(id);
      if (!node) continue;
      if (spec.scopeL1Id && node.l1Id !== spec.scopeL1Id) continue;
      selectedSet.add(node.id);
    }
    if (selectedSet.size === 0) return 0;
    // Remove descendants whose ancestor is already selected so partitions are strictly disjoint.
    let total = 0;
    for (const id of selectedSet) {
      const node = getTaxonomyNode(id);
      if (!node) continue;
      if (node.level === 2 && selectedSet.has(node.l1Id)) continue;
      if (node.level === 3 && (selectedSet.has(node.l1Id) || (node.l2Id && selectedSet.has(node.l2Id)))) continue;
      total += snapshot.taxonomyCounts[id] || 0;
    }
    return total;
  }

  // 4. Single brand only (unscoped or single L1 scope), no L2/L3 taxonomy
  if (hasBrands && spec.canonicalBrands.length === 1 && !hasTaxonomy) {
    const targetBrand = spec.canonicalBrands[0];
    if (spec.scopeL1Id) {
      return snapshot.brandCountsByL1[spec.scopeL1Id]?.[targetBrand] || 0;
    }
    return snapshot.brandCountsAll[targetBrand] || 0;
  }

  return null;
}

async function getCachedCount(
  ctx: ExecutionCtx,
  env: Env,
  origin: string,
  where: string,
  params: unknown[],
  cacheVersion: string,
  spec?: ParsedFilterSpec,
): Promise<number> {
  if (spec) {
    if (spec.impossible) return 0;
    const snapshot = await getGlobalStatsSnapshot(env, cacheVersion);
    const exact = resolveExactCountFromSnapshot(snapshot, spec);
    if (exact !== null) return exact;
  }

  const sig = JSON.stringify([cacheVersion, where, params]);
  const digest = await crypto.subtle.digest("SHA-256", textEncoder.encode(sig));
  const hash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("").slice(0, 32);
  const countUrl = `${origin}/__internal/count/${hash}`;
  const now = Date.now();

  // Layer 1: In-isolate MemCache (independent of page, pageSize, sort)
  const memHit = memCacheGet(countUrl);
  if (memHit && memHit.freshUntil > now) {
    try {
      const parsed = JSON.parse(memHit.body) as { total?: number };
      if (typeof parsed.total === "number") return parsed.total;
    } catch {
      // ignore malformed
    }
  }

  // Layer 2: Cloudflare Cache API
  const cache = (caches as CloudflareCacheStorage).default;
  const key = new Request(countUrl, { method: "GET" });
  const hit = await cache.match(key).catch(() => undefined);
  if (hit) {
    const data = await hit.json().catch(() => null) as { total?: number } | null;
    if (data && typeof data.total === "number") {
      const ttlMs = parseMaxAgeSeconds(CACHE_COUNT, 600) * 1000;
      memCacheSet(countUrl, {
        body: JSON.stringify({ total: data.total }),
        status: 200,
        contentType: "application/json; charset=utf-8",
        cacheControl: CACHE_COUNT,
        freshUntil: now + ttlMs,
        staleUntil: now + STALE_IF_ERROR_GRACE_MS,
      });
      return data.total;
    }
  }

  if (isD1CircuitOpen(now) && memHit && memHit.staleUntil > now) {
    const parsed = JSON.parse(memHit.body) as { total?: number };
    if (typeof parsed.total === "number") return parsed.total;
  }

  // Singleflight for dynamic COUNT queries
  let pending = inFlightRequests.get(countUrl);
  let isOwner = false;
  if (!pending) {
    isOwner = true;
    pending = (async () => {
      const totalRow = await env.DB
        .prepare(`SELECT COUNT(*) AS total FROM products ${where}`)
        .bind(...params)
        .first<{ total: number }>();
      const total = Number(totalRow?.total || 0);
      const body = JSON.stringify({ total });
      const producedAt = Date.now();
      const ttlMs = parseMaxAgeSeconds(CACHE_COUNT, 600) * 1000;
      const entry: MemCacheEntry = {
        body,
        status: 200,
        contentType: "application/json; charset=utf-8",
        cacheControl: CACHE_COUNT,
        freshUntil: producedAt + ttlMs,
        staleUntil: producedAt + STALE_IF_ERROR_GRACE_MS,
      };
      memCacheSet(countUrl, entry);
      const stored = jsonCached({ total }, CACHE_COUNT);
      ctx.waitUntil(cache.put(key, stored.clone()).catch(() => {}));
      return entry;
    })();
    inFlightRequests.set(countUrl, pending);
  }

  try {
    const entry = await pending;
    const parsed = JSON.parse(entry.body) as { total?: number };
    return Number(parsed.total || 0);
  } catch (error) {
    if (isD1OutageError(error)) tripD1Circuit();
    if (memHit && memHit.staleUntil > Date.now()) {
      const parsed = JSON.parse(memHit.body) as { total?: number };
      if (typeof parsed.total === "number") return parsed.total;
    }
    throw error;
  } finally {
    if (isOwner) inFlightRequests.delete(countUrl);
  }
}

async function listProducts(ctx: ExecutionCtx, env: Env, url: URL, cacheVersion: string, options: { latest?: boolean } = {}) {
  const safeUrl = sanitizeEndpointUrl(url, options.latest ? "latest" : "catalog");
  const page = positiveInt(safeUrl.searchParams.get("page"), 1, 100000);
  const pageSize = positiveInt(safeUrl.searchParams.get("pageSize"), 24, options.latest ? 200 : 50);
  const query = baseWhere();
  const spec = addOptionalFilters(safeUrl, query, { includeSearch: !options.latest, latestOnly: Boolean(options.latest) });

  if (spec.impossible) {
    return jsonCached({ products: [], total: 0, page: 1, pageSize, totalPages: 1 }, options.latest ? CACHE_LATEST : CACHE_CATALOG);
  }

  // Fast path: exact LM product code search -> 1 PK lookup, 0 COUNT(*) query!
  if (spec.exactProductCode && !options.latest) {
    const qualifiedWhere = `WHERE ${query.where.map(qualifyWhereForJoin).join(" AND ")}`;
    const matched = await env.DB
      .prepare(
        `SELECT ${LIGHT_QUALIFIED}, seo.display_title AS seo_display_title ` +
        `FROM products p ` +
        `LEFT JOIN product_seo_content seo ON seo.product_code = p.product_code ` +
        `${qualifiedWhere} LIMIT 1`,
      )
      .bind(...query.params)
      .all();
    const rows = matched.results || [];
    return jsonCached(
      {
        products: rows,
        total: rows.length,
        page: 1,
        pageSize,
        totalPages: 1,
      },
      CACHE_CATALOG,
    );
  }

  const where = whereSql(query);

  // For /latest, resolve total from precomputed global_snapshot (0 extra D1 COUNT queries).
  // For /catalog, getCachedCount also resolves all common filters from global_snapshot (0/1 D1 read).
  let total: number;
  if (options.latest) {
    const snapshot = await getGlobalStatsSnapshot(env, cacheVersion);
    total = resolveExactCountFromSnapshot(snapshot, spec) ?? snapshot.totalPublished;
  } else {
    total = await getCachedCount(ctx, env, url.origin, where, query.params, cacheVersion, spec);
  }

  if (total === 0) {
    return jsonCached({ products: [], total: 0, page: 1, pageSize, totalPages: 1 }, options.latest ? CACHE_LATEST : CACHE_CATALOG);
  }

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(page, totalPages);
  const safeOffset = (safePage - 1) * pageSize;

  const direction = !options.latest && url.searchParams.get("sort") === "oldest" ? "ASC" : "DESC";
  const bareSort = `ORDER BY COALESCE(NULLIF(imported_at, ''), created_at) ${direction}, product_code ${direction}`;
  const qualifiedSort = `ORDER BY COALESCE(NULLIF(p.imported_at, ''), p.created_at) ${direction}, p.product_code ${direction}`;

  // Deep pagination optimization: when skipping >= 48 rows without LIKE search,
  // scan ONLY `product_code` via covering index first, then hydrate the final 24 rows by PK.
  if (safeOffset >= 48 && !spec.hasLikeSearch) {
    const codeRows = await env.DB
      .prepare(`SELECT product_code FROM products ${where} ${bareSort} LIMIT ? OFFSET ?`)
      .bind(...query.params, pageSize, safeOffset)
      .all<{ product_code: string }>();
    const codes = (codeRows.results || []).map((r) => r.product_code).filter(Boolean);
    if (codes.length === 0) {
      return jsonCached({ products: [], total, page: safePage, pageSize, totalPages }, options.latest ? CACHE_LATEST : CACHE_CATALOG);
    }
    const hydrated = await env.DB
      .prepare(
        `SELECT ${LIGHT_QUALIFIED}, seo.display_title AS seo_display_title ` +
        `FROM products p ` +
        `LEFT JOIN product_seo_content seo ON seo.product_code = p.product_code ` +
        `WHERE p.product_code IN (${codes.map(() => "?").join(", ")})`,
      )
      .bind(...codes)
      .all<{ product_code: string }>();
    const byCode = new Map((hydrated.results || []).map((r) => [r.product_code, r]));
    const ordered = codes.map((c) => byCode.get(c)).filter(Boolean);
    return jsonCached(
      {
        products: ordered,
        total,
        page: safePage,
        pageSize,
        totalPages,
      },
      options.latest ? CACHE_LATEST : CACHE_CATALOG,
    );
  }

  const qualifiedWhere = where ? `WHERE ${query.where.map(qualifyWhereForJoin).join(" AND ")}` : "";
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
    options.latest ? CACHE_LATEST : CACHE_CATALOG,
  );
}

async function relatedProducts(env: Env, code: string) {
  const source = await env.DB.prepare(
    "SELECT category, subcategory, taxonomy_id, taxonomy_l1_id, taxonomy_l2_id, taxonomy_l3_id, brand FROM products WHERE product_code = ? AND status = 'published' AND is_active = 1 LIMIT 1",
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
    // Tier 1: same Taxonomy V1.0 leaf + brand (covering index: idx_products_visible_tax_id_brand_date_sort)
    if (brand) {
      const t1 = await env.DB.prepare(
        `SELECT product_code FROM products
         WHERE status = 'published' AND is_active = 1 AND taxonomy_id = ? AND brand = ?
         ORDER BY COALESCE(NULLIF(imported_at, ''), created_at) DESC, product_code DESC LIMIT 7`,
      ).bind(taxonomyId, brand).all<{ product_code: string }>();
      appendRows(t1.results);
    }

    // Tier 2: same Taxonomy V1.0 leaf (covering index: idx_products_visible_tax_id_date_sort)
    // Fetching `6 + seen.size` from the covering index and filtering `seen` in JS avoids
    // dynamic `NOT IN (?, ...)` query shapes and guarantees a pure index-only range stop.
    if (picked.length < 6) {
      const t2 = await env.DB.prepare(
        `SELECT product_code FROM products
         WHERE status = 'published' AND is_active = 1 AND taxonomy_id = ?
         ORDER BY COALESCE(NULLIF(imported_at, ''), created_at) DESC, product_code DESC LIMIT ?`,
      ).bind(taxonomyId, 6 + seen.size).all<{ product_code: string }>();
      appendRows(t2.results);
    }

    // Tier 3: same Taxonomy V1.0 L2 branch (covering index: idx_products_visible_tax_l2_date_sort)
    // Skip when taxonomy_id === taxonomy_l2_id (terminal L2 leaf already scanned in Tier 2!).
    if (picked.length < 6 && taxonomyL2Id && taxonomyL2Id !== taxonomyId) {
      const t3 = await env.DB.prepare(
        `SELECT product_code FROM products
         WHERE status = 'published' AND is_active = 1 AND taxonomy_l2_id = ?
         ORDER BY COALESCE(NULLIF(imported_at, ''), created_at) DESC, product_code DESC LIMIT ?`,
      ).bind(taxonomyL2Id, 6 + seen.size).all<{ product_code: string }>();
      appendRows(t3.results);
    }
  }

  // Final tier: same L1 category fallback (covering index: idx_products_visible_tax_l1_date_sort)
  if (picked.length < 6 && taxonomyL1Id) {
    const t4 = await env.DB.prepare(
      `SELECT product_code FROM products
       WHERE status = 'published' AND is_active = 1 AND taxonomy_l1_id = ?
       ORDER BY COALESCE(NULLIF(imported_at, ''), created_at) DESC, product_code DESC LIMIT ?`,
    ).bind(taxonomyL1Id, 6 + seen.size).all<{ product_code: string }>();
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

async function sitemapProducts(env: Env, url: URL, cacheVersion: string) {
  const pageSize = positiveInt(url.searchParams.get("pageSize"), 1000, 1000);
  if (url.searchParams.get("meta") === "1") {
    const snapshot = await getGlobalStatsSnapshot(env, cacheVersion);
    const total = snapshot.totalPublished;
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

async function filters(env: Env, url: URL, cacheVersion: string) {
  // Always read global taxonomyCounts & derived categories from the precomputed 1-row snapshot
  // (0 D1 reads in warm isolate, 1 D1 read in cold isolate).
  // Dead legacy SQL aggregations (`GROUP BY category`, `GROUP BY subcategory`, `GROUP BY model`)
  // are completely removed (eliminates >2.8M rows read/day).
  const snapshot = await getGlobalStatsSnapshot(env, cacheVersion);
  const taxonomyCounts = snapshot.taxonomyCounts;
  const categories = legacyCategoriesFromTaxonomyCounts(taxonomyCounts);

  const brandQuery = baseWhere();
  const brandUrl = sanitizeEndpointUrl(url, "filters");
  brandUrl.searchParams.delete("brand");
  brandUrl.searchParams.delete("brands");
  brandUrl.searchParams.delete("model");
  const spec = addOptionalFilters(brandUrl, brandQuery);

  let cleanBrands: Array<{ value: string; count: number }>;
  if (spec.impossible) {
    cleanBrands = [];
  } else if (!spec.hasUnmappedLegacySub && !spec.model && !spec.search && spec.taxonomyNodeIds.length === 0) {
    // Fast path: global /filters or single L1 /filters?category=... -> 0 extra D1 queries!
    cleanBrands = spec.scopeL1Id
      ? sortedBrandEntriesFromRecord(snapshot.brandCountsByL1[spec.scopeL1Id])
      : sortedBrandEntriesFromRecord(snapshot.brandCountsAll);
  } else if (
    !spec.hasUnmappedLegacySub &&
    !spec.model &&
    !spec.search &&
    spec.taxonomyNodeIds.length === 1 &&
    getTaxonomyNode(spec.taxonomyNodeIds[0])?.level === 1 &&
    (!spec.scopeL1Id || spec.scopeL1Id === spec.taxonomyNodeIds[0])
  ) {
    // Fast path: ?taxonomy=["clothing"] or ?categories=["Clothing"] -> 0 extra D1 queries!
    cleanBrands = sortedBrandEntriesFromRecord(snapshot.brandCountsByL1[spec.taxonomyNodeIds[0]]);
  } else {
    // Scoped path (L2/L3 multi-select or search): run only the single indexed brand GROUP BY.
    brandQuery.where.push("brand IS NOT NULL", "brand != ''");
    const brandRows = await env.DB
      .prepare(`SELECT brand AS value, COUNT(*) AS count FROM products ${whereSql(brandQuery)} GROUP BY brand`)
      .bind(...brandQuery.params)
      .all<{ value: string; count: number }>();
    cleanBrands = aggregateCanonicalCounts(brandRows.results || [], canonicalBrand);
  }

  const filtersCacheControl =
    Object.keys(taxonomyCounts).length === 0 && categories.length > 0
      ? "no-store"
      : CACHE_FILTERS;

  return jsonCached(
    {
      categories: categories.map((item) => item.value),
      subcategories: [],
      brands: cleanBrands.map((item) => item.value),
      models: [],
      taxonomyCounts,
      counts: {
        categories,
        subcategories: [],
        brands: cleanBrands,
        models: [],
      },
    },
    filtersCacheControl,
  );
}

async function sha256Hex(bytes: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

function isValidWebp(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 16) return false;
  return (
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  );
}

const R2_VERSION_PARAM_RE = /^[0-9a-f]{8,16}$/i;
const FORBIDDEN_PRICE_KEY_RE = /^(?:prices?|variants?|cost(?:_?cny(?:_?minor)?)?|retail_?price|sale_?price|wholesale_?price|currency)$/i;
const PUBLIC_PRICE_LEAK_RE = /(?:[¥￥💰]\s*\d{2,6}|\b(?:CNY|RMB)\s*\d{2,6}|\b\d{2,6}(?:\.\d{1,2})?\s*(?:CNY|RMB|yuan)\b|(?:^|[\s(（【\[])[pP]\s*[:：]?\s*[¥￥]?\d{2,5}(?:\.\d{1,2})?(?=$|[\s,.;:!?/\\\-—–|+·•)）】\]]))/mu;
const SAFE_MODEL_P_CODE_RE = /\b[pP](?:6000|20\s*(?:pro|lite|plus)?|30\s*(?:pro|lite|plus)?|40\s*(?:pro|lite|plus)?|50\s*(?:pro|lite|plus)?|60\s*(?:pro|art|pro\+)?|70\s*(?:pro|ultra)?|3000|9000|202[0-9]|100g)\b/gi;

function hasForbiddenPriceKey(obj: unknown, depth = 0): boolean {
  if (!obj || typeof obj !== "object" || depth > 4) return false;
  if (Array.isArray(obj)) return obj.some((item) => hasForbiddenPriceKey(item, depth + 1));
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    if (FORBIDDEN_PRICE_KEY_RE.test(k)) return true;
    if (k === "publicPricesExposed" && v === true) return true;
    if (v && typeof v === "object" && hasForbiddenPriceKey(v, depth + 1)) return true;
  }
  return false;
}

function containsLeakedSupplierPrice(text: string): boolean {
  if (!text) return false;
  const masked = text.replace(SAFE_MODEL_P_CODE_RE, " ");
  return PUBLIC_PRICE_LEAK_RE.test(masked);
}

function r2KeyFromPublicUrl(urlValue: string, expectedCode: string, expectedVariant: "thumbs" | "display", expectedFolder: string): { key: string; slot: string } | null {
  try {
    const parsed = new URL(urlValue);
    if (parsed.origin !== MEDIA_ORIGIN) return null;
    if (parsed.hash) return null;
    for (const [paramKey, paramVal] of parsed.searchParams.entries()) {
      if (paramKey !== "v" || !R2_VERSION_PARAM_RE.test(paramVal)) return null;
    }
    const key = parsed.pathname.slice(1);
    if (!key || parsed.pathname !== `/${key}`) return null;
    const match = R2_MEDIA_KEY_RE.exec(key);
    if (!match) return null;
    const [, folder, code, variant, slot] = match;
    if (folder !== expectedFolder || code !== expectedCode || variant !== expectedVariant) return null;
    return { key, slot };
  } catch {
    return null;
  }
}

async function readInternalProduct(env: Env, codeOrSlug: string) {
  const key = clean(codeOrSlug, 160);
  if (!key) return null;
  const row = await env.DB
    .prepare(
      `SELECT ${DETAIL_QUALIFIED}, ${SEO_QUALIFIED} ` +
      `FROM products p ` +
      `LEFT JOIN product_seo_content seo ON seo.product_code = p.product_code ` +
      `WHERE p.product_code = ? OR p.slug = ? LIMIT 1`,
    )
    .bind(key, key.toLowerCase())
    .first<Record<string, unknown> & SeoContentRow>();
  if (!row) return null;
  const seoBundle = buildSeoContentBundle(row);
  const cleanRow: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    if (!k.startsWith("seo_")) cleanRow[k] = v;
  }
  const galleryImages = parseJsonArray(row.gallery_image_urls);
  const galleryThumbs = parseJsonArray(row.gallery_thumbnail_urls);
  return {
    ...cleanRow,
    id: cleanRow.product_code,
    productCode: cleanRow.product_code,
    gallery_thumbnail_urls: galleryThumbs,
    gallery_image_urls: galleryImages,
    media_count: galleryImages.length,
    seo_content: seoBundle,
  };
}

async function allocateUniqueProductCode(env: Env, prefix: string): Promise<string> {
  // Ensure sequence row exists, seeded from existing products with this prefix (indexed range lookup).
  const existingSeq = await env.DB
    .prepare("SELECT last_num FROM product_code_sequences WHERE prefix = ? LIMIT 1")
    .bind(prefix)
    .first<{ last_num: number }>();
  if (!existingSeq) {
    const likePattern = `LM-${prefix}-%`;
    const maxRow = await env.DB
      .prepare("SELECT MAX(CAST(substr(product_code, 8) AS INTEGER)) AS max_num FROM products WHERE product_code LIKE ?")
      .bind(likePattern)
      .first<{ max_num: number | null }>();
    const seed = prefix === "TST" ? Math.max(9000, Number(maxRow?.max_num || 0)) : Math.max(0, Number(maxRow?.max_num || 0));
    await env.DB
      .prepare("INSERT OR IGNORE INTO product_code_sequences (prefix, last_num) VALUES (?, ?)")
      .bind(prefix, seed)
      .run?.();
  }
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const bumped = await env.DB
      .prepare(
        "INSERT INTO product_code_sequences (prefix, last_num) VALUES (?, 1) " +
        "ON CONFLICT(prefix) DO UPDATE SET last_num = product_code_sequences.last_num + 1 " +
        "RETURNING last_num",
      )
      .bind(prefix)
      .first<{ last_num: number }>();
    const num = Number(bumped?.last_num || 1);
    const code = `LM-${prefix}-${String(num).padStart(4, "0")}`;
    const conflict = await env.DB
      .prepare("SELECT 1 FROM products WHERE product_code = ? OR slug = ? LIMIT 1")
      .bind(code, code.toLowerCase())
      .first();
    if (!conflict) return code;
  }
  throw new Error("Unable to allocate a unique product code");
}

async function handleInternalPublish(request: Request, env: Env, ctx: ExecutionCtx, url: URL, pathname: string): Promise<Response> {
  if (!isPublishAuthorized(request, env)) {
    return json({ error: "Forbidden" }, 403);
  }

  // Health / connection probe
  if (pathname === "/internal/v1/health" && (request.method === "GET" || request.method === "HEAD")) {
    return json({
      ok: true,
      service: "linmuse-catalog-publish",
      dbReady: Boolean(env.DB),
      r2Ready: Boolean(env.PRODUCT_IMAGES),
    });
  }

  // POST /internal/v1/cache/refresh -> single coalesced batch cache refresh (1 epoch bump + 1 authoritative stats rebuild)
  if (pathname === "/internal/v1/cache/refresh" && request.method === "POST") {
    let body: Record<string, unknown> = {};
    try {
      const text = await request.text();
      if (text.trim()) body = JSON.parse(text) as Record<string, unknown>;
    } catch {
      return json({ error: "Invalid JSON payload" }, 400);
    }
    const rebuildStats = body.rebuildStats !== false;
    const cacheEpoch = await bumpCacheEpoch(ctx, env, url.origin, undefined, { rebuildStats });
    let productEpoch: string | null = null;
    if (body.evictProducts === true) {
      productEpoch = await bumpProductEvictEpoch(ctx, env, url.origin);
    }
    return json({ ok: true, cacheEpoch, productEpoch, rebuilt: rebuildStats });
  }

  // POST /internal/v1/identity -> idempotent canonical LM-{PREFIX}-{NNNN} allocation
  if (pathname === "/internal/v1/identity" && request.method === "POST") {
    let body: Record<string, unknown>;
    try {
      body = (await request.json()) as Record<string, unknown>;
    } catch {
      return json({ error: "Invalid JSON payload" }, 400);
    }
    const supplierId = clean(String(body.supplierId || ""), 120);
    const supplierProductId = clean(String(body.supplierProductId || ""), 180);
    const taxonomyL1Id = clean(String(body.taxonomyL1Id || ""), 60).toLowerCase();
    const controlledTest = body.controlledTest === true;
    if (!supplierId || !supplierProductId) {
      return json({ error: "Missing supplierId or supplierProductId" }, 400);
    }
    const l1Cfg = controlledTest
      ? { prefix: "TST", folder: "test", legacyCategory: "Accessories" }
      : L1_PUBLISH_CONFIG[taxonomyL1Id];
    if (!l1Cfg) {
      return json({ error: "Invalid taxonomyL1Id for product code allocation" }, 400);
    }
    const sourceFingerprint = `${controlledTest ? "test" : "wecatalog"}:${supplierId}:${supplierProductId}`;

    // 1. Check existing publish_identities record first (idempotent retry!)
    const mapped = await env.DB
      .prepare("SELECT product_code, slug, r2_folder FROM publish_identities WHERE source_fingerprint = ? LIMIT 1")
      .bind(sourceFingerprint)
      .first<{ product_code: string; slug: string; r2_folder: string }>();
    if (mapped) {
      const existing = await readInternalProduct(env, mapped.product_code);
      return json({
        id: mapped.product_code,
        productCode: mapped.product_code,
        slug: mapped.slug,
        r2Folder: mapped.r2_folder,
        sourceFingerprint,
        existing,
      });
    }

    // 2. Check existing products table by source_fingerprint
    const existingByFp = await env.DB
      .prepare("SELECT product_code, slug FROM products WHERE source_fingerprint = ? LIMIT 1")
      .bind(sourceFingerprint)
      .first<{ product_code: string; slug: string }>();
    if (existingByFp) {
      const existing = await readInternalProduct(env, existingByFp.product_code);
      return json({
        id: existingByFp.product_code,
        productCode: existingByFp.product_code,
        slug: existingByFp.slug,
        r2Folder: l1Cfg.folder,
        sourceFingerprint,
        existing,
      });
    }

    // 3. Allocate a new unique LM-{PREFIX}-{NNNN} atomically
    const productCode = await allocateUniqueProductCode(env, l1Cfg.prefix);
    const slug = productCode.toLowerCase();
    const nowIso = new Date().toISOString();
    await env.DB
      .prepare(
        "INSERT OR IGNORE INTO publish_identities (source_fingerprint, product_code, slug, r2_folder, created_at) VALUES (?, ?, ?, ?, ?)",
      )
      .bind(sourceFingerprint, productCode, slug, l1Cfg.folder, nowIso)
      .run?.();

    // Re-read in case of concurrent identity race for the same source_fingerprint
    const finalMap = await env.DB
      .prepare("SELECT product_code, slug, r2_folder FROM publish_identities WHERE source_fingerprint = ? LIMIT 1")
      .bind(sourceFingerprint)
      .first<{ product_code: string; slug: string; r2_folder: string }>();
    const finalCode = finalMap?.product_code || productCode;
    const finalSlug = finalMap?.slug || slug;
    const finalFolder = finalMap?.r2_folder || l1Cfg.folder;
    const existing = await readInternalProduct(env, finalCode);
    return json({
      id: finalCode,
      productCode: finalCode,
      slug: finalSlug,
      r2Folder: finalFolder,
      sourceFingerprint,
      existing,
    });
  }

  // Media routes: HEAD / PUT / POST /internal/v1/products/:code/media
  const mediaMatch = /^\/internal\/v1\/products\/([^/]+)\/media$/.exec(pathname);
  if (mediaMatch) {
    if (!env.PRODUCT_IMAGES) {
      return json({ error: "R2 PRODUCT_IMAGES binding is not configured" }, 503);
    }
    const code = clean(decodeURIComponent(mediaMatch[1]), 64).toUpperCase();
    if (!PUBLISH_CODE_RE.test(code)) {
      return json({ error: "Invalid product code" }, 400);
    }

    if (request.method === "HEAD") {
      const key = clean(url.searchParams.get("key"), 300);
      const expectedSha = clean(url.searchParams.get("sha256"), 64).toLowerCase();
      const keyMatch = R2_MEDIA_KEY_RE.exec(key);
      if (!keyMatch || keyMatch[2] !== code) {
        return new Response(null, { status: 400, headers: { "cache-control": "no-store" } });
      }
      const head = await env.PRODUCT_IMAGES.head(key);
      if (!head) {
        return new Response(null, { status: 404, headers: { "cache-control": "no-store" } });
      }
      const storedSha = String(head.customMetadata?.sha256 || "").toLowerCase();
      if (expectedSha && storedSha !== expectedSha) {
        return new Response(null, { status: 404, headers: { "cache-control": "no-store" } });
      }
      const versionedUrl = storedSha ? `${MEDIA_ORIGIN}/${key}?v=${storedSha.slice(0, 8)}` : `${MEDIA_ORIGIN}/${key}`;
      return new Response(null, {
        status: 200,
        headers: {
          "cache-control": "no-store",
          "content-type": head.httpMetadata?.contentType || "image/webp",
          "content-length": String(head.size),
          "x-linmuse-sha256": storedSha,
          "x-linmuse-url": versionedUrl,
        },
      });
    }

    if (request.method === "PUT" || request.method === "POST") {
      const variantParam = clean(url.searchParams.get("variant"), 16).toLowerCase();
      const indexParam = clean(url.searchParams.get("index"), 4);
      const folderParam = clean(url.searchParams.get("folder"), 32).toLowerCase();
      const expectedSha = clean(url.searchParams.get("sha256"), 64).toLowerCase();
      const variantDir = variantParam === "thumb" || variantParam === "thumbs"
        ? "thumbs"
        : variantParam === "display"
          ? "display"
          : "";
      if (!variantDir || !/^0[1-9]$/.test(indexParam)) {
        return json({ error: "Invalid media variant or index (expected thumb|display and 01..09)" }, 400);
      }
      const isTestCode = code.startsWith("LM-TST-");
      if (isTestCode && folderParam !== "test") {
        return json({ error: "Test product codes may only write to folder=test" }, 400);
      }
      if (!isTestCode && folderParam === "test") {
        return json({ error: "Production product codes may not write to folder=test" }, 400);
      }
      const key = `products/${folderParam}/${code}/${variantDir}/${indexParam}.webp`;
      if (!R2_MEDIA_KEY_RE.test(key)) {
        return json({ error: "Invalid R2 media key" }, 400);
      }
      const contentType = String(request.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
      if (contentType !== "image/webp") {
        return json({ error: "Only image/webp uploads are accepted" }, 415);
      }
      const contentLength = Number(request.headers.get("content-length") || 0);
      if (Number.isFinite(contentLength) && contentLength > 8 * 1024 * 1024) {
        return json({ error: "Image size out of range (16B - 8MB)" }, 413);
      }
      const buf = await request.arrayBuffer();
      if (buf.byteLength < 16 || buf.byteLength > 8 * 1024 * 1024) {
        return json({ error: "Image size out of range (16B - 8MB)" }, 400);
      }
      const bytes = new Uint8Array(buf);
      if (!isValidWebp(bytes)) {
        return json({ error: "Invalid WebP image payload" }, 400);
      }
      const actualSha = await sha256Hex(buf);
      if (expectedSha && actualSha !== expectedSha) {
        return json({ error: "SHA-256 checksum mismatch" }, 400);
      }
      await env.PRODUCT_IMAGES.put(key, bytes, {
        httpMetadata: {
          contentType: "image/webp",
          cacheControl: "public, max-age=31536000, immutable",
        },
        customMetadata: {
          sha256: actualSha,
          product_code: code,
          variant: variantDir,
        },
      });
      const versionedUrl = `${MEDIA_ORIGIN}/${key}?v=${actualSha.slice(0, 8)}`;
      return json({
        ok: true,
        key,
        url: versionedUrl,
        size: bytes.byteLength,
        sha256: actualSha,
      });
    }

    return json({ error: "Method not allowed" }, 405);
  }

  // Product routes: GET / PUT / DELETE /internal/v1/products/:code
  const prodMatch = /^\/internal\/v1\/products\/([^/]+)$/.exec(pathname);
  if (prodMatch) {
    const code = clean(decodeURIComponent(prodMatch[1]), 64).toUpperCase();

    if (request.method === "GET") {
      if (!PUBLISH_CODE_RE.test(code)) {
        return json({ error: "Product not found" }, 404);
      }
      const product = await readInternalProduct(env, code);
      if (!product) return json({ error: "Product not found" }, 404);
      return json({ product });
    }

    if (request.method === "DELETE") {
      if (!PUBLISH_CODE_RE.test(code)) {
        return json({ error: "Invalid product code" }, 400);
      }
      const existing = await env.DB
        .prepare("SELECT product_code, slug, status, is_active, taxonomy_l1_id FROM products WHERE product_code = ? LIMIT 1")
        .bind(code)
        .first<{ product_code: string; slug: string | null; status: string | null; is_active: number | null; taxonomy_l1_id: string | null }>();
      if (existing && (existing.status === "published" || Number(existing.is_active) === 1)) {
        return json({ error: "Cannot delete a published or active product via internal endpoint" }, 403);
      }
      if (!existing && !code.startsWith("LM-TST-")) {
        return json({ error: "Draft product not found" }, 404);
      }
      // Atomic published-product protection on all 3 tables (AUD-22 TOCTOU fix):
      // delete `products` first only when not published/active, and guard child/identity tables with NOT EXISTS.
      const stmts = [
        env.DB.prepare("DELETE FROM products WHERE product_code = ? AND COALESCE(status, '') <> 'published' AND COALESCE(is_active, 0) = 0").bind(code),
        env.DB.prepare("DELETE FROM product_seo_content WHERE product_code = ? AND NOT EXISTS (SELECT 1 FROM products WHERE product_code = ? AND (status = 'published' OR is_active = 1))").bind(code, code),
        env.DB.prepare("DELETE FROM publish_identities WHERE product_code = ? AND NOT EXISTS (SELECT 1 FROM products WHERE product_code = ? AND (status = 'published' OR is_active = 1))").bind(code, code),
      ];
      if (env.DB.batch) await env.DB.batch(stmts);
      else for (const s of stmts) await s.run?.();

      evictProductCache(ctx, url.origin, { product_code: code, slug: existing?.slug || code.toLowerCase() });

      // AUD-17: Clean up R2 objects for deleted drafts (both test and non-test drafts), verifying no published row remains.
      let deletedR2Keys = 0;
      if (env.PRODUCT_IMAGES) {
        const stillLive = await env.DB
          .prepare("SELECT 1 FROM products WHERE product_code = ? LIMIT 1")
          .bind(code)
          .first();
        if (!stillLive) {
          const folder = code.startsWith("LM-TST-")
            ? "test"
            : (existing?.taxonomy_l1_id ? L1_PUBLISH_CONFIG[existing.taxonomy_l1_id]?.folder : null);
          if (folder) {
            const listed = await env.PRODUCT_IMAGES.list({ prefix: `products/${folder}/${code}/`, limit: 100 });
            const keys = (listed.objects || []).map((o) => o.key);
            if (keys.length > 0) {
              await env.PRODUCT_IMAGES.delete(keys);
              deletedR2Keys = keys.length;
            }
          }
        }
      }
      return json({ ok: true, deletedCode: code, deletedR2Keys });
    }

    if (request.method === "PUT") {
      if (!PUBLISH_CODE_RE.test(code)) {
        return json({ error: "Invalid product code format" }, 400);
      }
      if (!env.PRODUCT_IMAGES) {
        return json({ error: "R2 PRODUCT_IMAGES binding is not configured" }, 503);
      }
      let body: Record<string, unknown>;
      try {
        body = (await request.json()) as Record<string, unknown>;
      } catch {
        return json({ error: "Invalid JSON payload" }, 400);
      }

      // Strict LINMUSE price-isolation guard (AUD-23): forbid top-level & nested price fields.
      if (hasForbiddenPriceKey(body)) {
        return json({ error: "Price fields are forbidden on LINMUSE catalog publish payloads" }, 400);
      }

      const payloadCode = clean(String(body.productCode || code), 64).toUpperCase();
      if (payloadCode !== code) {
        return json({ error: "productCode mismatch with URL" }, 400);
      }
      const slug = clean(String(body.slug || code.toLowerCase()), 120).toLowerCase();
      const title = clean(String(body.title || ""), 300);
      const description = String(body.description || "").trim().slice(0, 16000);
      const rawBrand = clean(String(body.brand || ""), 120);
      const brand = canonicalBrand(rawBrand) || rawBrand;
      const taxonomyId = clean(String(body.taxonomy_id || ""), 120);
      const sourceAlbumUrl = clean(String(body.source_album_url || ""), 2000);
      const sourceFingerprint = clean(String(body.source_fingerprint || ""), 300);
      const importBatchId = clean(String(body.import_batch_id || "collector-v1.1"), 120);
      const requestedStatus = clean(String(body.status || "published"), 32).toLowerCase();
      const requestedActive = body.is_active === 0 || body.is_active === false || requestedStatus !== "published" ? 0 : 1;

      if (!title || !description || !brand) {
        return json({ error: "Missing required fields: title, description, or brand" }, 400);
      }
      if (!["published", "draft"].includes(requestedStatus)) {
        return json({ error: "status must be 'published' or 'draft'" }, 400);
      }

      const seoIn = (body.seo_content && typeof body.seo_content === "object" ? body.seo_content : {}) as Record<string, unknown>;
      const displayTitle = clean(String(seoIn.display_title || title), 300) || title;
      const productOverview = String(seoIn.product_overview || description).trim().slice(0, 16000) || description;
      const seoTitle = clean(String(seoIn.seo_title || displayTitle), 300) || displayTitle;
      const seoDescription = clean(String(seoIn.seo_description || productOverview.replace(/\s+/g, " ")), 320);
      const imageAlt = clean(String(seoIn.image_alt || displayTitle), 300) || displayTitle;

      // Server-side text price-leak guard for public products (AUD-23)
      if (
        requestedStatus === "published" &&
        [title, description, displayTitle, productOverview, seoTitle, seoDescription, imageAlt].some(containsLeakedSupplierPrice)
      ) {
        return json({ error: "Public product text fields must not contain supplier prices or currency quotes" }, 400);
      }

      const isTestCode = code.startsWith("LM-TST-");
      if (isTestCode && (requestedStatus === "published" || requestedActive === 1)) {
        return json({ error: "Controlled test codes (LM-TST-*) may only be written as non-public draft records" }, 400);
      }
      if (!isTestCode && !REAL_PUBLISH_CODE_RE.test(code)) {
        return json({ error: "Invalid production product code" }, 400);
      }

      const leaf = getTaxonomyNode(taxonomyId);
      if (!leaf || !leaf.isLeaf) {
        return json({ error: `Invalid Taxonomy V1.0 leaf id: ${taxonomyId}` }, 400);
      }
      const l1Cfg = L1_PUBLISH_CONFIG[leaf.l1Id];
      if (!l1Cfg) {
        return json({ error: `Unsupported taxonomy L1 id: ${leaf.l1Id}` }, 400);
      }
      const expectedFolder = isTestCode ? "test" : l1Cfg.folder;

      const galleryThumbs = Array.isArray(body.gallery_thumbnail_urls)
        ? body.gallery_thumbnail_urls.filter((x): x is string => typeof x === "string" && x.length > 0)
        : [];
      const galleryImages = Array.isArray(body.gallery_image_urls)
        ? body.gallery_image_urls.filter((x): x is string => typeof x === "string" && x.length > 0)
        : [];
      if (galleryThumbs.length < 4 || galleryThumbs.length > 9 || galleryImages.length !== galleryThumbs.length) {
        return json({ error: "Products must have 4-9 matching thumbnail and display image URLs" }, 400);
      }

      const thumbKeys: string[] = [];
      const displayKeys: string[] = [];
      const seenSlots = new Set<string>();
      for (let i = 0; i < galleryThumbs.length; i += 1) {
        const tk = r2KeyFromPublicUrl(galleryThumbs[i], code, "thumbs", expectedFolder);
        const dk = r2KeyFromPublicUrl(galleryImages[i], code, "display", expectedFolder);
        if (!tk || !dk || tk.slot !== dk.slot || seenSlots.has(tk.slot)) {
          return json({ error: `Invalid or duplicate R2 image URL/slot at index ${i + 1}` }, 400);
        }
        seenSlots.add(tk.slot);
        thumbKeys.push(tk.key);
        displayKeys.push(dk.key);
      }

      // Enforce R2 readiness gate via 1 R2.list() call (AUD-17 / AUD-35: replaces up to 18 head() calls
      // and simultaneously identifies orphan objects in the same product prefix for post-commit cleanup).
      const expectedPrefix = `products/${expectedFolder}/${code}/`;
      const listedR2 = await env.PRODUCT_IMAGES.list({ prefix: expectedPrefix, limit: 100 });
      const existingR2Keys = new Set((listedR2.objects || []).map((o) => o.key));
      const requiredKeys = new Set([...thumbKeys, ...displayKeys]);
      let missingKey: string | null = null;
      for (const reqKey of requiredKeys) {
        if (!existingR2Keys.has(reqKey)) {
          // Double-check via single head() in case a mock R2.list() returned partial/empty results
          const obj = await env.PRODUCT_IMAGES.head(reqKey);
          if (!obj) {
            missingKey = reqKey;
            break;
          }
          existingR2Keys.add(reqKey);
        }
      }
      if (missingKey) {
        return json({ error: `图片尚未全部就绪，缺少 R2 对象：${missingKey}` }, 422);
      }
      const orphanKeysInCurrentFolder = [...existingR2Keys].filter((k) => !requiredKeys.has(k));

      // Check source_fingerprint uniqueness against any OTHER product_code.
      if (sourceFingerprint) {
        const fpOwner = await env.DB
          .prepare("SELECT product_code FROM products WHERE source_fingerprint = ? AND product_code <> ? LIMIT 1")
          .bind(sourceFingerprint, code)
          .first<{ product_code: string }>();
        if (fpOwner) {
          return json({ error: `Duplicate source_fingerprint already owned by ${fpOwner.product_code}` }, 409);
        }
      }

      // Check slug uniqueness against any OTHER product_code.
      const slugOwner = await env.DB
        .prepare("SELECT product_code FROM products WHERE slug = ? AND product_code <> ? LIMIT 1")
        .bind(slug, code)
        .first<{ product_code: string }>();
      if (slugOwner) {
        return json({ error: `Slug conflict with ${slugOwner.product_code}` }, 409);
      }

      // Read prior row (1 PK lookup) for cross-isolate cache eviction and old-folder R2 cleanup.
      const previousRow = await env.DB
        .prepare("SELECT slug, status, is_active, taxonomy_l1_id, taxonomy_l2_id, taxonomy_l3_id, brand FROM products WHERE product_code = ? LIMIT 1")
        .bind(code)
        .first<StatsProductTuple & { slug?: string | null }>();

      const nowIso = new Date().toISOString();

      const upsertProduct = env.DB
        .prepare(
          `INSERT INTO products (
            product_code, slug, title, description,
            category, subcategory, taxonomy_id, taxonomy_l1_id, taxonomy_l2_id, taxonomy_l3_id,
            brand, model, gender, color,
            main_thumbnail_url, main_image_url, gallery_thumbnail_urls, gallery_image_urls,
            source_album_url, source_fingerprint, import_batch_id,
            imported_at, created_at, status, is_active
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(product_code) DO UPDATE SET
            slug = excluded.slug,
            title = excluded.title,
            description = excluded.description,
            category = excluded.category,
            subcategory = excluded.subcategory,
            taxonomy_id = excluded.taxonomy_id,
            taxonomy_l1_id = excluded.taxonomy_l1_id,
            taxonomy_l2_id = excluded.taxonomy_l2_id,
            taxonomy_l3_id = excluded.taxonomy_l3_id,
            brand = excluded.brand,
            main_thumbnail_url = excluded.main_thumbnail_url,
            main_image_url = excluded.main_image_url,
            gallery_thumbnail_urls = excluded.gallery_thumbnail_urls,
            gallery_image_urls = excluded.gallery_image_urls,
            source_album_url = excluded.source_album_url,
            source_fingerprint = excluded.source_fingerprint,
            import_batch_id = excluded.import_batch_id,
            imported_at = COALESCE(NULLIF(products.imported_at, ''), excluded.imported_at),
            status = excluded.status,
            is_active = excluded.is_active`,
        )
        .bind(
          code,
          slug,
          title,
          description,
          l1Cfg.legacyCategory,
          leaf.name,
          leaf.id,
          leaf.l1Id,
          leaf.l2Id,
          leaf.l3Id || null,
          brand,
          null,
          null,
          null,
          galleryThumbs[0],
          galleryImages[0],
          JSON.stringify(galleryThumbs),
          JSON.stringify(galleryImages),
          sourceAlbumUrl || null,
          sourceFingerprint || null,
          importBatchId,
          nowIso,
          nowIso,
          requestedStatus,
          requestedActive,
        );

      const upsertSeo = env.DB
        .prepare(
          `INSERT INTO product_seo_content (
            product_code, original_title, original_description,
            display_title, short_subtitle, product_overview,
            material_details_json, size_note, care_note, order_information,
            how_to_ask, service_note, seo_title, seo_description, image_alt,
            content_status, model_provider, model_name, content_version,
            warnings_json, created_at, updated_at
          ) VALUES (?, ?, ?, ?, '', ?, '[]', '', '', '[]', '', '', ?, ?, ?, ?, 'collector', 'deepseek-flash', 'collector-v1.1', '[]', ?, ?)
          ON CONFLICT(product_code) DO UPDATE SET
            display_title = excluded.display_title,
            product_overview = excluded.product_overview,
            seo_title = excluded.seo_title,
            seo_description = excluded.seo_description,
            image_alt = excluded.image_alt,
            content_status = excluded.content_status,
            content_version = excluded.content_version,
            updated_at = excluded.updated_at`,
        )
        .bind(
          code,
          title,
          description,
          displayTitle,
          productOverview,
          seoTitle,
          seoDescription,
          imageAlt,
          requestedStatus === "published" ? "approved" : "draft",
          nowIso,
          nowIso,
        );

      if (env.DB.batch) {
        await env.DB.batch([upsertProduct, upsertSeo]);
      } else {
        await upsertProduct.run?.();
        await upsertSeo.run?.();
      }

      // AUD-17: Post-commit async cleanup of removed slot images & stale L1 folder objects (never touches live requiredKeys).
      const prevFolder = previousRow?.taxonomy_l1_id ? L1_PUBLISH_CONFIG[previousRow.taxonomy_l1_id]?.folder : null;
      if (orphanKeysInCurrentFolder.length > 0 || (prevFolder && prevFolder !== expectedFolder && !isTestCode)) {
        ctx.waitUntil((async () => {
          try {
            const toDelete = [...orphanKeysInCurrentFolder];
            if (prevFolder && prevFolder !== expectedFolder && !isTestCode) {
              const oldListed = await env.PRODUCT_IMAGES!.list({ prefix: `products/${prevFolder}/${code}/`, limit: 100 });
              for (const o of oldListed.objects || []) {
                if (!requiredKeys.has(o.key)) toDelete.push(o.key);
              }
            }
            if (toDelete.length > 0) await env.PRODUCT_IMAGES!.delete(toDelete);
          } catch (cleanupErr) {
            console.error(`[linmuse-worker] orphan R2 cleanup failed for ${code}:`, cleanupErr);
          }
        })());
      }

      // Always immediately evict the modified product's own cache keys (old & new slug)
      // so unpublished/drafted items can NEVER be served from stale cache.
      evictProductCache(ctx, url.origin, { slug, product_code: code });
      if (previousRow?.slug && previousRow.slug !== slug) {
        evictProductCache(ctx, url.origin, { slug: previousRow.slug });
      }

      const wasPublic = Boolean(previousRow && previousRow.status === "published" && Number(previousRow.is_active) === 1);
      const isNowPublic = requestedStatus === "published" && requestedActive === 1;
      const deferCacheRefresh = body.deferCacheRefresh === true;

      // AUD-14: If an existing public product was edited or unpublished, bump `product_evict_epoch`
      // so ALL Worker isolates drop stale `/product` and `/related` entries within 60s.
      // Brand-new product inserts (`!wasPublic`) do NOT bump `product_evict_epoch`.
      let productEpoch: string | null = null;
      if (wasPublic) {
        productEpoch = await bumpProductEvictEpoch(ctx, env, url.origin, { slug, product_code: code });
      }

      // AUD-13: Authoritative stats rebuild (eliminates cross-isolate RMW count drift).
      // Single non-deferred publishes rebuild immediately; batch publishes rebuild ONCE in POST /internal/v1/cache/refresh.
      let cacheEpoch: string | null = null;
      if (wasPublic || isNowPublic) {
        if (!deferCacheRefresh) {
          cacheEpoch = await bumpCacheEpoch(ctx, env, url.origin, { slug, product_code: code }, { rebuildStats: true });
        } else {
          cacheEpoch = await getCacheVersion(env);
        }
      }

      const saved = await readInternalProduct(env, code);
      return json({ ok: true, product: saved, cacheEpoch, productEpoch, cacheRefreshDeferred: deferCacheRefresh });
    }

    return json({ error: "Method not allowed" }, 405);
  }

  return json({ error: "Not found" }, 404);
}

const catalogApiWorker = {
  async fetch(request: Request, env: Env, ctx: ExecutionCtx): Promise<Response> {
    const url = new URL(request.url);
    const pathname = url.pathname.replace(/\/+$/, "") || "/";
    if (request.method === "OPTIONS") return json({ ok: true });
    if (pathname === "/health" && (request.method === "GET" || request.method === "HEAD")) {
      return json({ ok: true });
    }
    if (pathname.startsWith("/internal/v1/")) {
      try {
        return await handleInternalPublish(request, env, ctx, url, pathname);
      } catch (error) {
        return json({ error: error instanceof Error ? error.message : "Internal publish error" }, 500);
      }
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
      // AUD-14: Product detail & related use `product_evict_epoch` (read alongside `cache_epoch` in 1 query/60s).
      // Brand-new product inserts do NOT bump `product_evict_epoch`, while edits/unpublishes propagate across all isolates!
      const { catalogEpoch: cacheVersion, productEpoch } = await refreshEpochs(env);

      if (pathname === "/related") {
        const code = clean(url.searchParams.get("code"), 160).toUpperCase();
        if (!code) return json({ products: [] });
        return await serveCached(ctx, {
          endpoint: "related",
          key: normalizedCacheKey(request, "related", productEpoch),
          okCacheControl: CACHE_RELATED,
          produce: () => relatedProducts(env, code),
        });
      }

      if (pathname.startsWith("/product/")) {
        const id = pathname.slice("/product/".length);
        let decodedRaw: string;
        try {
          decodedRaw = decodeURIComponent(id);
        } catch {
          return json({ error: "Invalid product identifier encoding" }, 400);
        }
        const decoded = clean(decodedRaw, 160);
        if (!decoded) return json({ error: "Missing product id" }, 400);
        return await serveCached(ctx, {
          endpoint: "product",
          key: normalizedCacheKey(request, "product", productEpoch, `/product/${encodeURIComponent(decoded)}`),
          okCacheControl: CACHE_PRODUCT,
          notFoundCacheControl: CACHE_PRODUCT_404,
          produce: () => getProduct(env, id),
        });
      }

      if (pathname === "/selection-products") {
        const raw = url.searchParams.getAll("code");
        const codes = [...new Set(raw)];
        if (!codes.length || raw.length > PRODUCT_LOOKUP_LIMIT || codes.some(code => !PRODUCT_CODE.test(code))) {
          return json({ error: "Invalid product references." }, 400);
        }
        if (isD1CircuitOpen()) return serviceUnavailableResponse("selection-products");
        return json({ products: await selectionProducts(env.DB, codes) });
      }

      if (pathname === "/catalog") {
        const page = positiveInt(url.searchParams.get("page"), 1, 100000);
        const pageSize = positiveInt(url.searchParams.get("pageSize"), 24, 50);
        return await serveCached(ctx, {
          endpoint: "catalog",
          key: normalizedCacheKey(request, "catalog", cacheVersion),
          okCacheControl: CACHE_CATALOG,
          extraHeaders: { "x-linmuse-page": String(page), "x-linmuse-limit": String(pageSize) },
          produce: () => listProducts(ctx, env, url, cacheVersion),
        });
      }

      if (pathname === "/latest") {
        const page = positiveInt(url.searchParams.get("page"), 1, 100000);
        const pageSize = positiveInt(url.searchParams.get("pageSize"), 24, 200);
        return await serveCached(ctx, {
          endpoint: "latest",
          key: normalizedCacheKey(request, "latest", cacheVersion),
          okCacheControl: CACHE_LATEST,
          extraHeaders: { "x-linmuse-page": String(page), "x-linmuse-limit": String(pageSize) },
          produce: () => listProducts(ctx, env, url, cacheVersion, { latest: true }),
        });
      }

      if (pathname === "/filters") {
        return await serveCached(ctx, {
          endpoint: "filters",
          key: normalizedCacheKey(request, "filters", cacheVersion),
          okCacheControl: CACHE_FILTERS,
          produce: () => filters(env, url, cacheVersion),
        });
      }

      if (pathname === "/sitemap-products") {
        return await serveCached(ctx, {
          endpoint: "sitemap-products",
          key: normalizedCacheKey(request, "sitemap-products", cacheVersion),
          okCacheControl: CACHE_SITEMAP_PRODUCTS,
          produce: () => sitemapProducts(env, url, cacheVersion),
        });
      }

      return json({ error: "Not found" }, 404);
    } catch (error) {
      if (error instanceof BadRequestError) {
        return json({ error: error.message }, error.status);
      }
      if (isD1OutageError(error)) {
        tripD1Circuit();
        return serviceUnavailableResponse(pathname);
      }
      console.error(`[linmuse-worker] unhandled error on ${pathname}:`, error);
      return json({ error: "Internal server error" }, 500);
    }
  },
  async scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionCtx): Promise<void> {
    ctx.waitUntil(
      Promise.allSettled([
        cleanupExpiredSelections(env),
        // AUD-13: Hourly stats snapshot self-heal if catalog_stats_cache.epoch ever diverged from cache_epoch.
        (async () => {
          const epochRow = await env.DB
            .prepare("SELECT value FROM catalog_meta WHERE key = 'cache_epoch' LIMIT 1")
            .first<{ value?: string }>();
          const statRow = await env.DB
            .prepare("SELECT epoch FROM catalog_stats_cache WHERE stat_key = 'global_snapshot' LIMIT 1")
            .first<{ epoch?: string }>();
          const targetEpoch = clean(epochRow?.value || "", 64) || `${CACHE_SCHEMA_VERSION}-0`;
          if (!statRow?.epoch || statRow.epoch !== targetEpoch) {
            await rebuildGlobalStatsSnapshot(env, targetEpoch);
          }
        })(),
      ]),
    );
  },
};

export default catalogApiWorker;
