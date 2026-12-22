import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { InformationPage, informationMetadata } from "@/components/InformationPage";
import styles from "@/components/InformationPage.module.css";

const intro = "Find help with browsing the catalogue, saving and sharing products, or tracking a shipment.";
export const metadata = informationMetadata("/help", "Help Centre", intro);

const questions = [
  ["How do I browse the catalogue?", <>Open the <Link href="/catalog" prefetch={false}>Catalogue</Link> and use Category or Brand to narrow the results.</>],
  ["How do I search for a product?", "Use search in the header or catalogue. Enter a product name or its LM reference."],
  ["How do I use My Selection?", <>Select the bookmark on a product card or use Add to Selection on a product page. Open <Link href="/my-selection">My Selection</Link> to review or remove saved products.</>],
  ["How do I share my selection?", "Choose Share Selection from My Selection, then Copy Link. Shared links are valid for 24 hours and can be opened by anyone with the link. Later edits to your personal list leave the shared link unchanged; once a link expires, create a new one from My Selection."],
  ["Do I need an account?", "You can browse, save products and open shared links without an account."],
  ["Will my selection be saved?", "My Selection is saved in the browser you use. It remains available when you return unless the browser blocks local storage or you clear its site data."],
  ["How can I track my shipment?", "Open Track Your Order and enter the tracking number you received for the shipment."],
  ["How can I contact LINMUSE?", <>Email <a href="mailto:support@linmuse.com">support@linmuse.com</a> or visit <Link href="/contact">Contact Us</Link>.</>],
] as const;

export default function HelpPage() {
  return <InformationPage title="Help Centre" intro={intro}>
    <Link className={styles.routeLink} href="/track-order">Track Your Order <ArrowRight size={18} strokeWidth={1.5} aria-hidden="true" /></Link>
    <section aria-labelledby="help-faq">
      <h2 id="help-faq">Frequently asked questions</h2>
      <div className={styles.faq}>
        {questions.map(([question, answer]) => <details key={question}><summary>{question}</summary><p>{answer}</p></details>)}
      </div>
    </section>
    <section className={styles.section}>
      <h2>Other enquiries</h2>
      <p>Need further assistance? Email <a href="mailto:support@linmuse.com">support@linmuse.com</a> or see <Link href="/contact">Contact Us</Link>.</p>
    </section>
  </InformationPage>;
}
