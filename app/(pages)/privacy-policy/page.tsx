import Link from "next/link";
import { InformationPage, informationMetadata } from "@/components/InformationPage";
import styles from "@/components/InformationPage.module.css";

const description = "How LINMUSE handles browser selections, 24-hour shared links, optional analytics and shipment lookups.";
export const metadata = informationMetadata("/privacy-policy", "Privacy Policy", description);

export default function PrivacyPolicyPage() {
  return <InformationPage title="Privacy Policy" intro="This policy explains how LINMUSE handles information when you browse the catalogue, save products, share a selection or track a shipment.">
    <section className={styles.section}>
      <h2>My Selection and 24-hour shared links</h2>
      <p>My Selection stores product references and the time you added them locally in your browser. When you choose Share Selection, LINMUSE receives the selected references (up to 200 items) and stores them in order with a randomly generated link, creation timestamp and a 24-hour expiry timestamp.</p>
      <p>Anyone holding a valid link can view the publicly available items in that selection during the 24-hour period. Once 24 hours have passed, the link stops working immediately and expired records are removed automatically by an hourly cleanup job. Changing or clearing My Selection affects only your browser&apos;s local list.</p>
    </section>
    <section className={styles.section}>
      <h2>Rate limiting and service protection</h2>
      <p>To prevent abuse of the Share Selection feature, LINMUSE enforces short-term creation limits using a one-way cryptographic hash of the request IP address together with timestamps. Raw IP addresses are not stored in the sharing database, and temporary rate-limit records are automatically deleted on an hourly schedule.</p>
    </section>
    <section className={styles.section}>
      <h2>Optional analytics and website services</h2>
      <p>Optional Google Analytics is only loaded on eligible public pages after you choose Accept in the cookie notice or Cookie Settings, and you may withdraw consent at any time from the footer. Analytics is always excluded from My Selection and Shared Selection pages. For further details, see our <Link href="/cookie-policy">Cookie Policy</Link>.</p>
      <p>Website hosting and catalogue infrastructure process standard network requests to deliver pages, product details and images.</p>
    </section>
    <section className={styles.section}>
      <h2>Shipment tracking</h2>
      <p>If you submit a tracking number on Track Order, LINMUSE forwards that tracking number to the configured logistics providers (Hualei, ZXD Express and 17TRACK) to retrieve shipment status updates. Responses may be cached briefly in memory to handle repeat lookups.</p>
    </section>
    <section className={styles.section}>
      <h2>Privacy enquiries</h2>
      <p>For privacy questions or requests regarding LINMUSE, please contact <a href="mailto:support@linmuse.com">support@linmuse.com</a>.</p>
    </section>
  </InformationPage>;
}
