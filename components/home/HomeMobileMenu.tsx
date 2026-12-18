"use client";

import Link from "next/link";
import { Menu, X } from "lucide-react";
import { useEffect, useRef } from "react";
import styles from "./Home.module.css";

const NAV_LINKS = [
  { href: "/new-arrivals", label: "New Arrivals" },
  { href: "/catalog", label: "Catalogue" },
  { href: "/catalog?category=Clothing", label: "Clothing" },
  { href: "/catalog?category=Shoes", label: "Shoes" },
  { href: "/catalog?category=Bags", label: "Bags" },
  { href: "/catalog?category=Watches", label: "Watches" },
  { href: "/catalog?category=Accessories", label: "Accessories" },
  { href: "/catalog?category=Fragrances", label: "Fragrances" },
];

export default function HomeMobileMenu({
  open,
  onToggle,
  onClose,
}: {
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const key = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      onClose();
      buttonRef.current?.focus({ preventScroll: true });
    };
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) onClose();
    };
    document.addEventListener("keydown", key);
    document.addEventListener("pointerdown", outside);
    return () => {
      document.removeEventListener("keydown", key);
      document.removeEventListener("pointerdown", outside);
    };
  }, [open, onClose]);
  return (
    <div className={styles.mobileMenu} ref={root}>
      <button
        ref={buttonRef}
        aria-controls={open ? "site-mobile-nav" : undefined}
        aria-expanded={open}
        aria-label={open ? "Close navigation menu" : "Open navigation menu"}
        className={styles.iconButton}
        onClick={onToggle}
        type="button"
      >
        {open ? <X size={20} strokeWidth={1.5} /> : <Menu size={20} strokeWidth={1.5} />}
      </button>

      {open ? (
        <nav
          id="site-mobile-nav"
          aria-label="Mobile navigation"
          className={styles.mobileNav}
        >
          {NAV_LINKS.map((item) => (
            <Link key={item.label} href={item.href} prefetch={false} onClick={onClose}>
              {item.label}
            </Link>
          ))}
        </nav>
      ) : null}
    </div>
  );
}
