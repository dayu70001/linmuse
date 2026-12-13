"use client";

import { useState } from "react";
import Link from "next/link";
import type { CatalogProduct } from "@/lib/products";
import { HomeProductCard } from "./HomeProductCard";
import styles from "./Home.module.css";

type Tab = "All" | "Clothing" | "Shoes" | "Bags" | "Watches" | "Accessories";

const TABS: Tab[] = ["All", "Clothing", "Shoes", "Bags", "Watches", "Accessories"];

type Props = {
  all: CatalogProduct[];
  byCategory: Record<string, CatalogProduct[]>;
};

export function HomeNewArrivals({ all, byCategory }: Props) {
  const [active, setActive] = useState<Tab>("All");

  const products = active === "All" ? all : (byCategory[active] ?? []);
  return (
    <section className={styles.section} aria-labelledby="home-arrivals-title">
      <div className={styles.shell}>
        <div className={styles.headingRow}>
          <h2 id="home-arrivals-title" className={styles.heading}>New Arrivals</h2>
          <Link href="/new-arrivals" prefetch={false} className={styles.textLink}>View All</Link>
        </div>

        <div className={styles.tabs} role="group" aria-label="New Arrivals categories">
          {TABS.map((tab) => (
            <button
              key={tab}
              onClick={() => setActive(tab)}
              aria-pressed={active === tab}
              aria-controls="home-arrivals-results"
              className={styles.tab}
              type="button"
            >
              {tab}
            </button>
          ))}
        </div>

        <div id="home-arrivals-results">
          {products.length > 0 ? (
            <div className={`${styles.grid} ${styles.products} ${styles.arrivals}`}>
              {products.map((p) => <HomeProductCard key={p.product_code} product={p} />)}
            </div>
          ) : (
            <p className="mt-4 text-sm">Products are being updated.</p>
          )}
        </div>
      </div>
    </section>
  );
}
