import { PRODUCT_CODE, PRODUCT_LOOKUP_LIMIT } from "@/lib/selectionContract";
import { getSelectionProducts } from "@/lib/selectionServer";

const RATE_WINDOW_MS = 60_000;
const RATE_MAX_PER_IP = 60;
const RATE_MAX_BUCKETS = 2_000;
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

function getClientIp(request: Request): string {
  const cf = request.headers.get("cf-connecting-ip")?.trim();
  if (cf) return cf.slice(0, 64);
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp.slice(0, 64);
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return (forwarded || "unknown").slice(0, 64);
}

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const bucket = rateBuckets.get(ip);
  if (!bucket || bucket.resetAt <= now) {
    if (rateBuckets.size >= RATE_MAX_BUCKETS) {
      for (const [k, v] of rateBuckets) {
        if (v.resetAt <= now || rateBuckets.size >= RATE_MAX_BUCKETS) rateBuckets.delete(k);
        if (rateBuckets.size < RATE_MAX_BUCKETS) break;
      }
    }
    rateBuckets.set(ip, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return false;
  }
  bucket.count += 1;
  return bucket.count > RATE_MAX_PER_IP;
}

function isCrossSiteFetch(request: Request): boolean {
  const fetchSite = (request.headers.get("sec-fetch-site") || "").trim().toLowerCase();
  if (fetchSite && fetchSite !== "same-origin" && fetchSite !== "same-site" && fetchSite !== "none") {
    return true;
  }
  return false;
}

export async function GET(request: Request) {
  const headers = { "Cache-Control": "no-store" };
  if (isCrossSiteFetch(request)) {
    return Response.json({ error: "Cross-site requests are not allowed." }, { status: 403, headers });
  }
  if (isRateLimited(getClientIp(request))) {
    return Response.json(
      { error: "Too many selection requests. Please wait a moment and try again." },
      { status: 429, headers: { ...headers, "Retry-After": "60" } },
    );
  }
  const raw = new URL(request.url).searchParams.getAll("code");
  const codes = [...new Set(raw)];
  if (!codes.length || raw.length > PRODUCT_LOOKUP_LIMIT || codes.some((code) => !PRODUCT_CODE.test(code))) {
    return Response.json({ error: "Invalid product references." }, { status: 400, headers });
  }
  try {
    return Response.json({ products: await getSelectionProducts(codes) }, { headers });
  } catch {
    return Response.json({ error: "Could not load selected products." }, { status: 502, headers });
  }
}
