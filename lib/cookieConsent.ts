"use client";

import { useSyncExternalStore } from "react";

export type ConsentChoice = "accepted" | "rejected";
export type ConsentState = "unknown" | "unset" | ConsentChoice;

export const GA_MEASUREMENT_ID = "G-HD9749Q48T";
const STORAGE_KEY = "linmuse:cookie-consent";

let cachedState: ConsentState = "unknown";
let cachedRaw: string | null = null;
let hydrated = false;
const consentListeners = new Set<() => void>();

let settingsOpen = false;
const settingsListeners = new Set<() => void>();

function parseConsent(raw: string | null): ConsentState {
  if (!raw) return "unset";
  try {
    const parsed = JSON.parse(raw) as { version?: unknown; analytics?: unknown };
    if (parsed?.version === 1 && (parsed.analytics === "accepted" || parsed.analytics === "rejected")) {
      return parsed.analytics;
    }
  } catch {
    // Ignore malformed storage values and treat as unset (fail-closed, no analytics).
  }
  return "unset";
}

function readConsentFromStorage(): ConsentState {
  if (typeof window === "undefined") return "unknown";
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!hydrated || raw !== cachedRaw) {
      cachedRaw = raw;
      cachedState = parseConsent(raw);
      hydrated = true;
    }
  } catch {
    cachedState = "unset";
    hydrated = true;
  }
  return cachedState;
}

function emitConsent() {
  for (const listener of consentListeners) listener();
}

function onStorage(event: StorageEvent) {
  if (event.key !== STORAGE_KEY && event.key !== null) return;
  readConsentFromStorage();
  emitConsent();
}

function subscribeConsent(listener: () => void) {
  if (typeof window !== "undefined") {
    if (consentListeners.size === 0) {
      window.addEventListener("storage", onStorage);
    }
    readConsentFromStorage();
  }
  consentListeners.add(listener);
  return () => {
    consentListeners.delete(listener);
    if (typeof window !== "undefined" && consentListeners.size === 0) {
      window.removeEventListener("storage", onStorage);
    }
  };
}

function getClientSnapshot(): ConsentState {
  return readConsentFromStorage();
}

function getServerSnapshot(): ConsentState {
  return "unknown";
}

export function useCookieConsent(): ConsentState {
  return useSyncExternalStore(subscribeConsent, getClientSnapshot, getServerSnapshot);
}

function clearFirstPartyAnalyticsCookies() {
  if (typeof document === "undefined") return;
  const cookieNames = document.cookie
    .split(";")
    .map((entry) => entry.split("=")[0]?.trim())
    .filter((name): name is string => Boolean(name && /^(_ga(_.*)?|_gid|_gat.*)$/.test(name)));

  if (!cookieNames.length) return;

  const host = typeof window !== "undefined" ? window.location.hostname : "";
  const hostParts = host.split(".");
  const domains: Array<string | null> = [null];
  if (host && host !== "localhost" && !/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) {
    domains.push(host, `.${host}`);
    if (hostParts.length >= 2) {
      const rootDomain = hostParts.slice(-2).join(".");
      domains.push(rootDomain, `.${rootDomain}`);
    }
  }

  for (const name of cookieNames) {
    for (const domain of domains) {
      const domainAttr = domain ? `; domain=${domain}` : "";
      document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/${domainAttr}; SameSite=Lax`;
    }
  }
}

export function setCookieConsent(choice: ConsentChoice) {
  const payload = JSON.stringify({ version: 1, analytics: choice, updatedAt: Date.now() });
  cachedRaw = payload;
  cachedState = choice;
  hydrated = true;

  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORAGE_KEY, payload);
    } catch {
      // Keep in-memory consent state if storage is blocked.
    }

    const win = window as unknown as Record<string, unknown>;
    if (choice === "rejected") {
      win[`ga-disable-${GA_MEASUREMENT_ID}`] = true;
      if (typeof win.gtag === "function") {
        try {
          (win.gtag as (...args: unknown[]) => void)("consent", "update", {
            analytics_storage: "denied",
          });
        } catch {
          // Ignore gtag errors during withdrawal.
        }
      }
      clearFirstPartyAnalyticsCookies();
    } else {
      win[`ga-disable-${GA_MEASUREMENT_ID}`] = false;
      if (typeof win.gtag === "function") {
        try {
          (win.gtag as (...args: unknown[]) => void)("consent", "update", {
            analytics_storage: "granted",
          });
        } catch {
          // Ignore gtag errors.
        }
      }
    }
  }

  emitConsent();
}

function subscribeSettings(listener: () => void) {
  settingsListeners.add(listener);
  return () => {
    settingsListeners.delete(listener);
  };
}

export function openCookieSettings() {
  settingsOpen = true;
  for (const listener of settingsListeners) listener();
}

export function closeCookieSettings() {
  settingsOpen = false;
  for (const listener of settingsListeners) listener();
}

export function useCookieSettingsOpen(): boolean {
  return useSyncExternalStore(
    subscribeSettings,
    () => settingsOpen,
    () => false,
  );
}
