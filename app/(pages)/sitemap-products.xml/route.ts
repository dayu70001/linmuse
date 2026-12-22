const SITE_URL = "https://linmuse.com";
const DEFAULT_API_BASE = "https://linmuse-catalog-api-staging.linmusedkbrand2026.workers.dev";
const PRODUCT_SITEMAP_PAGE_SIZE = 1000;
const SITEMAP_FETCH_TIMEOUT_MS = 8000;
// Sitemaps barely change; cache valid 200 responses at the Vercel edge (6h) so repeated
// Googlebot crawls don't re-run this route. Error responses (404/502) MUST use no-store (AUD-15).
const CACHE_CONTROL = "public, max-age=21600, s-maxage=21600, stale-while-revalidate=43200";
const SITEMAP_REVALIDATE_SECONDS = 21600;

type SitemapProduct = {
  slug?: string | null;
  product_code?: string | null;
  category?: string | null;
  last_modified?: string | null;
};

type SitemapProductsResponse = {
  products?: SitemapProduct[];
  page?: number;
  pageSize?: number;
  count?: number;
  hasMore?: boolean;
};

function productApiBase() {
  return (
    process.env.PRODUCT_API_BASE ||
    process.env.NEXT_PUBLIC_PRODUCT_API_BASE ||
    DEFAULT_API_BASE
  ).replace(/\/+$/, "");
}

function xmlEscape(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function xmlResponse(body: string, status = 200, cacheControl = CACHE_CONTROL) {
  return new Response(body, {
    status,
    headers: {
      "content-type": "application/xml; charset=utf-8",
      "cache-control": cacheControl,
    },
  });
}

function errorResponse(status = 502, message = "Product sitemap is temporarily unavailable.") {
  return xmlResponse(
    `<?xml version="1.0" encoding="UTF-8"?>\n<error>${xmlEscape(message)}</error>\n`,
    status,
    "no-store",
  );
}

function validLastmod(value: string | null | undefined) {
  if (!value) return "";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "";
  return parsed.toISOString().slice(0, 10);
}

function positivePage(value: string | null) {
  const parsed = Number(value || "");
  if (!Number.isFinite(parsed) || parsed < 1) return 1;
  return Math.floor(parsed);
}

type SitemapMetaResponse = {
  total?: number;
  pageSize?: number;
  totalPages?: number;
};

async function fetchProductSitemapPageCount(): Promise<number> {
  const serviceToken = process.env.PRODUCT_API_TOKEN?.trim();
  if (!serviceToken) {
    throw new Error("Missing required server environment variable: PRODUCT_API_TOKEN");
  }
  const url = `${productApiBase()}/sitemap-products?meta=1&pageSize=${PRODUCT_SITEMAP_PAGE_SIZE}`;
  const response = await fetch(url, {
    headers: {
      accept: "application/json",
      "x-linmuse-service-token": serviceToken,
    },
    next: { revalidate: SITEMAP_REVALIDATE_SECONDS },
    signal: AbortSignal.timeout(SITEMAP_FETCH_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`Product sitemap meta failed (HTTP ${response.status})`);
  }
  const data = (await response.json()) as SitemapMetaResponse;
  const pages = Number(data.totalPages || 0);
  if (Number.isFinite(pages) && pages >= 1) return Math.min(Math.floor(pages), 500);
  throw new Error("Invalid sitemap totalPages");
}

async function fetchProductSitemapPage(page: number) {
  const serviceToken = process.env.PRODUCT_API_TOKEN?.trim();
  if (!serviceToken) {
    throw new Error("Missing required server environment variable: PRODUCT_API_TOKEN");
  }
  const url = `${productApiBase()}/sitemap-products?page=${page}&pageSize=${PRODUCT_SITEMAP_PAGE_SIZE}`;
  const response = await fetch(url, {
    headers: {
      accept: "application/json",
      "x-linmuse-service-token": serviceToken,
    },
    next: { revalidate: SITEMAP_REVALIDATE_SECONDS },
    signal: AbortSignal.timeout(SITEMAP_FETCH_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`Product sitemap source failed (HTTP ${response.status})`);
  return response.json() as Promise<SitemapProductsResponse>;
}

function sitemapIndexXml(pages: number[]) {
  const entries = pages
    .map((page) => {
      const loc = `${SITE_URL}/sitemap-products.xml?page=${page}`;
      return `  <sitemap>\n    <loc>${xmlEscape(loc)}</loc>\n  </sitemap>`;
    })
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries}\n</sitemapindex>\n`;
}

function productUrlsetXml(products: SitemapProduct[]) {
  const seen = new Set<string>();
  const entries = products
    .flatMap((product) => {
      const slug = String(product.slug || product.product_code || "").trim();
      if (!slug || seen.has(slug)) return [];
      seen.add(slug);

      const loc = `${SITE_URL}/catalog/${encodeURIComponent(slug)}`;
      const lastmod = validLastmod(product.last_modified);
      const lastmodXml = lastmod ? `\n    <lastmod>${xmlEscape(lastmod)}</lastmod>` : "";
      return [`  <url>\n    <loc>${xmlEscape(loc)}</loc>${lastmodXml}\n  </url>`];
    })
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries}\n</urlset>\n`;
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const pageParam = url.searchParams.get("page");

  try {
    if (!pageParam) {
      const pageCount = await fetchProductSitemapPageCount();
      const pages = Array.from(
        { length: pageCount },
        (_, index) => index + 1,
      );
      return xmlResponse(sitemapIndexXml(pages));
    }

    const page = positivePage(pageParam);
    const data = await fetchProductSitemapPage(page);
    const items = data.products || [];
    if (page > 1 && items.length === 0) {
      return errorResponse(404, "Sitemap page not found.");
    }
    return xmlResponse(productUrlsetXml(items));
  } catch {
    return errorResponse();
  }
}
