"use client";

import Link from "next/link";
import { X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { lockBodyScroll } from "@/lib/scrollLock";
import { clearSelection, removeSelection, useSelection } from "@/lib/useSelection";
import { PRODUCT_LOOKUP_LIMIT, type SelectionProduct } from "@/lib/selectionContract";
import { ContinueExploring, ProductLink, RestoreProductReturn } from "./ProductNavigation";
import { ShareSelection } from "./ShareSelection";
import styles from "./Selection.module.css";
import home from "./home/Home.module.css";

export function MySelection() {
  const entries = useSelection();
  const [products, setProducts] = useState<Record<string, SelectionProduct | null>>({});
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const current = useRef(products);
  const clearDialog = useRef<HTMLDialogElement>(null);
  const clearTrigger = useRef<HTMLButtonElement>(null);
  const releaseClearLock = useRef<(() => void) | null>(null);

  function releaseClearScroll() {
    if (!releaseClearLock.current) return;
    releaseClearLock.current();
    releaseClearLock.current = null;
  }

  useEffect(() => () => releaseClearScroll(), []);

  useEffect(() => {
    const missing = entries.map(entry => entry.code).filter(code => !(code in current.current));
    if (!missing.length) return;
    const controller = new AbortController();
    async function load() {
      try {
        for (let offset = 0; offset < missing.length; offset += PRODUCT_LOOKUP_LIMIT) {
          const batch = missing.slice(offset, offset + PRODUCT_LOOKUP_LIMIT);
          const params = new URLSearchParams(batch.map(code => ["code", code]));
          const response = await fetch(`/api/selection/products?${params}`, { signal: controller.signal });
          if (!response.ok) throw new Error();
          const { products } = await response.json() as { products: SelectionProduct[] };
          if (controller.signal.aborted) return;
          const records = Object.fromEntries(batch.map(code => [code, null]));
          current.current = { ...current.current, ...records, ...Object.fromEntries(products.map(item => [item.product_code, item])) };
          setProducts(current.current);
        }
        setFailed(false);
      } catch { if (!controller.signal.aborted) setFailed(true); }
    }
    void load();
    return () => controller.abort();
  }, [entries, retry]);

  const names = entries.map(({ code }) => code);
  const count = entries.length;

  return <main className={`${home.home} ${styles.page}`}>
    <div className={`${home.shell} ${styles.manage}`}>
      {count > 0 && names.every(code => code in products) && <RestoreProductReturn />}
      <div className={styles.topHeader}>
        <ContinueExploring className={styles.continue} />
        <h1 className={styles.title}>My Selection</h1>
      </div>

      <div className={count > 0 ? styles.managementLayout : undefined}>
        <div className={styles.items}>
          {count > 0 && (
            <div className={styles.countRow}>
              <p className={styles.count}>{count} selected {count === 1 ? "product" : "products"}</p>
              <button
                ref={clearTrigger}
                className={styles.textAction}
                type="button"
                onClick={() => {
                  releaseClearLock.current = lockBodyScroll();
                  clearDialog.current?.showModal();
                }}
              >
                Clear all
              </button>
            </div>
          )}

          {count > 0 && failed && (
            <p className={styles.note} role="status">
              Could not load some products.{" "}
              <button type="button" className={styles.textAction} onClick={() => setRetry(value => value + 1)}>
                Try again
              </button>
            </p>
          )}

          {count > 0 ? (
            <div className={styles.itemList} tabIndex={0} aria-label="Selected products">
              <ul>
                {entries.map(({ code }) => {
                  const product = products[code];
                  const href = product ? `/catalog/${product.slug}` : null;
                  return <li key={code} className={styles.row}>
                    {href && product?.main_thumbnail_url ? (
                      <ProductLink href={href} source="/my-selection" className={styles.rowImageLink}>
                        <img src={product.main_thumbnail_url} alt={product.title_en} loading="lazy" />
                      </ProductLink>
                    ) : <span className={styles.rowImage} />}
                    <div className={styles.rowInfo}>
                      {href ? (
                        <ProductLink href={href} source="/my-selection" className={styles.rowTitle}>
                          {product?.title_en}
                        </ProductLink>
                      ) : (
                        <p className={styles.rowTitle}>
                          {product === null ? "Product unavailable" : failed ? "Product could not be loaded" : "Loading product…"}
                        </p>
                      )}
                      <p className={styles.rowCode}>{code}</p>
                    </div>
                    <button
                      type="button"
                      className={styles.remove}
                      aria-label={`Remove ${code}`}
                      onClick={() => removeSelection(code)}
                    >
                      <X size={17} strokeWidth={1.5} aria-hidden="true" />
                    </button>
                  </li>;
                })}
              </ul>
            </div>
          ) : (
            <section className={styles.empty}>
              <h2>Your selection is empty</h2>
              <p>Explore the catalogue to start selecting products.</p>
              <Link className={styles.secondary} href="/catalog" prefetch={false}>Explore Catalogue</Link>
            </section>
          )}
        </div>

        {count > 0 && (
          <aside className={styles.sharePanel}>
            <h2>Share your selection</h2>
            <p className={styles.shareHint}>Create a single link to share all your selected products.</p>
            <ShareSelection codes={names} />
          </aside>
        )}
      </div>
    </div>

    <dialog
      ref={clearDialog}
      className={styles.confirmDialog}
      aria-labelledby="clear-selection-title"
      onClick={event => {
        if (event.target === clearDialog.current) clearDialog.current.close();
      }}
      onClose={() => {
        releaseClearScroll();
        clearTrigger.current?.focus({ preventScroll: true });
      }}
    >
      <div className={styles.dialogHeader}>
        <h2 id="clear-selection-title">Clear Selection</h2>
        <button
          type="button"
          className={styles.dialogClose}
          aria-label="Close confirmation dialog"
          onClick={() => clearDialog.current?.close()}
        >
          <X size={18} strokeWidth={1.5} aria-hidden="true" />
        </button>
      </div>
      <p className={styles.dialogBody}>
        Remove all {count} {count === 1 ? "product" : "products"} from My Selection?
      </p>
      <div className={styles.dialogActions}>
        <button
          type="button"
          className={styles.secondary}
          onClick={() => clearDialog.current?.close()}
        >
          <span>Cancel</span>
        </button>
        <button
          type="button"
          className={styles.primary}
          onClick={() => {
            clearSelection();
            clearDialog.current?.close();
          }}
        >
          <span>Clear All</span>
        </button>
      </div>
    </dialog>
  </main>;
}
