import type { Metadata } from "next";
import Link from "next/link";
import { HomeFooter } from "@/components/home/HomeFooter";
import { HomeProductCard } from "@/components/home/HomeProductCard";
import { HomeNewArrivals } from "@/components/home/HomeNewArrivals";
import { HomeSearchForm } from "@/components/home/HomeSearchForm";
import styles from "@/components/home/Home.module.css";
import { getCatalogProducts, type CatalogProduct } from "@/lib/products";
import { getHomeCategoryLatestFromD1, isD1WorkerProductSource } from "@/lib/productsD1Api";

import { buildCanonical } from "@/lib/seo";

export const revalidate = 600;

export const metadata: Metadata = {
  title: "LINMUSE — Independent Fashion & Lifestyle Showroom",
  description:
    "Discover clothing, footwear, bags, watches, and accessories — presented in one independent visual catalogue.",
  alternates: {
    canonical: buildCanonical("/"),
  },
};

const IMG = {
  heroDesktop: "/images/linmuse-home/hero-desktop.webp",
  heroMobile: "/images/linmuse-home/hero-mobile.webp",
  clothing: "/images/linmuse-home/category-clothing.webp",
  shoes: "/images/linmuse-home/category-shoes.webp",
  bags: "/images/linmuse-home/category-bags.webp",
  watches: "/images/linmuse-home/category-watches.webp",
  accessories: "/images/linmuse-home/category-accessories.webp",
  fragrances: "/images/linmuse-home/category-fragrances.webp",
};

type CategoryDef = {
  name: string;
  href?: string;
  staticImage: string;
};

const CATEGORIES: CategoryDef[] = [
  { name: "Clothing", href: "/catalog?category=Clothing", staticImage: IMG.clothing },
  { name: "Shoes", href: "/catalog?category=Shoes", staticImage: IMG.shoes },
  { name: "Bags", href: "/catalog?category=Bags", staticImage: IMG.bags },
  { name: "Watches", href: "/catalog?category=Watches", staticImage: IMG.watches },
  { name: "Accessories", href: "/catalog?category=Accessories", staticImage: IMG.accessories },
  { name: "Fragrances", staticImage: IMG.fragrances },
];

function isValid(p: CatalogProduct): boolean {
  return Boolean(p.product_code && p.slug && (p.title_en || p.product_code) && p.main_thumbnail_url);
}

async function getHomeCatalogData(): Promise<{
  newArrivalsAll: CatalogProduct[];
  newArrivalsByCategory: Record<string, CatalogProduct[]>;
  featured: CatalogProduct[];
}> {
  const cats = ["Apparel", "Shoes", "Bags", "Watches", "Accessories"] as const;
  const fetchBucket = async (cat: string | null): Promise<CatalogProduct[]> => {
    try {
      const rows = isD1WorkerProductSource()
        ? await getHomeCategoryLatestFromD1(cat, 12)
        : (await getCatalogProducts({ category: cat || undefined, page: 1, pageSize: 12, onlyNew: true })).products;
      return rows.filter(isValid).slice(0, 12);
    } catch {
      return [];
    }
  };

  // Single pass: 1 global /latest + 5 per-category /latest (6 lightweight calls total, 0 /filters calls).
  // Reuses the 5 category buckets to build Featured Products instead of issuing 5 duplicate /catalog queries.
  const [newArrivalsAll, ...categoryBuckets] = await Promise.all([
    fetchBucket(null),
    ...cats.map((cat) => fetchBucket(cat)),
  ]);

  const bucketByCat = new Map<string, CatalogProduct[]>(cats.map((cat, idx) => [cat, categoryBuckets[idx] || []]));
  const newArrivalsByCategory: Record<string, CatalogProduct[]> = Object.fromEntries(
    cats.map((cat) => [cat === "Apparel" ? "Clothing" : cat, bucketByCat.get(cat) || []]),
  );

  // Interleave Bags, Shoes, Apparel, Watches, Accessories (up to 2 per category, 6 total).
  const featuredOrder = ["Bags", "Shoes", "Apparel", "Watches", "Accessories"];
  const featured: CatalogProduct[] = [];
  const maxPerCat = 2;
  for (let i = 0; i < maxPerCat && featured.length < 6; i++) {
    for (const cat of featuredOrder) {
      if (featured.length >= 6) break;
      const item = (bucketByCat.get(cat) || [])[i];
      if (item) featured.push(item);
    }
  }

  return { newArrivalsAll, newArrivalsByCategory, featured };
}

export default async function Home() {
  const { newArrivalsAll, newArrivalsByCategory, featured } = await getHomeCatalogData();

  return (
    <div className={styles.home}>
      <main>
        <section className={styles.hero} aria-labelledby="home-hero-title">
          <picture className={styles.heroImage}>
            <source media="(min-width: 1100px)" srcSet={IMG.heroDesktop} width={1911} height={819} />
            <img
              src={IMG.heroMobile}
              alt="Two models in tailored autumn layers on a sunlit city street"
              width={1448}
              height={1086}
              decoding="async"
              fetchPriority="high"
            />
          </picture>
          <div className={`${styles.shell} ${styles.heroCopy}`}>
            <h1 id="home-hero-title">Discover the Collections</h1>
            <p>Your fashion &amp; lifestyle showroom.</p>
            <Link href="/catalog" prefetch={false} className={styles.heroLink}>Explore Catalogue</Link>
          </div>
        </section>

        <section className={styles.searchSection} aria-label="Catalogue search">
          <div className={styles.shell}>
            <HomeSearchForm variant="hero" />
          </div>
        </section>

        <section className={styles.section} aria-labelledby="home-categories-title">
          <div className={styles.shell}>
            <h2 id="home-categories-title" className={styles.heading}>Explore by Category</h2>
            <ul className={styles.grid}>
              {CATEGORIES.map((cat) => {
                const cover = (
                  <>
                    <div className={styles.categoryImage}>
                      <img src={cat.staticImage} alt="" loading="lazy" decoding="async" />
                      {!cat.href && <span className={styles.comingSoon}>Coming Soon</span>}
                    </div>
                    <p className={styles.categoryName}>{cat.name}</p>
                  </>
                );
                return (
                  <li key={cat.name}>
                    {cat.href ? <Link href={cat.href} prefetch={false} className={styles.categoryLink}>{cover}</Link> : cover}
                  </li>
                );
              })}
            </ul>
          </div>
        </section>

        <HomeNewArrivals all={newArrivalsAll} byCategory={newArrivalsByCategory} />

        <section className={styles.featuredSection} aria-labelledby="home-featured-title">
          <div className={styles.shell}>
            <h2 id="home-featured-title" className={styles.heading}>Featured Products</h2>
            {featured.length > 0 ? (
              <div className={`${styles.grid} ${styles.products} ${styles.featured}`}>
                {featured.map((p) => <HomeProductCard key={p.product_code} product={p} />)}
              </div>
            ) : (
              <p className="mt-4 text-sm">Products are being updated.</p>
            )}
          </div>
        </section>

        <section className={styles.compactSection} aria-label="Full catalogue">
          <div className={`${styles.shell} ${styles.catalogue}`}>
            <Link href="/catalog" prefetch={false} className={styles.textLink}>Explore the Full Catalogue →</Link>
          </div>
        </section>
      </main>
      <HomeFooter />
    </div>
  );
}
