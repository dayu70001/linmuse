import { SELECTION_TOKEN } from "@/lib/selectionContract";
import { readSelectionRequest } from "@/lib/selectionPolicy.mjs";
import { selectionFetch } from "@/lib/selectionServer";

const headers = { "Cache-Control": "no-store" };

// Official Cloudflare edge IP ranges (https://www.cloudflare.com/ips-v4 and ips-v6).
// Used to verify that x-vercel-forwarded-for (Vercel's non-spoofable TCP peer IP)
// genuinely originated from Cloudflare before trusting cf-connecting-ip.
const CF_IPV4_CIDRS: Array<[number, number]> = [
  [0xadf53000, 20], // 173.245.48.0/20
  [0x6715f400, 22], // 103.21.244.0/22
  [0x6716c800, 22], // 103.22.200.0/22
  [0x671f0400, 22], // 103.31.4.0/22
  [0x8d654000, 18], // 141.101.64.0/18
  [0x6ca2c000, 18], // 108.162.192.0/18
  [0xbe5df000, 20], // 190.93.240.0/20
  [0xbc726000, 20], // 188.114.96.0/20
  [0xc5eaf000, 22], // 197.234.240.0/22
  [0xc6298000, 17], // 198.41.128.0/17
  [0xa29e0000, 15], // 162.158.0.0/15
  [0x68100000, 13], // 104.16.0.0/13
  [0x68180000, 14], // 104.24.0.0/14
  [0xac400000, 13], // 172.64.0.0/13
  [0x83004800, 22], // 131.0.72.0/22
];

const CF_IPV6_PREFIXES = [
  "2400:cb00:",
  "2606:4700:",
  "2803:f800:",
  "2405:b500:",
  "2405:8100:",
  "2a06:98c0:",
  "2a06:98c1:",
  "2a06:98c2:",
  "2a06:98c3:",
  "2a06:98c4:",
  "2a06:98c5:",
  "2a06:98c6:",
  "2a06:98c7:",
  "2c0f:f248:",
];

function parseIpv4(ip: string): number | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const n = Number(part);
    if (n < 0 || n > 255) return null;
    value = ((value << 8) | n) >>> 0;
  }
  return value;
}

function isCloudflareEdgeIp(rawIp: string): boolean {
  const ip = rawIp.trim().toLowerCase().replace(/^::ffff:/, "");
  const ipv4 = parseIpv4(ip);
  if (ipv4 !== null) {
    return CF_IPV4_CIDRS.some(([network, bits]) => {
      const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
      return ((ipv4 & mask) >>> 0) === ((network & mask) >>> 0);
    });
  }
  return CF_IPV6_PREFIXES.some(prefix => ip.startsWith(prefix));
}

function trustedClientIp(request: Request, host: string | null, isLocalLoopback: boolean): string {
  const normalizedHost = (host || "").toLowerCase().split(":")[0];
  const isCloudflareProxiedHost = normalizedHost === "linmuse.com" || normalizedHost === "www.linmuse.com";
  const vercelPeerIp = request.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() || "";
  // Trust CF-Connecting-IP only when Vercel's non-spoofable TCP peer IP is a verified Cloudflare edge IP
  // and the request targets linmuse.com with a Cloudflare cf-ray header.
  if (isCloudflareProxiedHost && request.headers.get("cf-ray") && vercelPeerIp && isCloudflareEdgeIp(vercelPeerIp)) {
    const cfIp = request.headers.get("cf-connecting-ip")?.trim();
    if (cfIp) return cfIp.slice(0, 64);
  }
  // On direct Vercel hosts (*.vercel.app) or if Cloudflare was bypassed, fall back to Vercel's non-spoofable peer IP.
  if (vercelPeerIp) return vercelPeerIp.slice(0, 64);
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp.slice(0, 64);
  if (isLocalLoopback) return "127.0.0.1";
  return "unknown-client";
}

export async function POST(request: Request) {
  const requestUrl = new URL(request.url);
  const host = request.headers.get("host");
  const isLocalLoopback = host === `127.0.0.1:${requestUrl.port}`;
  const origin = isLocalLoopback ? `${requestUrl.protocol}//${host}` : requestUrl.origin;
  if (request.headers.get("sec-fetch-site") === "cross-site" || (request.headers.has("origin") && request.headers.get("origin") !== origin)) {
    return Response.json({ error: "Send the request from the LINMUSE website." }, { status: 403, headers });
  }
  const body = await readSelectionRequest(request);
  if (body.status !== 200) return Response.json({ error: body.status === 413 ? "The selection request is too large." : "Send a valid JSON selection." }, { status: body.status, headers });
  try {
    const clientIp = trustedClientIp(request, host, isLocalLoopback);
    const forwardHeaders: Record<string, string> = { "Content-Type": "application/json" };
    if (clientIp) forwardHeaders["x-linmuse-client-ip"] = clientIp;

    const response = await selectionFetch("/selections", {
      method: "POST",
      headers: forwardHeaders,
      body: JSON.stringify(body.value),
    });
    const result = await response.json();
    if (!response.ok) {
      const retry = response.headers.get("retry-after");
      return Response.json({ error: result.error || "Could not share your selection." }, {
        status: response.status, headers: retry ? { ...headers, "Retry-After": retry } : headers,
      });
    }
    if (typeof result.token !== "string" || !SELECTION_TOKEN.test(result.token)) throw new Error();
    return Response.json(
      {
        url: `${origin}/selection/s/${result.token}`,
        ...(typeof result.expiresAt === "number" ? { expiresAt: result.expiresAt } : {}),
      },
      { status: 201, headers },
    );
  } catch {
    return Response.json({ error: "Could not share your selection. Please try again." }, { status: 502, headers });
  }
}
