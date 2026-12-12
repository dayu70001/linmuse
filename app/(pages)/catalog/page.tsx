import type { Metadata } from "next";
import { CatalogGrid } from "@/components/CatalogGrid";
import { getCatalogProducts } from "@/lib/products";
import { buildCanonical, SITE_NAME } from "@/lib/seo";
import { headers } from "next/headers";
import { Suspense } from "react";

type CatalogSearchParams = {
  category?: string;
  subcategory?: string;
  brand?: string;
  model?: string;
  search?: string;
  page?: string;
  categories?: string;
  subcategories?: string;
  brands?: string;
  sort?: string;
};

const categoryTitles: Record<string, string> = {
  Apparel: "Apparel Catalog | LINMUSE",
  Shoes: "Shoes Catalog | LINMUSE",
  Watches: "Watches Catalog | LINMUSE",
  Bags: "Bags Catalog | LINMUSE",
  Accessories: "Accessories Catalog | LINMUSE",
  Fragrances: "Fragrances Catalog | LINMUSE",
};

const catalogDescription =
  "Browse LINMUSE apparel, shoes, watches, bags and accessories by category and product code for retail and wholesale inquiries.";

function catalogTitle(category: string | undefined) {
  return category && categoryTitles[category] ? categoryTitles[category] : "Catalog | LINMUSE";
}

export async function generateMetadata({
  searchParams,
}: {
  searchParams?: Promise<CatalogSearchParams>;
}): Promise<Metadata> {
  const params = await searchParams;
  const title = catalogTitle(params?.category);
  const canonical = buildCanonical("/catalog");
  const hasSearch = Boolean(String(params?.search || "").trim());

  return {
    title,
    description: catalogDescription,
    alternates: {
      canonical,
    },
    openGraph: {
      title,
      description: catalogDescription,
      url: canonical,
      siteName: SITE_NAME,
      type: "website",
    },
    twitter: {
      card: "summary_large_image",
      title,
      description: catalogDescription,
    },
    robots: {
      index: !hasSearch,
      follow: true,
    },
  };
}

function getPageSize(userAgent: string, mobileHint: string | null) {
  return mobileHint === "?1" || /Mobile|Android|iPhone|iPad|iPod/i.test(userAgent) ? 20 : 25;
}

export default async function CatalogPage({
  searchParams,
}: {
  searchParams?: Promise<CatalogSearchParams>;
}) {
  const params = await searchParams;
  const headerList = await headers();
  const catalog = await getCatalogProducts({
    category: params?.category,
    subcategory: params?.subcategory,
    brand: params?.brand,
    model: params?.model,
    search: params?.search,
    page: params?.page,
    categories: params?.categories, subcategories: params?.subcategories, brands: params?.brands, sort: params?.sort,
    pageSize: getPageSize(headerList.get("user-agent") || "", headerList.get("sec-ch-ua-mobile")),
  });

  return (
    <main>
      <Suspense fallback={null}>
        <CatalogGrid catalog={catalog} />
      </Suspense>
    </main>
  );
}
