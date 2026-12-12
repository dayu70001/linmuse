import Link from "next/link";
import { InformationPage, informationMetadata } from "@/components/InformationPage";
import styles from "@/components/InformationPage.module.css";

export const metadata = informationMetadata(
  "/contact",
  "Contact Us",
  "Contact LINMUSE by email at support@linmuse.com for general, product, business, privacy or website enquiries.",
);

export default function ContactPage() {
  return <InformationPage
    title="Contact Us"
    intro="For enquiries regarding LINMUSE, our catalogue, your selection or site policies, please contact us by email."
  >
    <section className={styles.section}>
      <h2>Email</h2>
      <p>
        <a href="mailto:support@linmuse.com">support@linmuse.com</a>
      </p>
    </section>
    <section className={styles.section}>
      <h2>General &amp; product enquiries</h2>
      <p>Please include the product reference shown in Product Details (for example, LM-APP-0000) or a shared selection link so we can identify the items clearly.</p>
    </section>
    <section className={styles.section}>
      <h2>Business, privacy &amp; website enquiries</h2>
      <p>You can also use <a href="mailto:support@linmuse.com">support@linmuse.com</a> for business enquiries, privacy requests or to report a website issue.</p>
      <Link className={styles.primary} href="/help">Visit Help Centre</Link>
    </section>
  </InformationPage>;
}
