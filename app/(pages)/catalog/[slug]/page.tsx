import type { Metadata } from "next";
import { Minus, Plus } from "lucide-react";
import { notFound } from "next/navigation";
import { cache } from "react";
import { ProductImageGallery } from "@/components/ProductImageGallery";
import { ProductBackLink } from "@/components/ProductNavigation";
import { SelectionTrigger } from "@/components/SelectionControls";
import { HomeProductCard } from "@/components/home/HomeProductCard";
import styles from "@/components/ProductDetail.module.css";
import home from "@/components/home/Home.module.css";
import { cleanProductDescription } from "@/lib/cleanProductDescription";
import { getCatalogProductBySlug } from "@/lib/products";
import { formatProductTaxonomy } from "@/lib/taxonomyV1";
import { CatalogApiError, getRelatedProductsFromD1 } from "@/lib/productsD1Api";
import type { CatalogProduct } from "@/lib/products";
import { brandedTitle, buildCanonical, jsonLdStringify, safeAbsoluteUrl, SITE_NAME } from "@/lib/seo";

export const revalidate = 1800;
export const dynamicParams = true;

const productDescriptionFallback = "View product details, images and order information from LINMUSE.";
const riskyTermPattern = /\b(replica|fake|1:1|aaa)\b|原单|顶级复刻/i;

function safeSeoText(value: string | null | undefined, fallback: string) {
  const text = String(value || "").replace(/\s+/g, " ").trim();
  if (!text || riskyTermPattern.test(text)) return fallback;
  return text;
}

function productTitle(product: CatalogProduct) {
  const seo = product.seo_content;
  return brandedTitle(safeSeoText(seo?.seo_title || seo?.display_title || product.title_en, "Product"));
}

function productDescription(product: CatalogProduct) {
  const seo = product.seo_content;
  const candidate =
    cleanProductDescription(seo?.seo_description) ||
    cleanProductDescription(seo?.product_overview) ||
    cleanProductDescription(product.description_en);
  return safeSeoText(
    candidate,
    productDescriptionFallback,
  ).slice(0, 300);
}

function productImages(product: CatalogProduct) {
  return Array.from(
    new Set([product.main_image_url, ...product.gallery_image_urls].map(safeAbsoluteUrl).filter((url): url is string => Boolean(url))),
  );
}

function productUrl(product: CatalogProduct, slug: string) {
  return buildCanonical(`/catalog/${product.slug || slug}`);
}

const getCachedProductBySlug = cache(async (slug: string) => {
  try {
    return await getCatalogProductBySlug(slug);
  } catch (error) {
    if (error instanceof CatalogApiError) {
      if (error.status === 404) return null;
      throw error;
    }
    const message = error instanceof Error ? error.message : "";
    if (message.includes("D1 product API failed: 404") || message.includes("Product not found")) {
      return null;
    }
    throw error;
  }
});

export async function generateStaticParams() {
  return [];
}

// SEO metadata uses the joined product_seo_content row when present, otherwise
// falls back to the legacy product title / description. Never overwrites the
// underlying products.title / products.description columns.
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const product = await getCachedProductBySlug(slug);
  if (!product) return {};
  const seo = product.seo_content;
  const title = productTitle(product);
  const description = productDescription(product);
  const canonical = productUrl(product, slug);
  const image = safeAbsoluteUrl(product.main_image_url);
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
      images: image ? [{ url: image, alt: seo?.image_alt || product.title_en }] : [],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: image ? [image] : [],
    },
    robots: {
      index: true,
      follow: true,
    },
  };
}

export default async function ProductDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const product = await getCachedProductBySlug(slug);

  if (!product) {
    notFound();
  }

  const related = await getRelatedProductsFromD1(product.product_code).catch(() => []);
  const seo = product.seo_content;
  const displayTitle = seo?.display_title || product.title_en;
  const intro = isMeaningful(product.description_en) ? product.description_en : null;
  const tax = formatProductTaxonomy(product.taxonomy_id, product.category);
  const displayCategory = tax.l1Name || (product.category === "Apparel" ? "Clothing" : product.category);
  const facts = [
    ["Brand", product.brand],
    ["Category", displayCategory],
    ["Product Type", tax.productType],
    ["Colour", product.color || product.colors_display],
    ["Size", product.sizes_display],
  ].filter(([, value]) => isMeaningful(value));
  const title = productTitle(product);
  const description = productDescription(product);
  const canonical = productUrl(product, slug);
  const images = productImages(product);
  const productJsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: title,
    description,
    sku: product.product_code,
    category: tax.fullPath || displayCategory,
    image: images,
    brand: {
      "@type": "Brand",
      name: isMeaningful(product.brand) ? product.brand : "LINMUSE",
    },
    url: canonical,
  };
  const breadcrumbJsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      {
        "@type": "ListItem",
        position: 1,
        name: "Home",
        item: buildCanonical("/"),
      },
      {
        "@type": "ListItem",
        position: 2,
        name: "Catalog",
        item: buildCanonical("/catalog"),
      },
      {
        "@type": "ListItem",
        position: 3,
        name: displayCategory,
        item: buildCanonical(`/catalog?category=${encodeURIComponent(displayCategory)}`),
      },
      {
        "@type": "ListItem",
        position: 4,
        name: title,
        item: canonical,
      },
    ],
  };

  return (
    <main className={`${home.home} ${styles.page}`}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdStringify(productJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdStringify(breadcrumbJsonLd) }}
      />
      <div className={home.shell}>
        <div className={styles.detailWrap}>
          <ProductBackLink className={styles.back} />
          <div className={styles.layout}>
            <ProductImageGallery key={product.product_code} images={images} title={seo?.image_alt || displayTitle} />
            <div className={styles.information}>
              <h1>{displayTitle}</h1>
              <SelectionTrigger code={product.product_code} detail />
              <details className={styles.details}>
                <summary>Product Details <span className={styles.detailsIcon} aria-hidden="true"><Plus size={16} strokeWidth={1.5} /><Minus size={16} strokeWidth={1.5} /></span></summary>
                {intro && <p className={styles.description}>{intro}</p>}
                <dl>
                  <div><dt>Reference</dt><dd>{product.product_code}</dd></div>
                  {facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
                </dl>
              </details>
            </div>
          </div>
        </div>
        {related.length > 0 && <section className={styles.related} aria-labelledby="related-products">
          <h2 id="related-products">Related Products</h2>
          <div className={home.grid}>
            {related.map(item => <HomeProductCard key={item.product_code} product={item} />)}
          </div>
        </section>}
      </div>
    </main>
  );
}

function isMeaningful(value: string | null | undefined) {
  return Boolean(value?.trim() && !/^(?:n\/?a|none|unknown|other\s*\/\s*unknown|not specified|[-—]+)$/i.test(value.trim()));
}
