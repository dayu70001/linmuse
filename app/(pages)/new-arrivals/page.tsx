import type { Metadata } from "next";
import { CatalogGrid } from "@/components/CatalogGrid";
import { getCatalogProducts } from "@/lib/products";
import { buildCanonical, SITE_NAME } from "@/lib/seo";
import { Suspense } from "react";

const title = "New Arrivals | LINMUSE";
const description =
  "Explore the latest LINMUSE arrivals across apparel, shoes, watches, bags and accessories for retail and wholesale buyers.";
const canonical = buildCanonical("/new-arrivals");

type NewArrivalsSearchParams = {
  category?: string;
  subcategory?: string;
  taxonomy?: string;
  brand?: string;
  model?: string;
  search?: string;
  page?: string;
  categories?: string;
  subcategories?: string;
  brands?: string;
  sort?: string;
};

export async function generateMetadata({
  searchParams,
}: {
  searchParams?: Promise<NewArrivalsSearchParams>;
}): Promise<Metadata> {
  const params = await searchParams;
  const hasNonIndexableParams = Boolean(
    String(params?.search || "").trim() ||
    String(params?.category || "").trim() ||
    String(params?.taxonomy || "").trim() ||
    String(params?.brands || "").trim() ||
    String(params?.brand || "").trim() ||
    String(params?.model || "").trim() ||
    String(params?.subcategory || "").trim() ||
    String(params?.categories || "").trim() ||
    String(params?.subcategories || "").trim() ||
    String(params?.sort || "").trim() ||
    (params?.page && Number(params.page) > 1),
  );

  return {
    title,
    description,
    alternates: {
      canonical,
    },
    openGraph: {
      title,
      description,
      url: canonical,
      siteName: SITE_NAME,
      type: "website",
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
    },
    robots: {
      index: !hasNonIndexableParams,
      follow: true,
    },
  };
}

const DEFAULT_NEW_ARRIVALS_PAGE_SIZE = 24;

export default async function NewArrivalsPage({
  searchParams,
}: {
  searchParams?: Promise<NewArrivalsSearchParams>;
}) {
  const params = await searchParams;
  const catalog = await getCatalogProducts({
    category: params?.category,
    subcategory: params?.subcategory,
    taxonomy: params?.taxonomy,
    brand: params?.brand,
    model: params?.model,
    search: params?.search,
    page: params?.page,
    categories: params?.categories, subcategories: params?.subcategories, brands: params?.brands, sort: params?.sort,
    pageSize: DEFAULT_NEW_ARRIVALS_PAGE_SIZE,
    onlyNew: true,
  });

  return (
    <main>
      <Suspense fallback={null}>
        <CatalogGrid catalog={catalog} onlyNew />
      </Suspense>
    </main>
  );
}
