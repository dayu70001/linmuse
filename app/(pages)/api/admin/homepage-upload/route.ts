// Image upload to R2 site/home/* — after upload, updates homepage-settings.json.
// Auth: ADMIN_TOKEN only. No Supabase.

import { NextResponse } from "next/server";
import { detectRasterImageType, verifyAdminRequest } from "@/lib/adminAuth";
import {
  ALLOWED_R2_KEYS,
  R2_KEY_TO_SETTINGS_KEY,
  SETTINGS_R2_KEY,
} from "@/lib/homepageSettings";
import { getR2Json, uploadJsonToR2, uploadToR2 } from "@/lib/r2Upload";

const ALLOWED_RASTER_MIMES = new Set(["image/webp", "image/jpeg", "image/png"]);
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

export async function POST(req: Request) {
  const auth = verifyAdminRequest(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status, headers: { "Cache-Control": "no-store" } });
  }

  let formData: FormData;
  try { formData = await req.formData(); }
  catch { return NextResponse.json({ error: "Invalid multipart form" }, { status: 400 }); }

  const r2Key      = (formData.get("r2key") as string | null)?.trim() ?? "";
  const file       = formData.get("file") as File | null;

  const isFeedbackGalleryKey = /^site\/shipping-proof\/feedback-gallery\/[a-zA-Z0-9._-]+\.(webp|jpg|jpeg|png)$/i.test(r2Key);
  if (!r2Key)                                         return NextResponse.json({ error: "Missing r2key" },              { status: 400 });
  if (!ALLOWED_R2_KEYS.has(r2Key) && !isFeedbackGalleryKey) return NextResponse.json({ error: `r2key not allowed: ${r2Key}` },{ status: 400 });
  if (!file || file.size === 0)    return NextResponse.json({ error: "Missing or empty file" },      { status: 400 });
  if (file.size > MAX_UPLOAD_BYTES) return NextResponse.json({ error: "File too large (max 5 MB)" }, { status: 400 });

  const declaredMime = (file.type || "").split(";")[0].trim().toLowerCase();
  if (declaredMime && !ALLOWED_RASTER_MIMES.has(declaredMime)) {
    return NextResponse.json({ error: "Only WebP, JPEG, and PNG raster images are allowed (SVG forbidden)" }, { status: 400 });
  }

  let arrayBuffer: ArrayBuffer;
  try { arrayBuffer = await file.arrayBuffer(); }
  catch { return NextResponse.json({ error: "Failed to read file data" }, { status: 400 }); }

  if (arrayBuffer.byteLength === 0 || arrayBuffer.byteLength > MAX_UPLOAD_BYTES) {
    return NextResponse.json({ error: "File size out of allowed bounds" }, { status: 400 });
  }

  const detected = detectRasterImageType(new Uint8Array(arrayBuffer));
  if (!detected) {
    return NextResponse.json({ error: "Unsupported or invalid image binary signature (expected WebP, JPEG, or PNG)" }, { status: 400 });
  }

  // ── 1. Upload image using verified binary MIME type (never trust client file.type) ──
  let imageUrl: string;
  try {
    imageUrl = await uploadToR2(r2Key, arrayBuffer, detected.mime);
  } catch (err) {
    return NextResponse.json({ error: `Image upload failed: ${String(err)}` }, { status: 502 });
  }

  // Cache-bust: append ?v=<timestamp> so the CDN treats every re-upload as a new URL.
  // The R2 object key itself is unchanged (overwrites in place); only the URL stored
  // in the settings JSON gains a fresh query string each upload. Applies uniformly to
  // all 9 shipping-proof slots and every site/home/* image — no render-side change.
  const versionedUrl = `${imageUrl}?v=${Date.now()}`;

  // ── 2. Update settings JSON in R2 ────────────────────────────────────────
  const settingsKey = R2_KEY_TO_SETTINGS_KEY.get(r2Key);
  let settingsError: string | null = null;

  if (settingsKey) {
    try {
      // getR2Json reads directly from R2 — no CDN cache
      const existing = (await getR2Json<Record<string, string>>(SETTINGS_R2_KEY)) ?? {};
      await uploadJsonToR2(SETTINGS_R2_KEY, { ...existing, [settingsKey]: versionedUrl });
    } catch (err) {
      // Settings update failed — report it but don't fail the whole response
      settingsError = String(err);
    }
  }

  return NextResponse.json({
    ok: true,
    url: versionedUrl,
    r2Key,
    settingsKey: settingsKey ?? null,
    settingsUpdated: settingsKey ? settingsError === null : null,
    settingsError,
  });
}
