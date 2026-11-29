"use client";

import { SiteLink } from "./site-link";
import { useEffect, useState, type FormEvent } from "react";

type Review = { id: string; name: string; rating: number; text: string; approved: boolean };
const endpoint = "/api/reviews";

function ReviewText({ review }: { review: Review }) {
  return <blockquote>
    <p aria-label={`${review.rating} van 5 sterren`}>{"★".repeat(review.rating)}{"☆".repeat(5 - review.rating)}</p>
    <p>{review.text}</p>
    <footer>{review.name}</footer>
  </blockquote>;
}

export function CustomerReviews({ compact = false }: { compact?: boolean }) {
  const [reviews, setReviews] = useState<Review[]>([]);
  const [available, setAvailable] = useState(false);
  const [admin, setAdmin] = useState(false);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    fetch(endpoint, { signal: controller.signal }).then(async response => {
      if (!response.ok) return;
      const data = await response.json();
      setReviews(data.reviews);
      setAvailable(true);
    }).catch(() => {});
    if (!compact) fetch(endpoint + "?admin=1", { signal: controller.signal }).then(response => setAdmin(response.ok)).catch(() => {});
    return () => controller.abort();
  }, [compact]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    setBusy(true);
    setStatus("");
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...Object.fromEntries(fields), rating: Number(fields.get("rating")) }),
      });
      if (response.ok) {
        form.reset();
        setStatus("Bedankt! Fleur leest je review voordat deze op de website kan verschijnen.");
      } else setStatus(response.status === 429 ? "Je hebt te vaak een review ingestuurd. Probeer het later opnieuw." : "Je review kon niet worden opgeslagen. Probeer het opnieuw.");
    } catch {
      setStatus("Je review kon niet worden opgeslagen. Probeer het opnieuw.");
    } finally {
      setBusy(false);
    }
  }

  return <>
    {(compact ? reviews.slice(0, 3) : reviews).map(review => <ReviewText key={review.id} review={review} />)}
    {!compact && (available ? <form className="contact-form" onSubmit={submit}>
      <div className="contact-field"><label htmlFor="review-name">Naam voor publicatie</label><input id="review-name" name="name" minLength={2} maxLength={70} required /></div>
      <div className="contact-field"><label htmlFor="review-rating">Beoordeling</label><select id="review-rating" name="rating" defaultValue="" required><option value="" disabled>Kies een beoordeling</option>{[5,4,3,2,1].map(n => <option key={n} value={n}>{"★".repeat(n)} ({n} van 5)</option>)}</select></div>
      <div className="contact-field"><label htmlFor="review-text">Je review</label><textarea id="review-text" name="text" minLength={15} maxLength={1500} rows={5} required /></div>
      <div hidden><label htmlFor="review-website">Website</label><input id="review-website" name="website" tabIndex={-1} autoComplete="off" /></div>
      <p>Fleur kan je review na beoordeling met deze naam publiceren.</p>
      <button className="button" disabled={busy}>Verstuur review</button>
      <p role="status">{status}</p>
    </form> : <a className="button" href="mailto:info@juliefleur.nl?subject=Mijn%20ervaring%20met%20Julie%20Fleur">Deel je ervaring via e-mail</a>)}
    {admin && <SiteLink className="text-link" href="/reviewbeheer/">Reviews beheren</SiteLink>}
  </>;
}

export function ReviewManagement() {
  const [reviews, setReviews] = useState<Review[]>([]);
  const [status, setStatus] = useState("Reviews laden…");
  const [busy, setBusy] = useState(false);
  const url = endpoint + "?admin=1";
  useEffect(() => {
    const controller = new AbortController();
    fetch(url, { signal: controller.signal }).then(async response => {
      if (!response.ok) throw Error();
      setReviews((await response.json()).reviews);
      setStatus("");
    }).catch(() => { if (!controller.signal.aborted) setStatus("Reviewbeheer is nog niet beschikbaar. Log in via de privépreview."); });
    return () => controller.abort();
  }, [url]);
  async function moderate(review: Review, action: "approve" | "delete") {
    if (action === "delete" && !window.confirm("Deze review definitief verwijderen?")) return;
    setBusy(true);
    try {
      const response = await fetch(url, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: review.id, action }),
      });
      if (!response.ok) throw Error();
      setReviews(previous => action === "delete" ? previous.filter(item => item.id !== review.id)
        : previous.map(item => item.id === review.id ? { ...item, approved: true } : item));
      setStatus(action === "approve" ? "Review gepubliceerd." : "Review verwijderd.");
    } catch {
      setStatus("Wijziging niet opgeslagen. Vernieuw de pagina en probeer opnieuw.");
    } finally {
      setBusy(false);
    }
  }
  return <>
    <p role="status">{status || (reviews.length === 0 ? "Er zijn nog geen reviews." : "")}</p>
    {reviews.map(review => <section className="prose-section" key={review.id}>
      <p>{review.approved ? "Gepubliceerd" : "Wacht op beoordeling"}</p>
      <ReviewText review={review} />
      {!review.approved && <button className="button button-small" disabled={busy} onClick={() => moderate(review, "approve")}>Goedkeuren en publiceren</button>}
      {" "}<button className="button button-small" disabled={busy} onClick={() => moderate(review, "delete")}>{review.approved ? "Verwijderen" : "Afwijzen"}</button>
    </section>)}
    <SiteLink className="text-link" href="/preview">Privépreview</SiteLink>
  </>;
}
