import { InformationPage, informationMetadata } from "@/components/InformationPage";
import { TrackingForm } from "@/components/TrackingForm";

const intro = "Enter your shipment tracking number to check its latest status and tracking history.";
export const metadata = informationMetadata("/track-order", "Track Order", intro);

export default function TrackOrderPage() {
  return <InformationPage title="Track Order" intro={intro}>
    <TrackingForm />
  </InformationPage>;
}
