import type { Metadata } from "next";
import { SectionHeading } from "@/components/SectionHeading";
import { buildCanonical, SITE_NAME } from "@/lib/seo";
import Link from "next/link";

const title = "Wholesale Guide | LINMUSE";
const description =
  "Learn how to order from LINMUSE for retail and wholesale, including product codes, order checks and delivery information.";
const canonical = buildCanonical("/wholesale-guide");

export const metadata: Metadata = {
  title,
  description,
  alternates: {
    canonical,
  },
  openGraph: {
    title,
    description,
    url: canonical,
    siteName: SITE_NAME,
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title,
    description,
  },
  robots: {
    index: true,
    follow: true,
  },
};

const guideSections = [
  ["Retail Orders", "Browse products, save the product ID or screenshot, and prepare size, color, quantity, and destination details."],
  ["Wholesale Orders", "Save product IDs, quantities, size range, and destination country for quotation support."],
  ["Orders from 1 Piece", "Retail and small orders can start from 1 piece. Larger reseller and boutique orders are also supported."],
  ["Delivery Time", "Most orders are delivered within 7-12 business days after confirmation, depending on product type, quantity, and destination."],
  ["Payment & Shipping", "Payment and shipping options are confirmed after product availability and destination details are reviewed."],
  ["Product ID Process", "Save clear product IDs, quantities, sizes, colors, and destination details, then send them to your assigned sales contact for availability and next steps."],
];

export default function WholesaleGuidePage() {
  return (
    <main className="bg-white">
      <section className="section-pad">
        <div className="container-page">
          <SectionHeading
            eyebrow="Retail & wholesale guide"
            title="Retail & Wholesale Guide"
            text="A concise process for individual buyers, resellers, boutiques, and online sellers."
          />
          <div className="mt-8 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {guideSections.map(([title, text], index) => (
              <article className="card p-6" key={title}>
                <span className="text-xs font-bold uppercase tracking-[0.18em] text-gold">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <h2 className="mt-3 font-serif text-2xl text-ink">{title}</h2>
                <p className="mt-3 text-sm leading-6 text-muted">{text}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="bg-paper py-10 sm:py-14">
        <div className="container-page text-center">
          <h2 className="font-serif text-3xl leading-tight text-ink sm:text-4xl">
            Ready to prepare an order?
          </h2>
          <p className="mx-auto mt-4 max-w-2xl text-sm leading-6 text-muted">
            Browse the catalog, save product IDs or screenshots, and prepare quantity, size, color, and destination
            details before sending them to your assigned sales contact.
          </p>
          <div className="mt-7 flex flex-col justify-center gap-3 sm:flex-row">
            <Link className="btn-primary w-full sm:w-auto" href="/catalog" prefetch={false}>
              Shop Catalog
            </Link>
            <Link className="btn-secondary w-full sm:w-auto" href="/new-arrivals" prefetch={false}>
              View New Arrivals
            </Link>
          </div>
        </div>
      </section>
    </main>
  );
}
