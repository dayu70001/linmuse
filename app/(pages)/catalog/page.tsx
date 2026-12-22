import type { Metadata } from "next";
import { CatalogGrid } from "@/components/CatalogGrid";
import { getCatalogProducts } from "@/lib/products";
import { resolveLegacyCategoryToL1Id, TAXONOMY_L1_TO_DISPLAY_NAME } from "@/lib/taxonomyV1";
import { buildCanonical, SITE_NAME } from "@/lib/seo";
import { Suspense } from "react";

type CatalogSearchParams = {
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

const catalogDescription =
  "Browse LINMUSE clothing, shoes, bags, watches and accessories by category and product code.";

function catalogTitle(category: string | undefined) {
  const l1Id = resolveLegacyCategoryToL1Id(category);
  if (l1Id && TAXONOMY_L1_TO_DISPLAY_NAME[l1Id]) {
    return `${TAXONOMY_L1_TO_DISPLAY_NAME[l1Id]} Catalog | LINMUSE`;
  }
  return "Catalog | LINMUSE";
}

export async function generateMetadata({
  searchParams,
}: {
  searchParams?: Promise<CatalogSearchParams>;
}): Promise<Metadata> {
  const params = await searchParams;
  const title = catalogTitle(params?.category);
  const canonical = buildCanonical("/catalog");
  const hasNonIndexableParams = Boolean(
    String(params?.search || "").trim() ||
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
      index: !hasNonIndexableParams,
      follow: true,
    },
  };
}

const DEFAULT_CATALOG_PAGE_SIZE = 24;

export default async function CatalogPage({
  searchParams,
}: {
  searchParams?: Promise<CatalogSearchParams>;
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
    pageSize: DEFAULT_CATALOG_PAGE_SIZE,
  });

  return (
    <main>
      <Suspense fallback={null}>
        <CatalogGrid catalog={catalog} />
      </Suspense>
    </main>
  );
}
