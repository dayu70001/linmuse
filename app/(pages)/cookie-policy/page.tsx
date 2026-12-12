import Link from "next/link";
import { InformationPage, informationMetadata } from "@/components/InformationPage";
import styles from "@/components/InformationPage.module.css";

export const metadata = informationMetadata("/cookie-policy", "Cookie Policy", "Information on essential browser storage and optional analytics cookies used by LINMUSE.");

export default function CookiePolicyPage() {
  return <InformationPage title="Cookie Policy" intro="This policy explains how LINMUSE uses essential browser storage and optional analytics cookies.">
    <section className={styles.section}>
      <h2>Essential site storage</h2>
      <p>LINMUSE uses session storage to remember browsing links when returning from a product page, and local storage to save your My Selection list and your cookie consent preference. These essential features do not require analytics cookies and continue to work if you choose Reject.</p>
    </section>
    <section className={styles.section}>
      <h2>Optional analytics cookies</h2>
      <p>Google Analytics is not loaded unless you select Accept in the cookie notice or Cookie Settings. If accepted, Google Analytics may load on eligible public pages and set first-party analytics cookies (such as <code>_ga</code>) to measure visits and usage. Analytics is always disabled on My Selection and Shared Selection pages.</p>
    </section>
    <section className={styles.section}>
      <h2>Managing your preferences</h2>
      <p>You can accept, reject or withdraw consent at any time via Cookie Settings in the footer. Withdrawing consent stops further analytics requests from this browser and attempts to clear site-controlled analytics cookies such as <code>_ga</code>, although it cannot remove data already processed by third-party analytics services.</p>
      <p>Clearing LINMUSE site data in your browser settings removes your local My Selection list. Active shared links are stored separately on the sharing service for 24 hours before automatic removal. See our <Link href="/privacy-policy">Privacy Policy</Link> for more details, or contact <a href="mailto:support@linmuse.com">support@linmuse.com</a>.</p>
    </section>
  </InformationPage>;
}
