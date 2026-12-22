import { NextResponse } from "next/server";
import { verifyAdminRequest } from "@/lib/adminAuth";
import { HOME_FEATURED_SLOTS, SETTINGS_R2_KEY } from "@/lib/homepageSettings";
import { getCatalogProducts } from "@/lib/products";
import { getR2Json, uploadJsonToR2 } from "@/lib/r2Upload";

function newestTime(product: { imported_at?: string | null; created_at?: string | null }) {
  return Date.parse(product.imported_at || product.created_at || "") || 0;
}

// GET must never mutate R2 state (AUD-04 / AUD-22). Use POST for sync writes.
export async function GET() {
  return NextResponse.json(
    { error: "Method not allowed. Use POST to refresh featured products." },
    { status: 405, headers: { Allow: "POST", "Cache-Control": "no-store" } },
  );
}

export async function POST(req: Request) {
  const auth = verifyAdminRequest(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status, headers: { "Cache-Control": "no-store" } });
  }

  const latest: Record<string, string> = {};
  const products: Record<string, { product_code: string; title_en: string; imported_at?: string | null; created_at?: string | null } | null> = {};

  await Promise.all(
    HOME_FEATURED_SLOTS.map(async (slot) => {
      const catalog = await getCatalogProducts({
        category: slot.category,
        page: 1,
        pageSize: 20,
        onlyNew: true,
      });
      const product = [...catalog.products].sort((a, b) => newestTime(b) - newestTime(a))[0] || null;
      if (product?.product_code) {
        latest[slot.key] = product.product_code;
        products[slot.key] = {
          product_code: product.product_code,
          title_en: product.title_en,
          imported_at: product.imported_at,
          created_at: product.created_at,
        };
      } else {
        products[slot.key] = null;
      }
    }),
  );

  const existing = (await getR2Json<Record<string, unknown>>(SETTINGS_R2_KEY)) ?? {};
  await uploadJsonToR2(SETTINGS_R2_KEY, { ...existing, ...latest });

  return NextResponse.json({ ok: true, latest, products }, { headers: { "Cache-Control": "no-store" } });
}
