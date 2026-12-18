"use client";

import Link from "next/link";
import { Check, ChevronDown, ChevronLeft, ChevronRight, Minus, Search, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { lockBodyScroll } from "@/lib/scrollLock";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { HomeProductCard } from "@/components/home/HomeProductCard";
import { RestoreProductReturn } from "./ProductNavigation";
import type { CatalogProductsResult } from "@/lib/products";
import {
  getTaxonomyNode,
  resolveLegacyCategoryToL1Id,
  resolveLegacySubcategoryToTaxonomyIds,
  TAXONOMY_L1_TO_DISPLAY_NAME,
  type TaxonomyTreeItem,
} from "@/lib/taxonomyV1";
import styles from "./CatalogGrid.module.css";

type Panel = "category" | "type" | "brand";

const parseList = (s: string | null): string[] => {
  try {
    const v = JSON.parse(s || "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.length > 0) : [];
  } catch {
    return [];
  }
};

function categoryDisplayLabel(s: string) {
  const l1 = resolveLegacyCategoryToL1Id(s);
  return l1 ? TAXONOMY_L1_TO_DISPLAY_NAME[l1] : s;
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
  const [drillL2Id, setDrillL2Id] = useState<string | null>(null);
  const [brandQuery, setBrandQuery] = useState("");
  const [search, setSearch] = useState(catalog.filters.search);
  const [prevFilterSearch, setPrevFilterSearch] = useState(catalog.filters.search);
  const [prevParamsKey, setPrevParamsKey] = useState(params.toString());
  const [sortOpen, setSortOpen] = useState(false);
  const sortRef = useRef<HTMLDivElement>(null);
  const [jumpOpen, setJumpOpen] = useState(false);
  const [activePageRange, setActivePageRange] = useState(0);
  const jumpRef = useRef<HTMLElement>(null);

  const f = catalog.filters;
  const paramsKey = params.toString();
  if (prevFilterSearch !== f.search) {
    setPrevFilterSearch(f.search);
    setSearch(f.search);
  }
  if (prevParamsKey !== paramsKey) {
    setPrevParamsKey(paramsKey);
    setPanel(null);
    setDrillL2Id(null);
    setSortOpen(false);
    setJumpOpen(false);
  }

  const category = f.category === "All" ? "" : f.category;
  const scopeL1Id = resolveLegacyCategoryToL1Id(category);
  const isFragrances = scopeL1Id === "fragrances";
  const isScoped = Boolean(scopeL1Id);

  const taxonomyTree = useMemo(() => catalog.taxonomyTree || [], [catalog.taxonomyTree]);

  // Flat lookup of live tree nodes
  const treeNodeById = useMemo(() => {
    const map = new Map<string, TaxonomyTreeItem>();
    function walk(nodes: TaxonomyTreeItem[]) {
      for (const n of nodes) {
        map.set(n.id, n);
        if (n.children.length > 0) walk(n.children);
      }
    }
    walk(taxonomyTree);
    return map;
  }, [taxonomyTree]);

  // On scoped L1 pages, top-level categories in Category panel are L2 nodes.
  // On unscoped pages (Catalogue / New Arrivals), top-level categories are L1 nodes.
  const categoryOptions: TaxonomyTreeItem[] = useMemo(() => {
    if (isFragrances) return [];
    if (isScoped) return taxonomyTree[0]?.children || [];
    return taxonomyTree;
  }, [isFragrances, isScoped, taxonomyTree]);

  // Catalogue and New Arrivals both have 3 filter boxes (Category | Type | Brand).
  // All dedicated category pages use 2 filter boxes (Category | Brand).
  const showTypeControl = !isScoped;

  // Parse active effective taxonomy IDs from canonical `?taxonomy=` + legacy params.
  const currentTaxonomyIds = useMemo(() => {
    const out = new Set<string>();
    for (const id of parseList(params.get("taxonomy"))) {
      if (getTaxonomyNode(id)) out.add(id);
    }
    for (const cat of parseList(params.get("categories"))) {
      const l1 = resolveLegacyCategoryToL1Id(cat);
      if (l1) out.add(l1);
    }
    for (const raw of parseList(params.get("subcategories"))) {
      try {
        const pair = JSON.parse(raw);
        if (Array.isArray(pair) && pair.length === 2 && typeof pair[0] === "string" && typeof pair[1] === "string") {
          for (const id of resolveLegacySubcategoryToTaxonomyIds(pair[0], pair[1])) out.add(id);
        }
      } catch {
        // ignore malformed legacy value
      }
    }
    if (out.size === 0 && f.subcategory) {
      for (const id of resolveLegacySubcategoryToTaxonomyIds(category, f.subcategory)) out.add(id);
    }
    return [...out];
  }, [params, f.subcategory, category]);

  // Derive selected Category IDs (L1 when unscoped; L2 when scoped) and Type IDs (L2/L3 when unscoped; L3 when scoped)
  const selectedCategoryIds = useMemo(() => {
    const set = new Set<string>();
    for (const id of currentTaxonomyIds) {
      const node = getTaxonomyNode(id);
      if (!node) continue;
      if (!isScoped) {
        set.add(node.l1Id);
      } else if (node.l2Id) {
        set.add(node.l2Id);
      }
    }
    return [...set];
  }, [currentTaxonomyIds, isScoped]);

  const selectedTypeIds = useMemo(() => {
    return currentTaxonomyIds.filter((id) => {
      const node = getTaxonomyNode(id);
      if (!node) return false;
      return isScoped ? node.level === 3 : node.level >= 2;
    });
  }, [currentTaxonomyIds, isScoped]);

  // Determine whether Type control is enabled (e.g. disabled on Bags when only terminal L2 Backpacks/Briefcases selected)
  const availableTypeL2Groups = useMemo(() => {
    if (!showTypeControl) return [] as Array<{ header: string | null; l2Nodes: TaxonomyTreeItem[] }>;
    if (!isScoped) {
      const activeL1s = selectedCategoryIds.length > 0
        ? taxonomyTree.filter((l1) => selectedCategoryIds.includes(l1.id))
        : taxonomyTree;
      return activeL1s
        .filter((l1) => l1.children.length > 0)
        .map((l1) => ({
          header: activeL1s.length > 1 || selectedCategoryIds.length === 0 ? l1.name : null,
          l2Nodes: l1.children,
        }));
    }
    // Scoped L1 page (Clothing, Shoes, Bags, Accessories)
    const activeL2s = selectedCategoryIds.length > 0
      ? categoryOptions.filter((l2) => selectedCategoryIds.includes(l2.id))
      : categoryOptions;
    const withL3 = activeL2s.filter((l2) => l2.children.length > 0);
    if (withL3.length === 0) return [];
    return [{ header: null, l2Nodes: withL3 }];
  }, [showTypeControl, isScoped, selectedCategoryIds, taxonomyTree, categoryOptions]);

  const typeDisabled = showTypeControl && availableTypeL2Groups.length === 0;

  const brands = parseList(params.get("brands"));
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
      setDrillL2Id(null);
      setSortOpen(false);
      setJumpOpen(false);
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
    if (!jumpOpen) return;
    const close = (e: PointerEvent) => {
      if (!jumpRef.current?.contains(e.target as Node)) {
        setJumpOpen(false);
      }
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setJumpOpen(false);
      }
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", key);
    };
  }, [jumpOpen]);

  const PAGE_RANGE_SIZE = 24;
  const pageRanges = useMemo(() => {
    const out: Array<{ start: number; end: number }> = [];
    for (let start = 1; start <= catalog.totalPages; start += PAGE_RANGE_SIZE) {
      out.push({ start, end: Math.min(catalog.totalPages, start + PAGE_RANGE_SIZE - 1) });
    }
    return out;
  }, [catalog.totalPages]);

  const safeRangeIdx = Math.min(activePageRange, Math.max(0, pageRanges.length - 1));
  const currentRange = pageRanges[safeRangeIdx] || { start: 1, end: catalog.totalPages };
  const visiblePageNumbers = useMemo(() => {
    const nums: number[] = [];
    for (let n = currentRange.start; n <= currentRange.end; n++) nums.push(n);
    return nums;
  }, [currentRange.start, currentRange.end]);

  useEffect(() => {
    if (!panel) return;
    const release = lockBodyScroll();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setPanel(null);
        setDrillL2Id(null);
      }
    };
    document.addEventListener("keydown", key);
    return () => {
      release();
      document.removeEventListener("keydown", key);
    };
  }, [panel]);

  const openPanel = (p: Panel) => {
    if (p === "type" && typeDisabled) return;
    window.dispatchEvent(new Event("linmuse-filter-open"));
    if (p === "category") {
      setDraft(showTypeControl ? [...selectedCategoryIds] : [...currentTaxonomyIds]);
    } else if (p === "type") {
      setDraft([...selectedTypeIds]);
    } else {
      setDraft([...currentBrands]);
    }
    setDrillL2Id(null);
    setSortOpen(false);
    setBrandQuery("");
    setPanel(p);
  };

  const toggleDraftItem = (id: string) =>
    setDraft((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  // Grouped tree selection helpers for 2-box Category panels (Scoped category pages)
  const isL2Full = (l2: TaxonomyTreeItem): boolean => {
    if (draft.includes(l2.id)) return true;
    return l2.children.length > 0 && l2.children.every((c) => draft.includes(c.id));
  };

  const isL2Partial = (l2: TaxonomyTreeItem): boolean => {
    if (isL2Full(l2)) return false;
    return l2.children.some((c) => draft.includes(c.id));
  };

  const toggleGroupedL2 = (l2: TaxonomyTreeItem) => {
    const childIds = new Set(l2.children.map((c) => c.id));
    setDraft((prev) => {
      const full =
        prev.includes(l2.id) ||
        (l2.children.length > 0 && l2.children.every((c) => prev.includes(c.id)));
      const cleaned = prev.filter((x) => x !== l2.id && !childIds.has(x));
      return full ? cleaned : [...cleaned, l2.id];
    });
  };

  const toggleGroupedL3 = (l3Id: string, l2: TaxonomyTreeItem) => {
    const childIds = new Set(l2.children.map((c) => c.id));
    setDraft((prev) => {
      let next: string[];
      if (prev.includes(l2.id)) {
        next = [
          ...prev.filter((x) => x !== l2.id),
          ...l2.children.filter((c) => c.id !== l3Id).map((c) => c.id),
        ];
      } else {
        next = prev.includes(l3Id) ? prev.filter((x) => x !== l3Id) : [...prev, l3Id];
      }
      if (l2.children.length > 0 && l2.children.every((c) => next.includes(c.id))) {
        next = [...next.filter((x) => !childIds.has(x)), l2.id];
      }
      return next;
    });
  };

  // Inside Type drill-down for a specific L2 node:
  // Selecting "All <L2>" selects the L2 node and clears its individual L3 children.
  // Selecting an L3 child clears the L2 node (if it was selected) and toggles the L3 child.
  const toggleTypeL2All = (l2: TaxonomyTreeItem) => {
    const childIds = new Set(l2.children.map((c) => c.id));
    setDraft((prev) => {
      if (prev.includes(l2.id)) {
        return prev.filter((x) => x !== l2.id && !childIds.has(x));
      }
      return [...prev.filter((x) => !childIds.has(x)), l2.id];
    });
  };

  const toggleTypeL3 = (l2: TaxonomyTreeItem, l3Id: string) => {
    setDraft((prev) => {
      if (prev.includes(l2.id)) {
        // Switching from whole L2 to all siblings except the clicked L3
        return [
          ...prev.filter((x) => x !== l2.id),
          ...l2.children.filter((c) => c.id !== l3Id).map((c) => c.id),
        ];
      }
      return prev.includes(l3Id) ? prev.filter((x) => x !== l3Id) : [...prev, l3Id];
    });
  };

  // Merge Category + Type selections into canonical effective `taxonomy` IDs:
  // - If a parent Category has selected Type children, use those specific Type IDs.
  // - If a parent Category has NO selected Type children, include the parent Category ID itself (Rule 7).
  // - Any Type belonging to a deselected Category is dropped automatically (Rule 2).
  const buildEffectiveTaxonomy = (catIds: string[], typeIds: string[]): string[] => {
    const validTypes = typeIds.filter((tid) => {
      const node = getTaxonomyNode(tid);
      if (!node) return false;
      if (catIds.length === 0) return true;
      const parentKey = isScoped ? node.l2Id : node.l1Id;
      return Boolean(parentKey && catIds.includes(parentKey));
    });

    const out = new Set<string>(validTypes);
    for (const cid of catIds) {
      const hasChildType = validTypes.some((tid) => {
        const node = getTaxonomyNode(tid);
        if (!node) return false;
        return isScoped ? node.l2Id === cid : node.l1Id === cid;
      });
      if (!hasChildType) out.add(cid);
    }
    return [...out];
  };

  const saveDraft = () => {
    if (panel === "category") {
      const nextTaxonomy = showTypeControl ? buildEffectiveTaxonomy(draft, selectedTypeIds) : draft;
      update({
        taxonomy: nextTaxonomy.length ? JSON.stringify(nextTaxonomy) : null,
        categories: null,
        subcategories: null,
        subcategory: null,
      });
    } else if (panel === "type") {
      // On Catalogue, merge selected Category L1s with selected Type L2/L3s.
      const nextCats = selectedCategoryIds.length > 0 ? selectedCategoryIds : [];
      const nextTaxonomy = buildEffectiveTaxonomy(nextCats, draft);
      update({
        taxonomy: nextTaxonomy.length ? JSON.stringify(nextTaxonomy) : null,
        categories: null,
        subcategories: null,
        subcategory: null,
      });
    } else {
      update({
        brands: draft.length ? JSON.stringify(draft) : null,
        brand: null,
      });
    }
    setPanel(null);
    setDrillL2Id(null);
  };

  const categoryCount = showTypeControl ? selectedCategoryIds.length : currentTaxonomyIds.length;
  const typeCount = selectedTypeIds.length;
  const brandCount = currentBrands.length;

  const tags = [
    ...currentTaxonomyIds.map((id) => ({
      name: getTaxonomyNode(id)?.name || id,
      key: "taxonomy" as const,
      value: id,
    })),
    ...currentBrands.map((v) => ({ name: v, key: "brands" as const, value: v })),
  ];

  const removeTag = (tag: (typeof tags)[number]) => {
    if (tag.key === "taxonomy") {
      const next = currentTaxonomyIds.filter((x) => x !== tag.value);
      update({
        taxonomy: next.length ? JSON.stringify(next) : null,
        categories: null,
        subcategories: null,
        subcategory: null,
      });
      return;
    }
    const next = currentBrands.filter((x) => x !== tag.value);
    update({
      brands: next.length ? JSON.stringify(next) : null,
      brand: null,
    });
  };

  const filteredBrands = catalog.filterOptions.brands.filter((x) =>
    x.toLowerCase().includes(brandQuery.trim().toLowerCase()),
  );

  // Count selected draft items inside a given L2 node (for subtle count badge on drill-down rows)
  const countSelectedInL2 = (l2: TaxonomyTreeItem): number => {
    if (draft.includes(l2.id)) return l2.children.length || 1;
    return l2.children.filter((c) => draft.includes(c.id)).length;
  };

  const activeDrillL2 = drillL2Id ? treeNodeById.get(drillL2Id) || null : null;

  // On scoped L1 pages where Category (L2) IS selected, Type shows L3 options directly (no extra drill-down step).
  const showDirectL3InType = isScoped && selectedCategoryIds.length > 0;

  const panelSelectedCount =
    panel === "type" && activeDrillL2
      ? countSelectedInL2(activeDrillL2)
      : draft.length;

  const panelBaseTitle =
    panel === "category"
      ? "Category"
      : panel === "type"
        ? activeDrillL2
          ? activeDrillL2.name
          : "Type"
        : "Brand";

  const panelTitle =
    panelSelectedCount > 0 ? `${panelBaseTitle} (${panelSelectedCount})` : panelBaseTitle;

  const controlsList: Panel[] = showTypeControl ? ["category", "type", "brand"] : ["category", "brand"];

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

        <div className={`${styles.controls} ${showTypeControl ? styles.controlsThree : styles.controlsTwo}`}>
          {controlsList.map((p) => {
            const count = p === "category" ? categoryCount : p === "type" ? typeCount : brandCount;
            const disabled = p === "type" && typeDisabled;
            const label = p[0].toUpperCase() + p.slice(1);
            const text = `${label}${count > 0 && !disabled ? ` (${count})` : ""}`;
            return (
              <button
                key={p}
                type="button"
                disabled={disabled}
                aria-disabled={disabled || undefined}
                aria-expanded={panel === p}
                className={count > 0 && !disabled ? styles.controlActive : undefined}
                onClick={() => openPanel(p)}
              >
                <span className={styles.controlLabel}>{text}</span>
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
                taxonomy: null,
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
        <nav className={styles.paginationWrap} aria-label="Pagination" ref={jumpRef}>
          <div className={styles.pagination}>
            {catalog.page > 1 ? (
              <Link
                href={href({ page: catalog.page - 1 })}
                prefetch={false}
                className={styles.pageBtn}
                aria-label="Previous page"
              >
                <ChevronLeft size={16} strokeWidth={1.6} aria-hidden="true" />
                <span className={styles.pageBtnText}>Previous</span>
              </Link>
            ) : (
              <span
                className={`${styles.pageBtn} ${styles.pageBtnDisabled}`}
                aria-disabled="true"
                aria-label="Previous page"
              >
                <ChevronLeft size={16} strokeWidth={1.6} aria-hidden="true" />
                <span className={styles.pageBtnText}>Previous</span>
              </span>
            )}

            <button
              type="button"
              className={styles.pagePickerTrigger}
              aria-expanded={jumpOpen}
              onClick={() => {
                if (!jumpOpen) {
                  setActivePageRange(Math.floor((catalog.page - 1) / PAGE_RANGE_SIZE));
                }
                setJumpOpen((v) => !v);
              }}
            >
              <span>
                Page {catalog.page} of {catalog.totalPages}
              </span>
              <ChevronDown
                size={13}
                strokeWidth={1.6}
                aria-hidden="true"
                className={jumpOpen ? styles.expanded : ""}
              />
            </button>

            {catalog.page < catalog.totalPages ? (
              <Link
                href={href({ page: catalog.page + 1 })}
                prefetch={false}
                className={styles.pageBtn}
                aria-label="Next page"
              >
                <span className={styles.pageBtnText}>Next</span>
                <ChevronRight size={16} strokeWidth={1.6} aria-hidden="true" />
              </Link>
            ) : (
              <span
                className={`${styles.pageBtn} ${styles.pageBtnDisabled}`}
                aria-disabled="true"
                aria-label="Next page"
              >
                <span className={styles.pageBtnText}>Next</span>
                <ChevronRight size={16} strokeWidth={1.6} aria-hidden="true" />
              </span>
            )}
          </div>

          {jumpOpen && (
            <div className={styles.pageSelectorPanel} role="region" aria-label="Select page">
              <div className={styles.pageSelectorTitle}>Select page</div>

              {pageRanges.length > 1 && (
                <div className={styles.pageRangeList} role="tablist" aria-label="Page ranges">
                  {pageRanges.map((r, idx) => (
                    <button
                      key={r.start}
                      type="button"
                      role="tab"
                      aria-selected={idx === safeRangeIdx}
                      className={`${styles.pageRangeBtn} ${idx === safeRangeIdx ? styles.pageRangeBtnActive : ""}`}
                      onClick={() => setActivePageRange(idx)}
                    >
                      {r.start}–{r.end}
                    </button>
                  ))}
                </div>
              )}

              <div className={styles.pageNumberGrid}>
                {visiblePageNumbers.map((num) => {
                  const isCurrent = num === catalog.page;
                  return (
                    <button
                      key={num}
                      type="button"
                      aria-current={isCurrent ? "page" : undefined}
                      className={`${styles.pageNumBtn} ${isCurrent ? styles.pageNumBtnActive : ""}`}
                      onClick={() => {
                        setJumpOpen(false);
                        if (!isCurrent) {
                          router.push(href({ page: num }));
                        }
                      }}
                    >
                      {num}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </nav>
      )}

      {panel && (
        <div
          className={styles.layer}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) {
              setPanel(null);
              setDrillL2Id(null);
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={panelTitle}
            className={styles.panel}
          >
            <div className={styles.sheetHandle} aria-hidden="true" />
            <div className={styles.panelHead}>
              <div className={styles.panelTitleGroup}>
                {panel === "type" && activeDrillL2 && (
                  <button
                    type="button"
                    className={styles.backButton}
                    aria-label="Back to types"
                    onClick={() => setDrillL2Id(null)}
                  >
                    <ChevronLeft size={18} strokeWidth={1.6} aria-hidden="true" />
                    <span>Back</span>
                  </button>
                )}
                <strong>{panelTitle}</strong>
              </div>
              <button
                type="button"
                className={styles.closeButton}
                aria-label="Close filter"
                onClick={() => {
                  setPanel(null);
                  setDrillL2Id(null);
                }}
              >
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

            <div className={styles.options} role="listbox" aria-multiselectable="true">
              {panel === "category" && (
                <>
                  {showTypeControl ? (
                    /* Catalogue & New Arrivals (3-box mode): L1 categories */
                    <>
                      <button
                        type="button"
                        role="option"
                        aria-selected={draft.length === 0}
                        className={`${styles.optionRow} ${draft.length === 0 ? styles.optionSelected : ""}`}
                        onClick={() => setDraft([])}
                      >
                        <span>{onlyNew ? "All New Arrivals" : "All Categories"}</span>
                        <span className={`${styles.checkBox} ${draft.length === 0 ? styles.checkBoxSelected : ""}`} aria-hidden="true">
                          {draft.length === 0 && <Check size={12} strokeWidth={2.3} />}
                        </span>
                      </button>

                      {categoryOptions.map((item) => {
                        const selected = draft.includes(item.id);
                        return (
                          <button
                            key={item.id}
                            type="button"
                            role="option"
                            aria-selected={selected}
                            className={`${styles.optionRow} ${selected ? styles.optionSelected : ""}`}
                            onClick={() => toggleDraftItem(item.id)}
                          >
                            <span>{item.name}</span>
                            <span className={`${styles.checkBox} ${selected ? styles.checkBoxSelected : ""}`} aria-hidden="true">
                              {selected && <Check size={12} strokeWidth={2.3} />}
                            </span>
                          </button>
                        );
                      })}

                      {!onlyNew && (
                        <div className={styles.comingSoonRow} aria-disabled="true">
                          <span>Fragrances</span>
                          <span className={styles.comingSoonTag}>Coming Soon</span>
                        </div>
                      )}
                    </>
                  ) : isFragrances && categoryOptions.length === 0 ? (
                    <p className={styles.emptyOptions}>Fragrances collection is coming soon.</p>
                  ) : (
                    /* Dedicated category pages (2-box mode): grouped L2 + L3 in ONE panel */
                    <>
                      <button
                        type="button"
                        role="option"
                        aria-selected={draft.length === 0}
                        className={`${styles.optionRow} ${draft.length === 0 ? styles.optionSelected : ""}`}
                        onClick={() => setDraft([])}
                      >
                        <span>All {categoryDisplayLabel(category)}</span>
                        <span className={`${styles.checkBox} ${draft.length === 0 ? styles.checkBoxSelected : ""}`} aria-hidden="true">
                          {draft.length === 0 && <Check size={12} strokeWidth={2.3} />}
                        </span>
                      </button>

                      {categoryOptions.map((l2) => {
                        const full = isL2Full(l2);
                        const partial = isL2Partial(l2);
                        return (
                          <div key={l2.id} className={styles.optionGroup}>
                            <button
                              type="button"
                              role="option"
                              aria-selected={full}
                              className={`${styles.optionRow} ${styles.optionRowL2} ${full ? styles.optionSelected : partial ? styles.optionHasSelection : ""}`}
                              onClick={() => toggleGroupedL2(l2)}
                            >
                              <span>{l2.name}</span>
                              <span
                                className={`${styles.checkBox} ${full ? styles.checkBoxSelected : partial ? styles.checkBoxPartial : ""}`}
                                aria-hidden="true"
                              >
                                {full ? <Check size={12} strokeWidth={2.3} /> : partial ? <Minus size={12} strokeWidth={2.3} /> : null}
                              </span>
                            </button>

                            {l2.children.map((l3) => {
                              const selected = full || draft.includes(l3.id);
                              return (
                                <button
                                  key={l3.id}
                                  type="button"
                                  role="option"
                                  aria-selected={selected}
                                  className={`${styles.optionRow} ${styles.optionRowL3} ${selected ? styles.optionSelected : ""}`}
                                  onClick={() => toggleGroupedL3(l3.id, l2)}
                                >
                                  <span>{l3.name}</span>
                                  <span className={`${styles.checkBox} ${selected ? styles.checkBoxSelected : ""}`} aria-hidden="true">
                                    {selected && <Check size={12} strokeWidth={2.3} />}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        );
                      })}
                    </>
                  )}
                </>
              )}

              {panel === "type" && (
                <>
                  {/* Drill-down Level 2 view (inside Type panel) */}
                  {activeDrillL2 ? (
                    <>
                      <button
                        type="button"
                        role="option"
                        aria-selected={draft.includes(activeDrillL2.id)}
                        className={`${styles.optionRow} ${draft.includes(activeDrillL2.id) ? styles.optionSelected : ""}`}
                        onClick={() => toggleTypeL2All(activeDrillL2)}
                      >
                        <span>All {activeDrillL2.name}</span>
                        <span className={`${styles.checkBox} ${draft.includes(activeDrillL2.id) ? styles.checkBoxSelected : ""}`} aria-hidden="true">
                          {draft.includes(activeDrillL2.id) && <Check size={12} strokeWidth={2.3} />}
                        </span>
                      </button>

                      {activeDrillL2.children.map((l3) => {
                        const selected = draft.includes(activeDrillL2.id) || draft.includes(l3.id);
                        return (
                          <button
                            key={l3.id}
                            type="button"
                            role="option"
                            aria-selected={selected}
                            className={`${styles.optionRow} ${selected ? styles.optionSelected : ""}`}
                            onClick={() => toggleTypeL3(activeDrillL2, l3.id)}
                          >
                            <span>{l3.name}</span>
                            <span className={`${styles.checkBox} ${selected ? styles.checkBoxSelected : ""}`} aria-hidden="true">
                              {selected && <Check size={12} strokeWidth={2.3} />}
                            </span>
                          </button>
                        );
                      })}
                    </>
                  ) : showDirectL3InType ? (
                    /* Scoped L1 page with Category (L2) selected: show L3 items directly */
                    <>
                      <button
                        type="button"
                        role="option"
                        aria-selected={draft.length === 0}
                        className={`${styles.optionRow} ${draft.length === 0 ? styles.optionSelected : ""}`}
                        onClick={() => setDraft([])}
                      >
                        <span>
                          {availableTypeL2Groups[0]?.l2Nodes.length === 1
                            ? `All ${availableTypeL2Groups[0].l2Nodes[0].name}`
                            : "All Types"}
                        </span>
                        <span className={`${styles.checkBox} ${draft.length === 0 ? styles.checkBoxSelected : ""}`} aria-hidden="true">
                          {draft.length === 0 && <Check size={12} strokeWidth={2.3} />}
                        </span>
                      </button>

                      {availableTypeL2Groups[0]?.l2Nodes.map((l2) => (
                        <div key={l2.id} className={styles.optionGroup}>
                          {availableTypeL2Groups[0].l2Nodes.length > 1 && (
                            <div className={styles.groupHeading}>{l2.name}</div>
                          )}
                          {l2.children.map((l3) => {
                            const selected = draft.includes(l3.id);
                            return (
                              <button
                                key={l3.id}
                                type="button"
                                role="option"
                                aria-selected={selected}
                                className={`${styles.optionRow} ${selected ? styles.optionSelected : ""}`}
                                onClick={() => toggleDraftItem(l3.id)}
                              >
                                <span>{l3.name}</span>
                                <span className={`${styles.checkBox} ${selected ? styles.checkBoxSelected : ""}`} aria-hidden="true">
                                  {selected && <Check size={12} strokeWidth={2.3} />}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      ))}
                    </>
                  ) : (
                    /* Root view of Type panel: L2 rows (drill into L3 if children exist, or select directly if terminal L2) */
                    <>
                      <button
                        type="button"
                        role="option"
                        aria-selected={draft.length === 0}
                        className={`${styles.optionRow} ${draft.length === 0 ? styles.optionSelected : ""}`}
                        onClick={() => setDraft([])}
                      >
                        <span>All Types</span>
                        <span className={`${styles.checkBox} ${draft.length === 0 ? styles.checkBoxSelected : ""}`} aria-hidden="true">
                          {draft.length === 0 && <Check size={12} strokeWidth={2.3} />}
                        </span>
                      </button>

                      {availableTypeL2Groups.map((group) => (
                        <div key={group.header || "root"} className={styles.optionGroup}>
                          {group.header && <div className={styles.groupHeading}>{group.header}</div>}
                          {group.l2Nodes.map((l2) => {
                            const hasL3 = l2.children.length > 0;
                            if (!hasL3) {
                              const selected = draft.includes(l2.id);
                              return (
                                <button
                                  key={l2.id}
                                  type="button"
                                  role="option"
                                  aria-selected={selected}
                                  className={`${styles.optionRow} ${selected ? styles.optionSelected : ""}`}
                                  onClick={() => toggleDraftItem(l2.id)}
                                >
                                  <span>{l2.name}</span>
                                  <span className={`${styles.checkBox} ${selected ? styles.checkBoxSelected : ""}`} aria-hidden="true">
                                    {selected && <Check size={12} strokeWidth={2.3} />}
                                  </span>
                                </button>
                              );
                            }
                            const innerCount = countSelectedInL2(l2);
                            const wholeSelected = draft.includes(l2.id);
                            return (
                              <button
                                key={l2.id}
                                type="button"
                                className={`${styles.optionRow} ${innerCount > 0 ? styles.optionHasSelection : ""}`}
                                onClick={() => setDrillL2Id(l2.id)}
                              >
                                <span>{l2.name}</span>
                                <span className={styles.drillMeta}>
                                  {innerCount > 0 && (
                                    <span className={styles.drillBadge}>
                                      {wholeSelected ? "All" : innerCount}
                                    </span>
                                  )}
                                  <ChevronRight size={16} strokeWidth={1.5} aria-hidden="true" />
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      ))}
                    </>
                  )}
                </>
              )}

              {panel === "brand" &&
                (filteredBrands.length > 0 ? (
                  filteredBrands.map((v) => {
                    const selected = draft.includes(v);
                    return (
                      <button
                        key={v}
                        type="button"
                        role="option"
                        aria-selected={selected}
                        className={`${styles.optionRow} ${selected ? styles.optionSelected : ""}`}
                        onClick={() => toggleDraftItem(v)}
                      >
                        <span>{v}</span>
                        <span className={`${styles.checkBox} ${selected ? styles.checkBoxSelected : ""}`} aria-hidden="true">
                          {selected && <Check size={12} strokeWidth={2.3} />}
                        </span>
                      </button>
                    );
                  })
                ) : (
                  <p className={styles.emptyOptions}>No brands match your search.</p>
                ))}
            </div>

            <div className={styles.panelActions}>
              <button
                type="button"
                onClick={() => {
                  if (panel === "type" && activeDrillL2) {
                    const childIds = new Set(activeDrillL2.children.map((c) => c.id));
                    setDraft((prev) => prev.filter((x) => x !== activeDrillL2.id && !childIds.has(x)));
                  } else {
                    setDraft([]);
                  }
                }}
              >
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
