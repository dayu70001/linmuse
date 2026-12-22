"use client";

import Link from "next/link";
import { Search, X } from "lucide-react";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";

import HomeMobileMenu from "./HomeMobileMenu";
import { HomeSearchForm } from "./HomeSearchForm";
import { SelectionHeaderLink } from "@/components/SelectionControls";
import styles from "./Home.module.css";

const NAV_ITEMS = [
  { href: "/new-arrivals", label: "New Arrivals" },
  { href: "/catalog", label: "Catalogue" },
  { href: "/catalog?category=Clothing", label: "Clothing" },
  { href: "/catalog?category=Shoes", label: "Shoes" },
  { href: "/catalog?category=Bags", label: "Bags" },
  { href: "/catalog?category=Watches", label: "Watches" },
  { href: "/catalog?category=Accessories", label: "Accessories" },
  { href: "/catalog?category=Fragrances", label: "Fragrances" },
];

function HeaderRouteWatcher({ onChange }: { onChange: () => void }) {
  const pathname = usePathname();
  const searchParams = useSearchParams().toString();
  const routeKey = `${pathname}?${searchParams}`;
  const prevRef = useRef(routeKey);
  useEffect(() => {
    if (prevRef.current !== routeKey) {
      prevRef.current = routeKey;
      onChange();
    }
  }, [routeKey, onChange]);
  return null;
}

export function HomeHeader() {
  const [searchOpen, setSearchOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const toolsRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const lastTriggerRef = useRef<HTMLButtonElement | null>(null);

  const closeAll = useCallback(() => {
    setSearchOpen(false);
    setMenuOpen(false);
  }, []);

  useEffect(() => {
    const close = () => { setSearchOpen(false); setMenuOpen(false); };
    window.addEventListener("linmuse-filter-open", close);
    return () => window.removeEventListener("linmuse-filter-open", close);
  }, []);

  useEffect(() => {
    if (!searchOpen) return;

    function handlePointerDown(event: PointerEvent) {
      const target = event.target as Node;
      if (panelRef.current?.contains(target) || toolsRef.current?.contains(target)) return;
      setSearchOpen(false);
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      setSearchOpen(false);
      lastTriggerRef.current?.focus();
    }

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [searchOpen]);

  function toggleSearch(event: React.MouseEvent<HTMLButtonElement>) {
    window.dispatchEvent(new Event("linmuse-header-open"));
    lastTriggerRef.current = event.currentTarget;
    setMenuOpen(false);
    setSearchOpen((open) => !open);
  }

  function closeSearch(restoreFocus = false) {
    setSearchOpen(false);
    if (restoreFocus) lastTriggerRef.current?.focus();
  }

  return (
    <header className={styles.header}>
      <Suspense fallback={null}>
        <HeaderRouteWatcher onChange={closeAll} />
      </Suspense>
      <div className={`${styles.shell} ${styles.headerRow}`}>
        <Link
          href="/"
          prefetch={false}
          aria-label="LINMUSE home"
          className={`${styles.logo} text-[18px] font-medium tracking-[0.3em] lg:text-[22px]`}
        >
          LINMUSE
        </Link>

        <nav aria-label="Primary navigation" className={styles.desktopNav}>
          {NAV_ITEMS.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              prefetch={false}
              className="font-medium underline-offset-4 hover:underline"
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className={styles.headerTools} ref={toolsRef}>
          <button
            aria-controls={searchOpen ? "site-header-search" : undefined}
            aria-expanded={searchOpen}
            className={styles.desktopSearch}
            onClick={toggleSearch}
            type="button"
          >
            <Search size={15} strokeWidth={1.5} aria-hidden="true" />
            Search
          </button>
          <button
            aria-controls={searchOpen ? "site-header-search" : undefined}
            aria-expanded={searchOpen}
            aria-label={searchOpen ? "Close search" : "Open search"}
            className={styles.mobileSearchButton}
            onClick={toggleSearch}
            type="button"
          >
            <Search size={18} strokeWidth={1.5} aria-hidden="true" />
          </button>
          <SelectionHeaderLink onClick={() => {
            setSearchOpen(false);
            setMenuOpen(false);
            window.dispatchEvent(new Event("linmuse-header-open"));
          }} />
          <HomeMobileMenu
            open={menuOpen}
            onClose={() => setMenuOpen(false)}
            onToggle={() => {
              if (!menuOpen) window.dispatchEvent(new Event("linmuse-header-open"));
              setSearchOpen(false);
              setMenuOpen((open) => !open);
            }}
          />
        </div>
      </div>

      {searchOpen ? (
        <div className={styles.searchPanel} id="site-header-search" ref={panelRef}>
          <div className={`${styles.shell} ${styles.searchPanelRow}`}>
            <HomeSearchForm autoFocus onSubmitted={() => closeSearch()} variant="header" />
            <button
              aria-label="Close search panel"
              className={styles.panelClose}
              onClick={() => closeSearch(true)}
              type="button"
            >
              <X size={18} strokeWidth={1.5} aria-hidden="true" />
            </button>
          </div>
        </div>
      ) : null}

    </header>
  );
}
