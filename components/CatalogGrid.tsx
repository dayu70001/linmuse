"use client";

import Link from "next/link";
import { Check, ChevronDown, Search, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { HomeProductCard } from "@/components/home/HomeProductCard";
import { RestoreProductReturn } from "./ProductNavigation";
import type { CatalogProductsResult } from "@/lib/products";
import styles from "./CatalogGrid.module.css";

type Panel = "category" | "brand";

const TOP_CATEGORIES = ["Apparel", "Shoes", "Bags", "Watches", "Accessories"] as const;

const parseList = (s: string | null): string[] => {
  try {
    const v = JSON.parse(s || "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.length > 0) : [];
  } catch {
    return [];
  }
};

const categoryDisplayLabel = (s: string) => (s === "Apparel" ? "Clothing" : s);

function CategoryCheckbox({
  checked,
  mixed,
  name,
  onChange,
}: {
  checked: boolean;
  mixed: boolean;
  name: string;
  onChange: () => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = mixed;
  }, [mixed]);
  return (
    <input
      ref={ref}
      type="checkbox"
      aria-label={name}
      checked={checked}
      onChange={onChange}
    />
  );
}

export function CatalogGrid({
  catalog,
  onlyNew = false,
}: {
  catalog: CatalogProductsResult;
  onlyNew?: boolean;
}) {
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  const [panel, setPanel] = useState<Panel | null>(null);
  const [draft, setDraft] = useState<string[]>([]);
  const [brandQuery, setBrandQuery] = useState("");
  const [search, setSearch] = useState(catalog.filters.search);
  const [prevFilterSearch, setPrevFilterSearch] = useState(catalog.filters.search);
  const [prevParamsKey, setPrevParamsKey] = useState(params.toString());
  const [expanded, setExpanded] = useState<string[]>([]);
  const [sortOpen, setSortOpen] = useState(false);
  const sortRef = useRef<HTMLDivElement>(null);

  const f = catalog.filters;
  const paramsKey = params.toString();
  if (prevFilterSearch !== f.search) {
    setPrevFilterSearch(f.search);
    setSearch(f.search);
  }
  if (prevParamsKey !== paramsKey) {
    setPrevParamsKey(paramsKey);
    setPanel(null);
    setSortOpen(false);
  }
  const category = f.category === "All" ? "" : f.category;
  const isFragrances = category === "Fragrances";
  const categories = parseList(params.get("categories"));
  const subs = parseList(params.get("subcategories"));
  const brands = parseList(params.get("brands"));
  const currentSubs = subs.length
    ? subs
    : f.subcategory && category
      ? [JSON.stringify([category, f.subcategory])]
      : [];
  const currentBrands = brands.length ? brands : f.brand ? [f.brand] : [];
  const sort = params.get("sort") === "oldest" ? "oldest" : "newest";
  const title = onlyNew
    ? "New Arrivals"
    : f.search
      ? "Search Results"
      : category
        ? categoryDisplayLabel(category)
        : "Catalogue";

  const href = (updates: Record<string, string | number | null>) => {
    const p = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(updates)) {
      if (v == null || v === "") p.delete(k);
      else p.set(k, String(v));
    }
    const qs = p.toString();
    return qs ? `${path}?${qs}` : path;
  };

  const update = (v: Record<string, string | number | null>) =>
    router.push(href({ ...v, page: 1 }), { scroll: false });

  useEffect(() => {
    const close = () => {
      setPanel(null);
      setSortOpen(false);
    };
    window.addEventListener("linmuse-header-open", close);
    return () => window.removeEventListener("linmuse-header-open", close);
  }, []);

  useEffect(() => {
    if (!sortOpen) return;
    const close = (e: PointerEvent) => {
      if (!sortRef.current?.contains(e.target as Node)) setSortOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSortOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", key);
    };
  }, [sortOpen]);

  useEffect(() => {
    if (!panel) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPanel(null);
    };
    document.addEventListener("keydown", key);
    return () => {
      document.body.style.overflow = previous;
      document.removeEventListener("keydown", key);
    };
  }, [panel]);

  const openPanel = (p: Panel) => {
    window.dispatchEvent(new Event("linmuse-filter-open"));
    setDraft(
      p === "category"
        ? [...categories.map((x) => `category:${x}`), ...currentSubs.map((x) => `sub:${x}`)]
        : currentBrands,
    );
    setExpanded([]);
    setSortOpen(false);
    setBrandQuery("");
    setPanel(p);
  };

  const toggleBrand = (v: string) =>
    setDraft((d) => (d.includes(v) ? d.filter((x) => x !== v) : [...d, v]));

  const saveDraft = () => {
    if (panel === "category") {
      const nextCategories = draft
        .filter((x) => x.startsWith("category:"))
        .map((x) => x.slice(9));
      const nextSubs = draft
        .filter((x) => x.startsWith("sub:"))
        .map((x) => x.slice(4));
      update({
        categories: nextCategories.length ? JSON.stringify(nextCategories) : null,
        subcategories: nextSubs.length ? JSON.stringify(nextSubs) : null,
        subcategory: null,
      });
    } else {
      update({
        brands: draft.length ? JSON.stringify(draft) : null,
        brand: null,
      });
    }
    setPanel(null);
  };

  const categoryGroups = (category ? (isFragrances ? [] : [category]) : [...TOP_CATEGORIES]).map(
    (c) => [c, catalog.subcategoryGroups?.[c] || []] as const,
  );

  const subValue = (c: string, v: string) => `sub:${JSON.stringify([c, v])}`;
  const subPrefix = (c: string) => `sub:${JSON.stringify([c]).slice(0, -1)},`;

  const toggleParent = (c: string) =>
    setDraft((d) =>
      d.includes(`category:${c}`)
        ? d.filter((x) => x !== `category:${c}` && !x.startsWith(subPrefix(c)))
        : [...d.filter((x) => !x.startsWith(subPrefix(c))), `category:${c}`],
    );

  const toggleSub = (c: string, v: string, items: string[]) =>
    setDraft((d) => {
      const value = subValue(c, v);
      if (d.includes(`category:${c}`)) {
        return [
          ...d.filter((x) => x !== `category:${c}` && !items.some((s) => x === subValue(c, s))),
          ...items.filter((s) => s !== v).map((s) => subValue(c, s)),
        ];
      }
      return d.includes(value) ? d.filter((x) => x !== value) : [...d, value];
    });

  const categoryCount = categories.length + currentSubs.length;
  const brandCount = currentBrands.length;

  const tags = [
    ...categories.map((v) => ({ name: categoryDisplayLabel(v), key: "categories" as const, value: v })),
    ...currentSubs.map((v) => ({
      name: (() => {
        try {
          return JSON.parse(v)[1];
        } catch {
          return v;
        }
      })(),
      key: "subcategories" as const,
      value: v,
    })),
    ...currentBrands.map((v) => ({ name: v, key: "brands" as const, value: v })),
  ];

  const removeTag = (tag: (typeof tags)[number]) => {
    const source =
      tag.key === "subcategories"
        ? currentSubs
        : tag.key === "brands"
          ? currentBrands
          : categories;
    const next = source.filter((x) => x !== tag.value);
    update({
      [tag.key]: next.length ? JSON.stringify(next) : null,
      subcategory: tag.key === "subcategories" ? null : params.get("subcategory"),
      brand: tag.key === "brands" ? null : params.get("brand"),
    });
  };

  const filteredBrands = catalog.filterOptions.brands.filter((x) =>
    x.toLowerCase().includes(brandQuery.trim().toLowerCase()),
  );

  return (
    <div className={styles.page}>
      <RestoreProductReturn />
      <div className={styles.top}>
        <h1>{title}</h1>
      </div>

      <div className={styles.toolbar}>
        <form
          className={styles.search}
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            update({ search: search.trim() || null });
          }}
        >
          <button type="submit" aria-label="Search products">
            <Search size={16} strokeWidth={1.5} aria-hidden="true" />
          </button>
          <input
            aria-label="Search products"
            placeholder="Search products or references..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {search && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => {
                setSearch("");
                update({ search: null });
              }}
            >
              <X size={15} strokeWidth={1.5} aria-hidden="true" />
            </button>
          )}
        </form>

        <div className={styles.controls}>
          {(["category", "brand"] as Panel[]).map((p) => {
            const count = p === "category" ? categoryCount : brandCount;
            const text = `${p[0].toUpperCase() + p.slice(1)}${count > 0 ? ` (${count})` : ""}`;
            return (
              <button
                key={p}
                type="button"
                aria-expanded={panel === p}
                className={count > 0 ? styles.controlActive : undefined}
                onClick={() => openPanel(p)}
              >
                <span>{text}</span>
                <ChevronDown size={15} strokeWidth={1.5} aria-hidden="true" />
              </button>
            );
          })}
        </div>
        <div className={styles.resultsRow}>
          <span className={styles.count}>
            {catalog.total.toLocaleString()} {catalog.total === 1 ? "product" : "products"}
          </span>

          <div className={styles.sort} ref={sortRef}>
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={sortOpen}
              onClick={() => {
                if (!sortOpen) window.dispatchEvent(new Event("linmuse-filter-open"));
                setSortOpen((v) => !v);
              }}
            >
              <span>{sort === "oldest" ? "Oldest" : "Newest"}</span>
              <ChevronDown
                size={14}
                strokeWidth={1.5}
                aria-hidden="true"
                className={sortOpen ? styles.expanded : ""}
              />
            </button>

            {sortOpen && (
              <div role="menu" aria-label="Sort products" className={styles.sortMenu}>
                {(["newest", "oldest"] as const).map((v) => (
                  <button
                    key={v}
                    type="button"
                    role="menuitemradio"
                    aria-checked={sort === v}
                    onClick={() => {
                      update({ sort: v === "oldest" ? v : null });
                      setSortOpen(false);
                    }}
                  >
                    <span>{v === "newest" ? "Newest" : "Oldest"}</span>
                    {sort === v && <Check size={13} strokeWidth={1.75} aria-hidden="true" />}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {tags.length > 0 && (
        <div className={styles.tags}>
          {tags.map((t) => (
            <button key={`${t.key}:${t.value}`} type="button" onClick={() => removeTag(t)}>
              <span>{t.name}</span>
              <span aria-hidden="true">×</span>
            </button>
          ))}
          <button
            type="button"
            className={styles.clearAllTag}
            onClick={() =>
              update({
                categories: null,
                subcategories: null,
                brands: null,
                subcategory: null,
                brand: null,
                model: null,
              })
            }
          >
            Clear all
          </button>
        </div>
      )}

      <div className={styles.grid}>
        {catalog.products.map((p) => (
          <HomeProductCard key={p.product_code} product={p} source={`${path}${params.size ? `?${params}` : ""}`} />
        ))}
      </div>

      {!catalog.products.length && (
        <p className={styles.empty}>
          {isFragrances
            ? "Fragrances collection is coming soon."
            : "No products match these filters."}
        </p>
      )}

      {catalog.totalPages > 1 && (
        <nav className={styles.pagination} aria-label="Pagination">
          {catalog.page > 1 && <Link href={href({ page: catalog.page - 1 })}>Previous</Link>}
          <span>
            Page {catalog.page} of {catalog.totalPages}
          </span>
          {catalog.page < catalog.totalPages && (
            <Link href={href({ page: catalog.page + 1 })}>Next</Link>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const data = new FormData(e.currentTarget);
              router.push(
                href({
                  page: Math.min(catalog.totalPages, Math.max(1, Number(data.get("page")) || 1)),
                }),
              );
            }}
          >
            <label>
              Jump to page{" "}
              <input name="page" type="number" min="1" max={catalog.totalPages} />
            </label>
            <button type="submit">Go</button>
          </form>
        </nav>
      )}

      {panel && (
        <div
          className={styles.layer}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setPanel(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={panel[0].toUpperCase() + panel.slice(1)}
            className={styles.panel}
          >
            <div className={styles.panelHead}>
              <strong>{panel[0].toUpperCase() + panel.slice(1)}</strong>
              <button type="button" aria-label="Close filter" onClick={() => setPanel(null)}>
                <X size={20} strokeWidth={1.5} aria-hidden="true" />
              </button>
            </div>

            {panel === "brand" && (
              <div className={styles.brandSearch}>
                <Search size={16} strokeWidth={1.5} aria-hidden="true" />
                <input
                  placeholder="Search brands..."
                  aria-label="Search brands"
                  value={brandQuery}
                  onChange={(e) => setBrandQuery(e.target.value)}
                />
              </div>
            )}

            <div className={styles.options}>
              {panel === "category" && (
                <>
                  <button
                    type="button"
                    className={`${styles.clearChoice} ${draft.length === 0 ? styles.clearChoiceActive : ""}`}
                    onClick={() => setDraft([])}
                  >
                    <span>All {category ? categoryDisplayLabel(category) : "Categories"}</span>
                    {draft.length === 0 && <Check size={15} strokeWidth={1.75} aria-hidden="true" />}
                  </button>

                  {categoryGroups.map(([c, items]) => (
                    <div key={c} className={styles.categoryGroup}>
                      {!category && (
                        <div className={styles.categoryRow}>
                          <CategoryCheckbox
                            name={`Select all ${categoryDisplayLabel(c)}`}
                            checked={draft.includes(`category:${c}`)}
                            mixed={
                              !draft.includes(`category:${c}`) &&
                              items.some((v) => draft.includes(subValue(c, v)))
                            }
                            onChange={() => toggleParent(c)}
                          />
                          <button
                            type="button"
                            aria-expanded={items.length ? expanded.includes(c) : undefined}
                            onClick={() =>
                              items.length &&
                              setExpanded((d) =>
                                d.includes(c) ? d.filter((x) => x !== c) : [...d, c],
                              )
                            }
                          >
                            <span>{categoryDisplayLabel(c)}</span>
                            {items.length > 0 && (
                              <ChevronDown
                                size={16}
                                strokeWidth={1.5}
                                aria-hidden="true"
                                className={expanded.includes(c) ? styles.expanded : ""}
                              />
                            )}
                          </button>
                        </div>
                      )}

                      {(category || expanded.includes(c)) &&
                        items.map((v) => {
                          const value = subValue(c, v);
                          return (
                            <label key={value} className={!category ? styles.child : undefined}>
                              <input
                                type="checkbox"
                                checked={draft.includes(`category:${c}`) || draft.includes(value)}
                                onChange={() => toggleSub(c, v, items)}
                              />
                              <span>{v}</span>
                            </label>
                          );
                        })}
                    </div>
                  ))}

                  {!category && (
                    <div className={styles.comingSoonRow} aria-disabled="true">
                      <span>Fragrances</span>
                      <span className={styles.comingSoonTag}>Coming Soon</span>
                    </div>
                  )}
                </>
              )}

              {panel === "brand" &&
                (filteredBrands.length > 0 ? (
                  filteredBrands.map((v) => (
                    <label key={v}>
                      <input
                        type="checkbox"
                        checked={draft.includes(v)}
                        onChange={() => toggleBrand(v)}
                      />
                      <span>{v}</span>
                    </label>
                  ))
                ) : (
                  <p className={styles.emptyOptions}>No brands match your search.</p>
                ))}
            </div>

            <div className={styles.panelActions}>
              <button type="button" onClick={() => setDraft([])}>
                Reset
              </button>
              <button type="button" onClick={saveDraft}>
                Apply
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
