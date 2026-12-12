import type { ReactNode } from "react";
import { HomeFooter } from "@/components/home/HomeFooter";
import { SiteFooter } from "@/components/SiteFooter";

export default function PagesLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <>
      {children}
      <SiteFooter><HomeFooter /></SiteFooter>
    </>
  );
}
