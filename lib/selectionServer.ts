import type { SelectionProduct, SharedSelection } from "./selectionContract";

export type SharedSelectionLookup =
  | { status: "ok"; selection: SharedSelection }
  | { status: "expired" }
  | { status: "unavailable" };

export function selectionFetch(path: string, init?: RequestInit) {
  const serviceToken = process.env.PRODUCT_API_TOKEN?.trim();
  if (!serviceToken) {
    throw new Error("Missing required server environment variable: PRODUCT_API_TOKEN");
  }
  const base = (process.env.PRODUCT_API_BASE || "http://127.0.0.1:8787").replace(/\/+$/, "");
  const headers = new Headers(init?.headers);
  headers.set("x-linmuse-service-token", serviceToken);
  return fetch(`${base}${path}`, { ...init, cache: "no-store", headers, signal: AbortSignal.timeout(10000) });
}

export async function getSelectionProducts(codes: string[]) {
  const params = new URLSearchParams();
  codes.forEach(code => params.append("code", code));
  const response = await selectionFetch(`/selection-products?${params}`);
  if (!response.ok) throw new Error("Could not load selected products.");
  return (await response.json() as { products: SelectionProduct[] }).products;
}

export async function getSharedSelection(token: string): Promise<SharedSelectionLookup> {
  const response = await selectionFetch(`/selections/${encodeURIComponent(token)}`);
  if (response.status === 410) return { status: "expired" };
  if (response.status === 404) return { status: "unavailable" };
  if (!response.ok) throw new Error("Could not load shared selection.");
  return { status: "ok", selection: (await response.json()) as SharedSelection };
}
