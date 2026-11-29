"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";

type Review = { id: string; name: string; rating: number; body: string };
const endpoint = "/api/reviews";

function ReviewText({ review }: { review: Review }) {
  return <blockquote className="customer-review">
    <p className="review-stars" role="img" aria-label={`${review.rating} van 5 sterren`}>{"★".repeat(review.rating)}{"☆".repeat(5 - review.rating)}</p>
    <p>{review.body}</p>
    <footer>{review.name}</footer>
  </blockquote>;
}

export function CustomerReviews({ compact = false }: { compact?: boolean }) {
  const [reviews, setReviews] = useState<Review[]>([]);
  const [loadState, setLoadState] = useState<"loading" | "ready" | "error">("loading");
  const submission = useRef("");
  const [status, setStatus] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    fetch(endpoint, { signal: controller.signal }).then(async response => {
      if (!response.ok) throw new Error();
      const data = await response.json();
      setReviews(data.reviews);
      setLoadState("ready");
    }).catch(() => { if (!controller.signal.aborted) setLoadState("error"); });
    return () => controller.abort();
  }, [compact]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    submission.current ||= crypto.randomUUID();
    setBusy(true);
    setStatus("");
    setSent(false);
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: fields.get("name"), email: fields.get("email"), body: fields.get("text"), website: fields.get("website"),
          rating: Number(fields.get("rating")), consent: fields.get("consent") === "on", submissionId: submission.current }),
      });
      if (response.ok) {
        form.reset();
        setSent(true);
        submission.current = "";
        setStatus("Bedankt voor je lieve woorden! Je review is ontvangen en wordt na goedkeuring zichtbaar op de website.");
      } else setStatus(response.status === 503 ? "Reviews zijn tijdelijk niet beschikbaar. Probeer het later opnieuw." : response.status === 429 ? "Je hebt te vaak een review ingestuurd. Probeer het later opnieuw." : "Je review kon niet worden opgeslagen. Probeer het opnieuw.");
    } catch {
      setStatus("Je review kon niet worden opgeslagen. Probeer het opnieuw.");
    } finally {
      setBusy(false);
    }
  }

  return <>
    <div className={compact ? "review-feed review-feed-compact" : "review-feed"}>
      {!compact && <h2>Ervaringen van klanten</h2>}
      {(compact ? reviews.slice(0, 3) : reviews).map(review => <ReviewText key={review.id} review={review} />)}
      {!compact && reviews.length === 0 && <p role="status">{loadState === "loading" ? "Reviews worden geladen…" : loadState === "error" ? "Reviews zijn tijdelijk niet beschikbaar." : "Er zijn nog geen reviews gepubliceerd."}</p>}
    </div>
    {!compact && <form id="review-schrijven" className="contact-form review-form" onSubmit={submit}>
      <h2>Schrijf een review</h2>
      <div className="review-fields">
      <div className="contact-field"><label htmlFor="review-name">Naam voor publicatie</label><input id="review-name" name="name" autoComplete="name" minLength={2} maxLength={70} required /></div>
      <div className="contact-field"><label htmlFor="review-email">E-mailadres</label><input id="review-email" name="email" type="email" autoComplete="email" maxLength={254} aria-describedby="review-email-help" required /><small id="review-email-help">Je e-mailadres wordt nooit gepubliceerd.</small></div>
      </div>
      <fieldset className="review-rating"><legend>Beoordeling</legend><div className="review-rating-options">
        {[1, 2, 3, 4, 5].map(n => <label key={n}><input name="rating" type="radio" value={n} required aria-label={`${n} ${n === 1 ? "ster" : "sterren"}`} /><span aria-hidden="true">★</span></label>)}
      </div></fieldset>
      <div className="contact-field"><label htmlFor="review-text">Je review</label><textarea id="review-text" name="text" minLength={10} maxLength={1200} rows={5} required /></div>
      <div hidden><label htmlFor="review-website">Website</label><input id="review-website" name="website" tabIndex={-1} autoComplete="off" /></div>
      <label className="review-consent"><input type="checkbox" name="consent" required /> Fleur mag mijn review na beoordeling met deze naam publiceren.</label>
      <p className="review-policy">Positieve en kritische ervaringen zijn welkom. Fleur laat spam, persoonsgegevens en beledigende inhoud buiten de website.</p>
      <button className="button" disabled={busy}>{busy ? "Bezig met versturen…" : "Review versturen"}</button>
      {status && <p className="review-status" data-sent={sent} role="status">{status}</p>}
    </form>}
  </>;
}

export function ReviewManagement() {
  return <p>Open de beoordelingslink in de e-mail over de nieuwe review.</p>;
}
