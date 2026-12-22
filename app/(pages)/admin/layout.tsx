import type { Metadata } from "next";
import { notFound } from "next/navigation";

export const metadata: Metadata = {
  robots: {
    index: false,
    follow: false,
  },
};

// Legacy Supabase admin routes have been retired (AUD-04 / AUD-22).
export default function AdminLayout() {
  notFound();
}
