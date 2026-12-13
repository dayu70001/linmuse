"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useSyncExternalStore, type ComponentProps, type ReactNode } from "react";
import { SELECTION_TOKEN } from "@/lib/selectionContract";

const returnStorageKey = "linmuse:product-return";
const selectionSourceKey = "linmuse:selection-source";
const noopSubscribe = () => () => {};

function readSelectionSourceSnapshot() {
  try {
    return selectionSource(sessionStorage.getItem(selectionSourceKey) || "");
  } catch {
    return "/catalog";
  }
}

function selectionSource(value: string) {
  if (value.length > 8192) return "/catalog";
  const path = value.split("?")[0];
  return ["/", "/catalog", "/new-arrivals"].includes(path) || /^\/catalog\/[a-z\d-]+$/i.test(path) ? value : "/catalog";
}

export function SelectionPageLink(props: Omit<ComponentProps<typeof Link>, "href" | "onNavigate">) {
  return <Link {...props} href="/my-selection" onNavigate={() => {
    if (location.pathname === "/my-selection") return;
    // Keep shared tokens out of the browsing source retained for this page.
    const current = `${location.pathname}${location.pathname.startsWith("/catalog/") ? "" : location.search}`;
    try { sessionStorage.setItem(selectionSourceKey, selectionSource(current)); } catch {}
  }} />;
}

export function ContinueExploring({ className }: { className: string }) {
  const href = useSyncExternalStore(noopSubscribe, readSelectionSourceSnapshot, () => "/catalog");
  return <Link href={href} prefetch={false} className={className}><ArrowLeft size={15} strokeWidth={1.5} aria-hidden="true" /><span>Continue Exploring</span></Link>;
}

function sourceHref(value: string | null) {
  if (!value || value.length > 8192) return null;
  const href = value.split("#")[0];
  const path = href.split("?")[0];
  if (["/catalog", "/new-arrivals", "/my-selection"].includes(path)) return href;
  return path.startsWith("/selection/s/") && SELECTION_TOKEN.test(path.slice(13)) ? href : null;
}

export function ProductLink({ href, source, children, className }: {
  href: string; source?: string; children: ReactNode; className?: string;
}) {
  const from = sourceHref(source || null);
  return (
    <Link className={className} href={from ? `${href}?${new URLSearchParams({ from })}` : href}
      prefetch={false}
      onNavigate={() => {
        if (!from) return;
        try { sessionStorage.setItem(returnStorageKey, JSON.stringify({ from, top: window.scrollY })); } catch {}
      }}>
      {children}
    </Link>
  );
}

function ProductBackLinkInner({ className }: { className: string }) {
  const from = sourceHref(useSearchParams().get("from"));
  const label = from === "/my-selection" ? "My Selection" : from?.startsWith("/selection/s/") ? "Shared Selection" : "Catalogue";
  return (
    <Link href={from || "/catalog"} prefetch={false} className={className} onNavigate={() => {
      if (!from) return;
      try {
        const position = JSON.parse(sessionStorage.getItem(returnStorageKey) || "null");
        if (position?.from === from) sessionStorage.setItem(returnStorageKey, JSON.stringify({ ...position, pending: true }));
      } catch {}
    }}>
      <ArrowLeft size={15} strokeWidth={1.5} aria-hidden="true" /><span>Back to {label}</span>
    </Link>
  );
}

export function ProductBackLink({ className }: { className: string }) {
  return (
    <Suspense fallback={<Link href="/catalog" prefetch={false} className={className}><ArrowLeft size={15} strokeWidth={1.5} aria-hidden="true" /><span>Back to Catalogue</span></Link>}>
      <ProductBackLinkInner className={className} />
    </Suspense>
  );
}

function RestoreProductReturnInner() {
  const path = usePathname();
  const params = useSearchParams().toString();
  useEffect(() => {
    let frame = 0;
    try {
      const position = JSON.parse(sessionStorage.getItem(returnStorageKey) || "null");
      if (!position?.pending || position.from !== `${path}${params ? `?${params}` : ""}`) return;
      if (!Number.isFinite(position.top)) return;
      frame = requestAnimationFrame(() => {
        try { sessionStorage.removeItem(returnStorageKey); }
        finally { window.scrollTo({ top: position.top, behavior: "instant" }); }
      });
    } catch {}
    return () => cancelAnimationFrame(frame);
  }, [path, params]);
  return null;
}

export function RestoreProductReturn() {
  return (
    <Suspense fallback={null}>
      <RestoreProductReturnInner />
    </Suspense>
  );
}
