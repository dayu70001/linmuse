import { NextResponse } from "next/server";
import { extractTrustedClientIp } from "@/lib/adminAuth";
import {
  getInFlightTracking,
  getTrackingCache,
  setInFlightTracking,
  setTrackingCache,
} from "@/lib/tracking/cache";
import { normalizeTrackingNumber, normalizeTrackingResultToEnglish } from "@/lib/tracking/formatTracking";
import { query17track } from "@/lib/tracking/query17track";
import { queryHualei } from "@/lib/tracking/queryHualei";
import { queryZxd } from "@/lib/tracking/queryZxd";
import type { TrackingFailure, TrackingResult } from "@/lib/tracking/types";

export const dynamic = "force-dynamic";

const MAX_REQUEST_BYTES = 4096;
const VALID_TRACKING_RE = /^[A-Z0-9-]{6,40}$/;

// Bounded per-IP and global sliding-window rate limits (AUD-03):
// Public tracking remains login-free for customers while blocking automated quota drain & DoS.
const IP_MINUTE_MAX = 8;
const IP_HOUR_MAX = 40;
const GLOBAL_10M_MAX = 120;
const TRACK17_IP_MINUTE_MAX = 2;
const TRACK17_GLOBAL_HOUR_MAX = 20;
const MAX_TRACKED_CLIENTS = 2000;

const ipMinuteBuckets = new Map<string, number[]>();
const ipHourBuckets = new Map<string, number[]>();
const track17IpMinuteBuckets = new Map<string, number[]>();
let global10mStamps: number[] = [];
let track17GlobalHourStamps: number[] = [];

function pruneAndCount(stamps: number[], cutoff: number): number[] {
  let i = 0;
  while (i < stamps.length && stamps[i] <= cutoff) i += 1;
  return i > 0 ? stamps.slice(i) : stamps;
}

function consumeBucket(map: Map<string, number[]>, key: string, windowMs: number, max: number, now: number): boolean {
  const pruned = pruneAndCount(map.get(key) || [], now - windowMs);
  if (pruned.length >= max) {
    map.set(key, pruned);
    return false;
  }
  pruned.push(now);
  map.delete(key);
  map.set(key, pruned);
  while (map.size > MAX_TRACKED_CLIENTS) {
    const oldest = map.keys().next().value;
    if (oldest === undefined) break;
    map.delete(oldest);
  }
  return true;
}

function allowGeneralLookup(clientIp: string, now: number): boolean {
  global10mStamps = pruneAndCount(global10mStamps, now - 10 * 60 * 1000);
  if (global10mStamps.length >= GLOBAL_10M_MAX) return false;
  if (!consumeBucket(ipMinuteBuckets, clientIp, 60 * 1000, IP_MINUTE_MAX, now)) return false;
  if (!consumeBucket(ipHourBuckets, clientIp, 60 * 60 * 1000, IP_HOUR_MAX, now)) return false;
  global10mStamps.push(now);
  return true;
}

function allow17TrackLookup(clientIp: string, now: number): boolean {
  track17GlobalHourStamps = pruneAndCount(track17GlobalHourStamps, now - 60 * 60 * 1000);
  if (track17GlobalHourStamps.length >= TRACK17_GLOBAL_HOUR_MAX) return false;
  if (!consumeBucket(track17IpMinuteBuckets, clientIp, 60 * 1000, TRACK17_IP_MINUTE_MAX, now)) return false;
  track17GlobalHourStamps.push(now);
  return true;
}

async function readSmallJson(request: Request): Promise<{ ok: true; value: { tracking_number?: unknown } } | { ok: false; status: 400 | 413 }> {
  const len = Number(request.headers.get("content-length") || 0);
  if (Number.isFinite(len) && len > MAX_REQUEST_BYTES) return { ok: false, status: 413 };
  const text = await request.text().catch(() => "");
  if (Buffer.byteLength(text, "utf8") > MAX_REQUEST_BYTES) return { ok: false, status: 413 };
  try {
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return { ok: false, status: 400 };
    return { ok: true, value: parsed as { tracking_number?: unknown } };
  } catch {
    return { ok: false, status: 400 };
  }
}

function sanitizeClientResponse(payload: TrackingResult | TrackingFailure): TrackingResult | TrackingFailure {
  if (payload.found) return payload;
  // Never expose internal upstream error codes, API config hints, or IP whitelist messages publicly.
  return {
    tracking_number: payload.tracking_number,
    found: false,
    source: "tracking",
  };
}

export async function POST(request: Request) {
  const parsedBody = await readSmallJson(request);
  if (!parsedBody.ok) {
    return NextResponse.json(
      { error: parsedBody.status === 413 ? "payload_too_large" : "invalid_json" },
      { status: parsedBody.status, headers: { "Cache-Control": "no-store" } },
    );
  }

  const trackingNumber = normalizeTrackingNumber(String(parsedBody.value.tracking_number || ""));
  if (!VALID_TRACKING_RE.test(trackingNumber)) {
    return NextResponse.json(
      { error: "tracking_number_required" },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  // Return cached tracking result before consuming upstream rate budget.
  const cached = getTrackingCache(trackingNumber);
  if (cached) {
    return NextResponse.json(sanitizeClientResponse(normalizeTrackingResultToEnglish(cached)), {
      headers: { "Cache-Control": "no-store" },
    });
  }

  const now = Date.now();
  const clientIp = extractTrustedClientIp(request);
  if (!allowGeneralLookup(clientIp, now)) {
    return NextResponse.json(
      { error: "rate_limited" },
      { status: 429, headers: { "Cache-Control": "no-store", "Retry-After": "60" } },
    );
  }

  // Coalesce concurrent requests for the same tracking number (singleflight).
  const existingFlight = getInFlightTracking(trackingNumber);
  if (existingFlight) {
    const shared = await existingFlight;
    return NextResponse.json(sanitizeClientResponse(shared), {
      headers: { "Cache-Control": "no-store" },
    });
  }

  const lookupPromise = (async (): Promise<TrackingResult | TrackingFailure> => {
    const startedAt = Date.now();
    const TOTAL_BUDGET_MS = 16_000;

    const hualei = await queryHualei(trackingNumber);
    if (hualei.found) {
      const normalized = normalizeTrackingResultToEnglish(hualei);
      setTrackingCache(trackingNumber, normalized);
      return normalized;
    }

    if (Date.now() - startedAt < TOTAL_BUDGET_MS) {
      const zxd = await queryZxd(trackingNumber);
      if (zxd.found) {
        const normalized = normalizeTrackingResultToEnglish(zxd);
        setTrackingCache(trackingNumber, normalized);
        return normalized;
      }
    }

    if (Date.now() - startedAt < TOTAL_BUDGET_MS && allow17TrackLookup(clientIp, Date.now())) {
      const track17 = await query17track(trackingNumber);
      if (track17.found) {
        const normalized = normalizeTrackingResultToEnglish(track17);
        setTrackingCache(trackingNumber, normalized);
        return normalized;
      }
    }

    const failure: TrackingFailure = {
      tracking_number: trackingNumber,
      found: false,
      source: "tracking",
    };
    setTrackingCache(trackingNumber, failure);
    return failure;
  })();

  setInFlightTracking(trackingNumber, lookupPromise);
  const result = await lookupPromise;
  return NextResponse.json(sanitizeClientResponse(result), {
    headers: { "Cache-Control": "no-store" },
  });
}
