"use client";

import Script from "next/script";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect } from "react";
import { GA_MEASUREMENT_ID, useCookieConsent } from "@/lib/cookieConsent";

function GoogleAnalyticsInner() {
  const pathname = usePathname();
  const params = useSearchParams().toString();
  const consent = useCookieConsent();
  const isPrivate =
    pathname === "/my-selection" ||
    pathname.startsWith("/selection/s/") ||
    new URLSearchParams(params).get("from")?.startsWith("/selection/s/");
  const allowAnalytics = consent === "accepted" && !isPrivate;

  useEffect(() => {
    (window as unknown as Record<string, unknown>)[`ga-disable-${GA_MEASUREMENT_ID}`] = !allowAnalytics;
  }, [allowAnalytics]);

  if (!allowAnalytics) return null;
  return (
    <>
      <Script
        src={`https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}`}
        strategy="afterInteractive"
      />
      <Script id="google-analytics" strategy="afterInteractive">
        {`
          window.dataLayer = window.dataLayer || [];
          function gtag(){window.dataLayer.push(arguments);}
          gtag('js', new Date());
          {
            const previous = document.referrer ? new URL(document.referrer) : null;
            const privateReferrer = previous && (previous.pathname.startsWith('/selection/s/') || previous.searchParams.get('from')?.startsWith('/selection/s/'));
            gtag('config', '${GA_MEASUREMENT_ID}', privateReferrer ? { page_referrer: previous.origin } : {});
          }
        `}
      </Script>
    </>
  );
}

export default function GoogleAnalytics() {
  return (
    <Suspense fallback={null}>
      <GoogleAnalyticsInner />
    </Suspense>
  );
}
