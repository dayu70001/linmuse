import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import GoogleAnalytics from "@/components/GoogleAnalytics";
import { CookieConsentManager } from "@/components/CookieConsent";
import { SiteHeader } from "@/components/SiteHeader";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL("https://linmuse.com"),
  title: "LINMUSE | Independent Fashion & Lifestyle Showroom",
  description:
    "LINMUSE is an independent fashion and lifestyle showroom presenting clothing, footwear, bags, watches, and accessories in one visual catalogue.",
  openGraph: {
    title: "LINMUSE | Independent Fashion & Lifestyle Showroom",
    description:
      "LINMUSE is an independent fashion and lifestyle showroom presenting clothing, footwear, bags, watches, and accessories in one visual catalogue.",
    url: "https://linmuse.com",
    siteName: "LINMUSE",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "LINMUSE | Independent Fashion & Lifestyle Showroom",
    description:
      "LINMUSE is an independent fashion and lifestyle showroom presenting clothing, footwear, bags, watches, and accessories in one visual catalogue.",
  },
  verification: {
    google: "w_-bXnffBPh3XyPIfTHDXlpCamcQkG3Y4a_Ex1rP3jo",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <html lang="en" data-scroll-behavior="smooth">
      <body>
        <Suspense><GoogleAnalytics /></Suspense>
        <SiteHeader />
        {children}
        <CookieConsentManager />
      </body>
    </html>
  );
}
