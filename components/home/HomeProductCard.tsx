import type { CatalogProduct } from "@/lib/products";
import { ProductLink } from "@/components/ProductNavigation";
import { SelectionTrigger } from "@/components/SelectionControls";
import styles from "./Home.module.css";

export function HomeProductCard({ product, source, readOnly = false }: { product: Pick<CatalogProduct, "product_code" | "slug" | "title_en" | "main_thumbnail_url"> & { seo_content?: { display_title: string } | null }; source?: string; readOnly?: boolean }) {
  const title =
    product.seo_content?.display_title || product.title_en || product.product_code;

  return (
    <article>
      <ProductLink className="block" href={`/catalog/${product.slug}`} source={source}>
        <div className={styles.productImage}>
          <img
            src={product.main_thumbnail_url || ""}
            alt={title}
            decoding="async"
            loading="lazy"
          />
        </div>
      </ProductLink>
      <div className={styles.productReferenceRow}>
        <p className={styles.productCode}>{product.product_code}</p>
        {!readOnly && <SelectionTrigger code={product.product_code} />}
      </div>
      <ProductLink className="block" href={`/catalog/${product.slug}`} source={source}>
        <h3 className={styles.productTitle}>{title}</h3>
      </ProductLink>
    </article>
  );
}
