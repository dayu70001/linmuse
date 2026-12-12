import type { Metadata } from "next";
import { notFound } from "next/navigation";

export const metadata: Metadata = {
  title: "Not Found | LINMUSE",
  robots: {
    index: false,
    follow: false,
  },
};

// Public display of historical shipping proof and customer feedback has been disabled.
// Historical images, R2 records, and admin tooling remain preserved.
export default function ShippingProofPage() {
  notFound();
}
