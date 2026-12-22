"use client";

import Link from "next/link";

export default function NewArrivalsError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="mx-auto flex min-h-[60vh] max-w-xl flex-col items-center justify-center px-6 py-20 text-center">
      <p className="text-xs uppercase tracking-[0.2em] text-[#7a6b5d]">Temporary Notice</p>
      <h1 className="mt-3 font-serif text-3xl text-[#2f241c]">New Arrivals temporarily unavailable</h1>
      <p className="mt-4 text-sm leading-6 text-[#6b5d52]">
        We are experiencing a brief catalogue service interruption. Please try again in a moment or browse the full catalogue.
      </p>
      <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={() => reset()}
          className="inline-flex min-h-11 items-center justify-center border border-[#3d2b1f] bg-[#3d2b1f] px-6 text-sm font-medium text-[#faf8f5] transition hover:opacity-90"
        >
          Try Again
        </button>
        <Link
          href="/catalog"
          prefetch={false}
          className="inline-flex min-h-11 items-center justify-center border border-[#d6cec4] bg-[#faf8f5] px-6 text-sm font-medium text-[#3d2b1f] transition hover:border-[#3d2b1f]"
        >
          Browse Catalogue
        </Link>
      </div>
    </main>
  );
}
