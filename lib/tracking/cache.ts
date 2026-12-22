import type { TrackingFailure, TrackingResult } from "@/lib/tracking/types";

type CacheValue = {
  expiresAt: number;
  value: TrackingResult | TrackingFailure;
};

const MAX_CACHE_ENTRIES = 500;
const cache = new Map<string, CacheValue>();
const inFlight = new Map<string, Promise<TrackingResult | TrackingFailure>>();

function positiveTtlMs() {
  return Math.max(60, Math.min(86400, Number(process.env.TRACKING_CACHE_TTL_SECONDS || 1800) || 1800)) * 1000;
}

function negativeTtlMs() {
  return Math.max(30, Math.min(3600, Number(process.env.TRACKING_NEGATIVE_CACHE_TTL_SECONDS || 300) || 300)) * 1000;
}

export function getTrackingCache(key: string) {
  const cached = cache.get(key);
  if (!cached) return null;

  if (cached.expiresAt <= Date.now()) {
    cache.delete(key);
    return null;
  }

  // Refresh LRU recency
  cache.delete(key);
  cache.set(key, cached);
  return cached.value;
}

export function setTrackingCache(key: string, value: TrackingResult | TrackingFailure) {
  if (cache.has(key)) cache.delete(key);
  cache.set(key, {
    expiresAt: Date.now() + (value.found ? positiveTtlMs() : negativeTtlMs()),
    value,
  });
  while (cache.size > MAX_CACHE_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
}

export function getInFlightTracking(key: string) {
  return inFlight.get(key) || null;
}

export function setInFlightTracking(key: string, promise: Promise<TrackingResult | TrackingFailure>) {
  inFlight.set(key, promise);
  promise.finally(() => {
    if (inFlight.get(key) === promise) inFlight.delete(key);
  });
}
