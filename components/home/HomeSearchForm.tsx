"use client";

import { Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import styles from "./Home.module.css";

/** Shared homepage search target. Matches the catalogue's `search` filter (product code or title). */
export function catalogSearchHref(value: string) {
  const query = value.trim();
  if (!query) return "";
  const params = new URLSearchParams({ search: query, page: "1" });
  return `/catalog?${params.toString()}`;
}

export function HomeSearchForm({
  variant,
  autoFocus = false,
  onSubmitted,
}: {
  variant: "header" | "hero";
  autoFocus?: boolean;
  onSubmitted?: () => void;
}) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (autoFocus) inputRef.current?.focus();
  }, [autoFocus]);

  return (
    <form
      className={variant === "hero" ? `${styles.searchForm} ${styles.searchFormHero}` : styles.searchForm}
      onSubmit={(event) => {
        event.preventDefault();
        const href = catalogSearchHref(inputRef.current?.value ?? "");
        if (!href) {
          inputRef.current?.focus();
          return;
        }
        router.push(href);
        onSubmitted?.();
      }}
      role="search"
    >
      <input
        ref={inputRef}
        aria-label="Search products or references"
        autoComplete="off"
        className={styles.searchInput}
        enterKeyHint="search"
        name="search"
        placeholder={variant === "header" ? "Search products..." : "Search products or references..."}
        type="search"
      />
      <button
        aria-label="Search the catalogue"
        className={styles.searchSubmit}
        type="submit"
      >
        <Search size={16} strokeWidth={1.5} aria-hidden="true" />
      </button>
    </form>
  );
}
