import Link from "next/link";
import { CookieSettingsButton } from "@/components/CookieConsent";
import { SelectionPageLink } from "@/components/ProductNavigation";
import styles from "./Home.module.css";

const exploreLinks = [
  { label: "Catalogue", href: "/catalog" },
  { label: "New Arrivals", href: "/new-arrivals" },
];

const informationLinks = [
  { label: "About Us", href: "/about" },
  { label: "Help Centre", href: "/help" },
  { label: "Contact Us", href: "/contact" },
];

const policyLinks = [
  { label: "Privacy Policy", href: "/privacy-policy" },
  { label: "Terms of Use", href: "/terms-of-use" },
  { label: "Cookie Policy", href: "/cookie-policy" },
];

export function HomeFooter() {
  return (
    <footer className={styles.footer}>
      <section className={`${styles.shell} ${styles.footerGrid}`} aria-label="LINMUSE footer">
        <div className={styles.footerBrand}>
          <span className="block text-[15px] font-medium tracking-[0.28em]">LINMUSE</span>
          <span className={styles.footerTagline}>Curated Fashion &amp; Lifestyle</span>
        </div>

        <nav aria-label="Footer explore links">
          <h2 className={styles.footerHeading}>Explore</h2>
          <ul>
            {exploreLinks.map(({ label, href }) => (
              <li key={href}><Link href={href} prefetch={false}>{label}</Link></li>
            ))}
            <li><SelectionPageLink>My Selection</SelectionPageLink></li>
          </ul>
        </nav>

        <nav aria-label="Footer information links">
          <h2 className={styles.footerHeading}>Information</h2>
          <ul>
            {informationLinks.map(({ label, href }) => (
              <li key={href}><Link href={href}>{label}</Link></li>
            ))}
          </ul>
        </nav>
      </section>

      <div className={styles.footerBottom}>
        <div className={styles.shell}>
          <nav className={styles.footerPolicies} aria-label="Site policies">
            {policyLinks.map(({ label, href }) => <Link key={href} href={href}>{label}</Link>)}
            <CookieSettingsButton className={styles.footerPolicyButton} />
          </nav>
          <small>© {new Date().getUTCFullYear()} LINMUSE</small>
        </div>
      </div>
    </footer>
  );
}
