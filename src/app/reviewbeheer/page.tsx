import { ReviewManagement } from "@/components/customer-reviews";

export const metadata = { title: "Reviews beheren", robots: { index: false, follow: false } };
export default function ReviewAdmin() {
  return <div className="shell section-page"><div className="content-container">
    <h1>Reviews beheren</h1>
    <ReviewManagement />
  </div></div>;
}
