import { CustomerReviews } from "@/components/customer-reviews";
import { SiteLink as Link } from "@/components/site-link";
import { pageMetadata } from "@/lib/site";

export const metadata = pageMetadata("Reviews", "/reviews/");

export default function Reviews() {
  return (
    <div className="shell section-page review-page">
      <header className="page-heading review-page-heading">
        <h1>Lieve woorden</h1>
        <p>Heb je iets van Julie Fleur in huis? Fleur hoort graag hoe het bevalt.</p>
      </header>
      <div className="review-page-grid">
        <CustomerReviews />
      </div>
      <p className="review-page-contact"><Link className="text-link" href="/contact/">Contact met Fleur</Link></p>
    </div>
  );
}
