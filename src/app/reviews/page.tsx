import { CustomerReviews } from "@/components/customer-reviews";
import Link from "next/link";
import { pageMetadata } from "@/lib/site";
export const metadata = pageMetadata("Reviews", "/reviews/");
export default function Reviews(){return <div className="shell section-page"><div className="content-container"><header className="page-heading"><h1>Lieve woorden</h1></header><section className="prose-section"><p>Heb je iets van Julie Fleur in huis? Fleur hoort graag hoe het bevalt.</p><CustomerReviews /><Link className="text-link" href="/contact/">Contact met Fleur</Link></section></div></div>}
