import type { Metadata } from "next";
import type { ReactNode } from "react";
import { buildCanonical } from "@/lib/seo";
import home from "./home/Home.module.css";
import styles from "./InformationPage.module.css";

export function informationMetadata(path: string, title: string, description: string, draft = false): Metadata {
  return {
    title: `${title} | LINMUSE`,
    description,
    alternates: { canonical: buildCanonical(path) },
    ...(draft && { robots: { index: false, follow: true } }),
  };
}

export function InformationPage({ title, intro, children }: { title: string; intro?: string; children: ReactNode }) {
  return <main className={`${home.home} ${styles.page}`}>
    <div className={`${home.shell} ${styles.content}`}>
      <h1>{title}</h1>
      {intro && <p className={styles.intro}>{intro}</p>}
      {children}
    </div>
  </main>;
}
