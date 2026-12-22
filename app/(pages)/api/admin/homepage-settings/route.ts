// GET  — reads settings directly from R2 (signed GET, bypasses CDN cache)
// POST — merges keys into settings JSON and writes back to R2
// Auth: ADMIN_TOKEN only. No Supabase.

import { NextResponse } from "next/server";
import { isSafeHttpOrRelativeUrl, verifyAdminRequest } from "@/lib/adminAuth";
import { HOME_ALLOWED_KEYS, SETTINGS_R2_KEY, settingsPublicUrl, type ShippingProofFeedbackItem } from "@/lib/homepageSettings";
import { getR2Json, uploadJsonToR2 } from "@/lib/r2Upload";

export async function GET(req: Request) {
  const auth = verifyAdminRequest(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status, headers: { "Cache-Control": "no-store" } });
  }

  // getR2Json does a SigV4-signed GET directly to the R2 bucket endpoint
  const settings = await getR2Json<Record<string, string>>(SETTINGS_R2_KEY);

  // Return empty object (not an error) if JSON doesn't exist yet
  return NextResponse.json({ settings: settings ?? {} }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: Request) {
  const auth = verifyAdminRequest(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status, headers: { "Cache-Control": "no-store" } });
  }

  let body: unknown;
  try { body = await req.json(); }
  catch { return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 }); }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "Body must be a JSON object" }, { status: 400 });
  }

  const input = body as Record<string, unknown>;
  const filtered: Record<string, string | ShippingProofFeedbackItem[]> = {};
  for (const [key, value] of Object.entries(input)) {
    if (!HOME_ALLOWED_KEYS.has(key)) continue;
    if (key === "shippingProofFeedbackGallery") {
      if (!Array.isArray(value)) continue;
      filtered[key] = value
        .map((item, index): ShippingProofFeedbackItem | null => {
          if (!item || typeof item !== "object") return null;
          const row = item as Record<string, unknown>;
          const url = typeof row.url === "string" ? row.url.trim() : "";
          if (!url || !isSafeHttpOrRelativeUrl(url)) return null;
          return {
            id: typeof row.id === "string" && row.id.trim() ? row.id.trim() : `feedback-${index + 1}`,
            url,
            r2Key: typeof row.r2Key === "string" ? row.r2Key.trim() : "",
            label: typeof row.label === "string" && row.label.trim() ? row.label.trim() : `Customer feedback ${index + 1}`,
            order: Number.isFinite(Number(row.order)) ? Number(row.order) : index + 1,
            visible: row.visible !== false,
          };
        })
        .filter((item): item is ShippingProofFeedbackItem => Boolean(item))
        .sort((a, b) => a.order - b.order);
      continue;
    }
    const strVal = String(value ?? "");
    if ((key.includes("link") || key.includes("url") || key.includes("img")) && !isSafeHttpOrRelativeUrl(strVal)) {
      return NextResponse.json({ error: `Invalid URL protocol for key: ${key}` }, { status: 400 });
    }
    filtered[key] = strVal;
  }

  if (Object.keys(filtered).length === 0) {
    return NextResponse.json({ error: "No valid homepage keys in body" }, { status: 400 });
  }

  // Read existing (direct from R2, not CDN)
  const existing = (await getR2Json<Record<string, unknown>>(SETTINGS_R2_KEY)) ?? {};
  const merged   = { ...existing, ...filtered };

  try {
    await uploadJsonToR2(SETTINGS_R2_KEY, merged);
  } catch (err) {
    return NextResponse.json({ error: `R2 write failed: ${String(err)}` }, { status: 502 });
  }

  return NextResponse.json({
    ok: true,
    saved: Object.keys(filtered).length,
    publicUrl: settingsPublicUrl(),
  });
}
