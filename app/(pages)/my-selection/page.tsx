import type { Metadata } from "next";
import { MySelection } from "@/components/MySelection";

export const metadata: Metadata = {
  title: "My Selection | LINMUSE",
  robots: { index: false, follow: false },
  referrer: "same-origin",
};

export default function MySelectionPage() {
  return <MySelection />;
}
