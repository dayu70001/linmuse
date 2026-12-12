"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";

export function SiteFooter({ children }: { children: ReactNode }) {
  const path = usePathname();
  if (path === "/admin" || path.startsWith("/admin/") || path === "/homepage-admin" || path.startsWith("/homepage-admin/")) return null;
  return children;
}
