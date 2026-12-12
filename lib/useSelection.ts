"use client";

import { useSyncExternalStore } from "react";
import { PRODUCT_CODE } from "./selectionContract";

type Entry = { code: string; addedAt: number };
const key = "linmuse:selection";
const empty: Entry[] = [];
let entries = empty;
let initialized = false;
let lastStored: string | null = null;
const listeners = new Set<() => void>();

function read(raw: string | null): Entry[] {
  if (!raw) return empty;
  try {
    const value = JSON.parse(raw);
    if (value?.version !== 1 || !Array.isArray(value.entries)) return empty;
    const unique = new Map<string, Entry>();
    for (const entry of value.entries) {
      if (typeof entry?.code === "string" && PRODUCT_CODE.test(entry.code) && Number.isFinite(entry.addedAt) && !unique.has(entry.code)) {
        unique.set(entry.code, { code: entry.code, addedAt: entry.addedAt });
      }
    }
    return [...unique.values()];
  } catch { return empty; }
}

function refresh() {
  try {
    const raw = localStorage.getItem(key);
    if (!initialized || raw !== lastStored) {
      entries = read(raw);
      lastStored = raw;
    }
  } catch { /* Keep the in-memory selection if storage is blocked. */ }
  initialized = true;
}

function emit() { for (const listener of listeners) listener(); }

function onStorage(event: StorageEvent) {
  if (event.key !== key && event.key !== null) return;
  refresh();
  emit();
}

function subscribe(listener: () => void) {
  if (!listeners.size) {
    refresh();
    window.addEventListener("storage", onStorage);
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (!listeners.size) window.removeEventListener("storage", onStorage);
  };
}

function update(change: (current: Entry[]) => Entry[]) {
  refresh();
  entries = change(entries);
  try {
    const value = JSON.stringify({ version: 1, entries });
    localStorage.setItem(key, value);
    lastStored = value;
  } catch { /* The selection remains available for this page session. */ }
  emit();
}

export function useSelection() {
  return useSyncExternalStore(subscribe, () => entries, () => empty);
}

export function toggleSelection(code: string) {
  if (!PRODUCT_CODE.test(code)) return;
  update(current => current.some(item => item.code === code)
    ? current.filter(item => item.code !== code)
    : [...current, { code, addedAt: Date.now() }]);
}

export function removeSelection(code: string) { update(current => current.filter(item => item.code !== code)); }
export function clearSelection() { update(() => empty); }
