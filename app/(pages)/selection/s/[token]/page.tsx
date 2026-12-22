import type { Metadata } from "next";
import Link from "next/link";
import { HomeProductCard } from "@/components/home/HomeProductCard";
import { RestoreProductReturn } from "@/components/ProductNavigation";
import styles from "@/components/Selection.module.css";
import home from "@/components/home/Home.module.css";
import { SELECTION_TOKEN } from "@/lib/selectionContract";
import { getSharedSelection, type SharedSelectionLookup } from "@/lib/selectionServer";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Shared Selection | LINMUSE",
  robots: { index: false, follow: false },
  referrer: "same-origin",
};

export default async function SharedSelectionPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  let result: SharedSelectionLookup | { status: "error" };
  if (!SELECTION_TOKEN.test(token)) {
    result = { status: "unavailable" };
  } else {
    try {
      result = await getSharedSelection(token);
    } catch {
      result = { status: "error" };
    }
  }

  const selection = result.status === "ok" ? result.selection : null;
  const count = selection?.products.length || 0;
  const unavailable = selection ? selection.total - count : 0;

  return <main className={`${home.home} ${styles.page}`}>
    <div className={home.shell}>
      {selection && <RestoreProductReturn />}
      <h1 className={styles.title}>Shared Selection</h1>
      {result.status === "expired" ? (
        <section className={styles.empty}>
          <h2>This selection has expired</h2>
          <p>Shared selections are available for 24 hours. Please ask the sender to create a new link.</p>
          <Link className={styles.secondary} href="/catalog" prefetch={false}>Explore Catalogue</Link>
        </section>
      ) : result.status === "unavailable" ? (
        <section className={styles.empty}>
          <h2>This selection is no longer available.</h2>
          <p>Shared selections are available for 24 hours. Please ask the sender to create a new link.</p>
          <Link className={styles.secondary} href="/catalog" prefetch={false}>Explore Catalogue</Link>
        </section>
      ) : result.status === "error" || !selection ? (
        <section className={styles.empty}>
          <h2>This selection could not be loaded. Please try again later.</h2>
          <Link className={styles.secondary} href="/catalog" prefetch={false}>Explore Catalogue</Link>
        </section>
      ) : (
        <>
          <p className={styles.count}>{count} selected {count === 1 ? "product" : "products"}{unavailable > 0 && ` · ${unavailable} unavailable`}</p>
          <div className={`${home.grid} ${styles.sharedGrid}`}>
            {selection.products.map(product => <HomeProductCard key={product.product_code} product={product} source={`/selection/s/${token}`} readOnly />)}
          </div>
        </>
      )}
    </div>
  </main>;
}
