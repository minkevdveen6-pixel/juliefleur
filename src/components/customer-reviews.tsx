"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";

type Review = { id: string; name: string; rating: number; body: string };
const endpoint = "/api/reviews";

function ReviewText({ review }: { review: Review }) {
  return <blockquote>
    <p aria-label={`${review.rating} van 5 sterren`}>{"★".repeat(review.rating)}{"☆".repeat(5 - review.rating)}</p>
    <p>{review.body}</p>
    <footer>{review.name}</footer>
  </blockquote>;
}

export function CustomerReviews({ compact = false }: { compact?: boolean }) {
  const [reviews, setReviews] = useState<Review[]>([]);
  const [available, setAvailable] = useState(false);
  const submission = useRef("");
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
    return () => controller.abort();
  }, [compact]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    submission.current ||= crypto.randomUUID();
    setBusy(true);
    setStatus("");
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: fields.get("name"), body: fields.get("text"), website: fields.get("website"),
          rating: Number(fields.get("rating")), consent: fields.get("consent") === "on", submissionId: submission.current }),
      });
      if (response.ok) {
        form.reset();
        submission.current = "";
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
      <div className="contact-field"><label htmlFor="review-text">Je review</label><textarea id="review-text" name="text" minLength={10} maxLength={1200} rows={5} required /></div>
      <div hidden><label htmlFor="review-website">Website</label><input id="review-website" name="website" tabIndex={-1} autoComplete="off" /></div>
      <label><input type="checkbox" name="consent" required /> Fleur mag mijn review na beoordeling met deze naam publiceren.</label>
      <button className="button" disabled={busy}>Verstuur review</button>
      <p role="status">{status}</p>
    </form> : <a className="button" href="mailto:info@juliefleur.nl?subject=Mijn%20ervaring%20met%20Julie%20Fleur">Deel je ervaring via e-mail</a>)}
  </>;
}

export function ReviewManagement() {
  return <p>Open de beoordelingslink in de e-mail over de nieuwe review.</p>;
}
