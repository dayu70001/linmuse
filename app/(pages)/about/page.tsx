import Link from "next/link";
import { InformationPage, informationMetadata } from "@/components/InformationPage";
import styles from "@/components/InformationPage.module.css";

const intro = "LINMUSE is an independent fashion and lifestyle showroom presenting clothing, shoes, bags, watches and accessories in one visual catalogue.";
export const metadata = informationMetadata("/about", "About LINMUSE", intro);

export default function AboutPage() {
  return <InformationPage title="About LINMUSE" intro={intro}>
    <section className={styles.section}>
      <h2>Explore the catalogue</h2>
      <p>Browse by category or brand, search by product name or reference, and open any item to view its imagery and product details.</p>
    </section>
    <section className={styles.section}>
      <h2>Save and share your selection</h2>
      <p>Use My Selection to keep track of items you wish to revisit. When you are ready, you can generate a single share link valid for 24 hours without creating an account.</p>
      <p>For questions about LINMUSE or items in the catalogue, please email <a href="mailto:support@linmuse.com">support@linmuse.com</a> or visit <Link href="/contact">Contact Us</Link>.</p>
      <Link className={styles.primary} href="/catalog" prefetch={false}>Browse Catalogue</Link>
    </section>
  </InformationPage>;
}
