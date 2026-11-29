import type { IncomingMessage, ServerResponse } from "node:http";
import { randomBytes } from "node:crypto";
import { hasPreviewSession } from "../server/preview-session.ts";
import { digest, moderationMail, reviewConfigured, reviewDb, reviewRateLimit, sendReviewMail, validCron, type Review } from "../server/review-store.ts";

const uuid = /^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i;
const expired = "Deze link is verlopen, al gebruikt of de review is al beoordeeld.";

export default async function reviews(req: IncomingMessage & { body?: unknown }, res: ServerResponse) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  const reply = (status: number, message = "", extra = {}) => res.writeHead(status).end(JSON.stringify({ message, ...extra }));
  const mode = new URL(req.url ?? "/", "https://www.juliefleur.nl").searchParams.get("actie");
  if (mode === "wachtrij") {
    if (req.method !== "GET" || !validCron(req.headers.authorization)) return reply(404);
    if (!reviewConfigured()) return reply(503);
    try {
      await sendReviewMail();
      const db = await reviewDb();
      await db`delete from request_limits where bucket < ${Math.floor(Date.now() / 600_000) - 144}`;
      return reply(200);
    } catch { return reply(503); }
  }
  const moderation = mode === "bekijken" || mode === "goedkeuren" || mode === "afwijzen";
  if (mode && !moderation) return reply(404);
  if (!moderation && process.env.JULIE_FLEUR_SHOP_OPEN !== "true" && !hasPreviewSession(req.headers.cookie)) return reply(404);
  if (!reviewConfigured()) return reply(503, "Reviews zijn tijdelijk niet beschikbaar.");
  try {
    if (req.method === "GET" && !moderation) {
      const db = await reviewDb();
      const rows = await db<Review[]>`select id,name,rating,body from reviews where status='approved' order by moderated_at desc,id limit 30`;
      return reply(200, "", { reviews: rows });
    }
    if (req.method !== "POST") return reply(405);
    if (req.headers.origin !== `https://${req.headers.host}` || req.headers["sec-fetch-site"] === "cross-site") return reply(403);
    if (req.headers["content-type"]?.split(";")[0] !== "application/json") return reply(415);
    if (Number(req.headers["content-length"]) > 8192) return reply(413);
    if (!req.body || typeof req.body !== "object") return reply(400);
    const body = req.body as Record<string, unknown>;
    const ip = req.headers["x-vercel-forwarded-for"]?.toString().split(",")[0].trim() || "unknown";
    if (moderation) {
      if (typeof body.token !== "string" || !/^[\w-]{43}$/.test(body.token)) return reply(410, expired);
      if (!await reviewRateLimit(ip, "review-link", 30, 300)) return reply(429, "Probeer het over enkele minuten opnieuw.");
      const hash = digest(body.token);
      const db = await reviewDb();
      if (mode === "bekijken") {
        const [review] = await db<Review[]>`
          select r.id,r.name,r.rating,r.body from reviews r join review_moderation_links l on l.review_id=r.id
          where l.token_hash=${hash} and l.used_at is null and l.expires_at>now() and r.status='pending'
        `;
        return review ? reply(200, "Bevestig hieronder je keuze.", { review }) : reply(410, expired);
      }
      const approved = mode === "goedkeuren";
      const updated = await db.begin(async tx => {
        const [link] = await tx<{ review_id: string }[]>`select review_id from review_moderation_links
          where token_hash=${hash} and used_at is null and expires_at>now() for update`;
        if (!link) return false;
        const rows = await tx`update reviews set status=${approved ? "approved" : "rejected"},moderated_at=now()
          where id=${link.review_id} and status='pending' returning id`;
        await tx`update review_moderation_links set used_at=now() where token_hash=${hash}`;
        return rows.length > 0;
      });
      return updated ? reply(200, approved ? "De review staat nu op de website." : "De review is afgewezen en blijft privé.") : reply(410, expired);
    }

    const { submissionId, rating } = body;
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const email = typeof body.email === "string" ? body.email.trim() : "";
    const text = typeof body.body === "string" ? body.body.trim() : "";
    if (typeof submissionId !== "string" || !uuid.test(submissionId) || name.length < 2 || name.length > 70 ||
        /[\r\n\u0000]/.test(name) || text.length < 10 || text.length > 1200 || text.includes("\u0000") ||
        typeof rating !== "number" || !Number.isInteger(rating) || rating < 1 || rating > 5 ||
        email.length > 254 || !/^[^\s@<>,;:\x22\u0000-\u001f\u007f]+@[^\s@<>,;:\x22\u0000-\u001f\u007f]+\.[^\s@<>,;:\x22\u0000-\u001f\u007f]+$/.test(email) ||
        body.consent !== true || body.website !== "") return reply(422, "Controleer je gegevens en geef toestemming voor publicatie.");
    if (!await reviewRateLimit(ip, "review", 4, 40)) return reply(429, "Je hebt te vaak een review ingestuurd. Probeer het later opnieuw.");
    const db = await reviewDb();
    const fingerprint = digest(JSON.stringify([name, rating, text, email]));
    const id = `review/${submissionId}`;
    const stored = await db.begin(async tx => {
      const inserted = await tx`insert into reviews (id,fingerprint,name,rating,body,email,consent_version)
        values (${submissionId},${fingerprint},${name},${rating},${text},${email},'2026-11-29')
        on conflict (id) do nothing returning id`;
      if (!inserted.length) {
        const [earlier] = await tx<{ fingerprint: string }[]>`select fingerprint from reviews where id=${submissionId}`;
        return earlier?.fingerprint === fingerprint;
      }
      const token = randomBytes(32).toString("base64url");
      await tx`insert into review_moderation_links (token_hash,review_id,expires_at)
        values (${digest(token)},${submissionId},now()+interval '7 days')`;
      await tx`insert into mail_outbox (id,review_id,payload) values
        (${id},${submissionId},${tx.json(moderationMail({ id: submissionId, name, rating, body: text }, token, email))})`;
      return true;
    });
    if (!stored) return reply(409, "Deze inzending werd al verwerkt.");
    await sendReviewMail(id).catch(() => {});
    return reply(202, "Bedankt! Fleur leest je review voordat die op de website kan verschijnen.");
  } catch {
    return reply(503, "Probeer het later opnieuw.");
  }
}
