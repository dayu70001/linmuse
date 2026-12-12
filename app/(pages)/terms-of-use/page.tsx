import { InformationPage, informationMetadata } from "@/components/InformationPage";
import styles from "@/components/InformationPage.module.css";

export const metadata = informationMetadata("/terms-of-use", "Terms of Use", "Terms for browsing the LINMUSE showroom, saving selections and sharing 24-hour selection links.");

export default function TermsOfUsePage() {
  return <InformationPage title="Terms of Use" intro="These terms govern your use of the LINMUSE showroom, product catalogue and selection sharing tools.">
    <section className={styles.section}>
      <h2>Browsing the showroom</h2>
      <p>LINMUSE presents fashion and lifestyle products for visual browsing and selection. Product imagery, descriptions and catalogue availability may be updated or removed at any time without notice.</p>
    </section>
    <section className={styles.section}>
      <h2>My Selection and 24-hour shared links</h2>
      <p>My Selection allows you to save product references in your browser for later review without creating an account. Saving items or generating a shared link does not place an order, reserve stock or process a payment.</p>
      <p>Shared links remain accessible for 24 hours from creation and are automatically cleared afterwards. Anyone with a valid link can view the list during that period, so please share links only with intended recipients.</p>
    </section>
    <section className={styles.section}>
      <h2>Fair use</h2>
      <p>You agree not to disrupt the website, scrape or probe private endpoints, bypass share creation rate limits or attempt to access data not intended for public display.</p>
    </section>
    <section className={styles.section}>
      <h2>Contact</h2>
      <p>Questions regarding these terms may be sent to <a href="mailto:support@linmuse.com">support@linmuse.com</a>.</p>
    </section>
  </InformationPage>;
}
