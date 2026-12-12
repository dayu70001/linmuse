"use client";

import { usePathname } from "next/navigation";
import { HomeHeader } from "@/components/home/HomeHeader";

// The V2.4 header is the single public header. Admin tooling keeps its own shell.
const ADMIN_PREFIXES = ["/admin", "/homepage-admin"];

export function SiteHeader() {
  const pathname = usePathname();
  if (pathname && ADMIN_PREFIXES.some((prefix) => pathname.startsWith(prefix))) return null;
  return <HomeHeader />;
}
