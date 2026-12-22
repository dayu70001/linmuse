import { createHash, timingSafeEqual } from "node:crypto";

const MAX_AUTH_FAILURES = 10;
const AUTH_WINDOW_MS = 15 * 60 * 1000;
const MAX_TRACKED_IPS = 1000;
const failedAttempts = new Map<string, { count: number; resetAt: number }>();

function sha256Buffer(value: string): Buffer {
  return createHash("sha256").update(value, "utf8").digest();
}

export function extractTrustedClientIp(req: Request): string {
  const cfIp = (req.headers.get("cf-connecting-ip") || "").trim();
  if (cfIp) return cfIp.slice(0, 64);
  const realIp = (req.headers.get("x-real-ip") || "").trim();
  if (realIp) return realIp.slice(0, 64);
  const forwarded = (req.headers.get("x-forwarded-for") || "").trim();
  if (forwarded) {
    const parts = forwarded.split(",").map((s) => s.trim()).filter(Boolean);
    if (parts.length > 0) return parts[0].slice(0, 64);
  }
  return "unknown";
}

function isRateLimited(ip: string, now: number): boolean {
  const entry = failedAttempts.get(ip);
  if (!entry) return false;
  if (entry.resetAt <= now) {
    failedAttempts.delete(ip);
    return false;
  }
  return entry.count >= MAX_AUTH_FAILURES;
}

function recordFailure(ip: string, now: number): void {
  const existing = failedAttempts.get(ip);
  if (!existing || existing.resetAt <= now) {
    failedAttempts.set(ip, { count: 1, resetAt: now + AUTH_WINDOW_MS });
  } else {
    existing.count += 1;
  }
  while (failedAttempts.size > MAX_TRACKED_IPS) {
    const oldest = failedAttempts.keys().next().value;
    if (oldest === undefined) break;
    failedAttempts.delete(oldest);
  }
}

export function verifyAdminRequest(req: Request): { ok: true } | { ok: false; status: 401 | 429; error: string } {
  const now = Date.now();
  const ip = extractTrustedClientIp(req);
  if (isRateLimited(ip, now)) {
    return { ok: false, status: 429, error: "Too many failed authentication attempts. Please retry later." };
  }

  const expected = (process.env.ADMIN_TOKEN || "").trim();
  if (expected.length < 16) {
    return { ok: false, status: 401, error: "Admin authentication is not configured." };
  }

  const rawAuth = req.headers.get("Authorization") || "";
  const match = /^Bearer\s+(.+)$/i.exec(rawAuth.trim());
  const provided = match ? match[1].trim() : "";
  if (!provided) {
    recordFailure(ip, now);
    return { ok: false, status: 401, error: "Unauthorized" };
  }

  const valid = timingSafeEqual(sha256Buffer(provided), sha256Buffer(expected));
  if (!valid) {
    recordFailure(ip, now);
    return { ok: false, status: 401, error: "Unauthorized" };
  }

  failedAttempts.delete(ip);
  return { ok: true };
}

export function isSafeHttpOrRelativeUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function detectRasterImageType(bytes: Uint8Array): { mime: "image/webp" | "image/jpeg" | "image/png"; ext: "webp" | "jpg" | "png" } | null {
  if (bytes.byteLength < 12) return null;
  // WebP: RIFF....WEBP
  if (
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  ) {
    return { mime: "image/webp", ext: "webp" };
  }
  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { mime: "image/jpeg", ext: "jpg" };
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
    bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a
  ) {
    return { mime: "image/png", ext: "png" };
  }
  return null;
}
