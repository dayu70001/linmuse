import { SELECTION_TOKEN } from "@/lib/selectionContract";
import { readSelectionRequest } from "@/lib/selectionPolicy.mjs";
import { selectionFetch } from "@/lib/selectionServer";

const headers = { "Cache-Control": "no-store" };

function trustedClientIp(request: Request, isLocalLoopback: boolean): string {
  // Prefer platform-set edge headers that cannot be spoofed by end clients.
  const cfIp = request.headers.get("cf-connecting-ip")?.trim();
  if (cfIp) return cfIp.slice(0, 64);
  const vercelForwarded = request.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim();
  if (vercelForwarded) return vercelForwarded.slice(0, 64);
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp.slice(0, 64);
  if (isLocalLoopback) return "127.0.0.1";
  return "";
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
    const clientIp = trustedClientIp(request, isLocalLoopback);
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
