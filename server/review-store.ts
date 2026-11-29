import postgres from "postgres";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export type Review = { id: string; name: string; rating: number; body: string };
export const digest = (value: string) => createHash("sha256").update(value).digest("hex");
export const reviewConfigured = () => Boolean(process.env.DATABASE_URL && process.env.CRON_SECRET &&
  process.env.RESEND_API_KEY && process.env.CONTACT_FROM_EMAIL);

let sql: ReturnType<typeof postgres> | undefined;
let initialized: Promise<unknown> | undefined;

export async function reviewDb() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("Review database unavailable");
  const db = sql ??= postgres(url, { max: 3, prepare: false, idle_timeout: 15, connect_timeout: 6 });
  initialized ??= db.begin(async tx => {
    await tx`select pg_advisory_xact_lock(145090752)`;
    await tx`create table if not exists reviews (
      id uuid primary key, fingerprint text not null, name text not null,
      rating smallint not null check (rating between 1 and 5), body text not null,
      consent_version text not null, status text not null default 'pending'
        check (status in ('pending','approved','rejected')),
      moderated_at timestamptz
    )`;
    await tx`alter table reviews add column if not exists email text`;
    await tx`create index if not exists reviews_public on reviews (moderated_at desc, id) where status = 'approved'`;
    await tx`create table if not exists review_moderation_links (
      token_hash text primary key, review_id uuid not null unique references reviews(id) on delete cascade,
      expires_at timestamptz not null, used_at timestamptz
    )`;
    await tx`create table if not exists mail_outbox (
      id text primary key, review_id uuid not null references reviews(id) on delete cascade,
      payload jsonb not null, available_at timestamptz not null default now(),
      first_attempt_at timestamptz, sent_at timestamptz, failed_at timestamptz, provider_id text
    )`;
    await tx`create index if not exists mail_outbox_pending on mail_outbox (available_at) where sent_at is null and failed_at is null`;
    await tx`create table if not exists request_limits (
      key text not null, bucket bigint not null, attempts int not null, primary key (key, bucket)
    )`;
  }).catch(error => { initialized = undefined; throw error; });
  await initialized;
  return db;
}

export async function reviewRateLimit(ip: string, scope: string, perClient: number, total: number) {
  const key = createHmac("sha256", process.env.CRON_SECRET!).update(ip).digest("hex");
  const bucket = Math.floor(Date.now() / 600_000);
  const db = await reviewDb();
  return (await db`
    with permitted as (
      insert into request_limits (key,bucket,attempts) values (${scope + ":" + key},${bucket},1)
      on conflict (key,bucket) do update set attempts=request_limits.attempts+1
      where request_limits.attempts < ${perClient} returning bucket
    )
    insert into request_limits (key,bucket,attempts) select ${scope + ":all"},bucket,1 from permitted
    on conflict (key,bucket) do update set attempts=request_limits.attempts+1
    where request_limits.attempts < ${total} returning attempts
  `).length > 0;
}

export function validCron(authorization: string | undefined) {
  const secret = process.env.CRON_SECRET;
  return !!secret && !!authorization && timingSafeEqual(
    Buffer.from(digest(authorization)), Buffer.from(digest(`Bearer ${secret}`)),
  );
}

const htmlEntities: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const escapeHtml = (text: string) => text.replace(/[&<>"']/g, char => htmlEntities[char]);

export function moderationMail(review: Review, token: string, email: string) {
  const link = `https://www.juliefleur.nl/review-beoordelen#sleutel=${token}&keuze=`;
  const accept = escapeHtml(link + "goedkeuren");
  const reject = escapeHtml(link + "afwijzen");
  const stars = "★".repeat(review.rating) + "☆".repeat(5 - review.rating);
  return {
    reply_to: email,
    to: ["info@juliefleur.nl"],
    subject: "Je hebt een nieuwe review ontvangen!",
    html: `<!doctype html><html lang="nl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<body style="margin:0;background:#fcf7f3;color:#753347;font:16px/1.6 Arial,sans-serif">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="#fcf7f3"><tr><td align="center" style="padding:20px 12px">
<table role="presentation" width="560" cellspacing="0" cellpadding="0" style="width:100%;max-width:560px;background:#ffffff">
<tr><td align="center" bgcolor="#f5ced4" style="padding:16px 18px"><img src="https://www.juliefleur.nl/images/brand/julie-fleur-original.png" width="106" alt="Julie Fleur" style="display:block;width:106px;height:auto;border:0"></td></tr>
<tr><td style="padding:24px 24px;color:#753347"><h1 style="font-size:25px;line-height:1.2;margin:0 0 16px">Je hebt een nieuwe review ontvangen!</h1>
<p style="margin:0 0 20px">Hoi Fleur, er staat een review klaar om te beoordelen.</p>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="#fcf7f3"><tr><td style="padding:16px">
<strong>${escapeHtml(review.name)}</strong><p style="margin:4px 0 8px;color:#56692c;font-size:20px">${stars} <span style="font-size:14px">${review.rating}/5</span></p>
<p style="margin:0;overflow-wrap:anywhere">${escapeHtml(review.body).replace(/\r\n|\r|\n/g,"<br>")}</p></td></tr></table>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-top:20px"><tr><td bgcolor="#56692c" align="center" style="mso-padding-alt:12px 16px"><a href="${accept}" style="display:block;padding:12px 16px;color:#ffffff;text-decoration:none;font-weight:bold">Review accepteren</a></td></tr><tr><td height="8"></td></tr>
<tr><td bgcolor="#753347" align="center" style="mso-padding-alt:12px 16px"><a href="${reject}" style="display:block;padding:12px 16px;color:#ffffff;text-decoration:none;font-weight:bold">Review afwijzen</a></td></tr></table>
<p style="margin:18px 0 0;font-size:14px">Je keuze wordt verwerkt nadat je die op de beveiligde pagina bevestigt.</p></td></tr>
<tr><td bgcolor="#f5ced4" style="padding:16px 24px;font-size:13px"><strong>Julie Fleur</strong><br>De persoonlijke links zijn zeven dagen geldig. Deel deze e-mail alleen met iemand die reviews mag beoordelen.</td></tr>
</table></td></tr></table></body></html>`,
    text: [
      "Hoi Fleur,", "", "Er is een nieuwe review. Die blijft privé tot jij de publicatie bevestigt.", "",
      `Naam: ${review.name}`, `Beoordeling: ${review.rating} van 5 sterren`, "", review.body, "",
      `Goedkeuren: ${link}goedkeuren`, `Afwijzen: ${link}afwijzen`, "",
      "Elke link opent eerst een bevestigingspagina. De links zijn zeven dagen geldig en vervallen na je keuze.",
      "Bewaar deze e-mail privé.",
    ].join("\n"),
  };
}

type PendingMail = { id: string; payload: ReturnType<typeof moderationMail> };

export async function sendReviewMail(id?: string) {
  const db = await reviewDb();
  await db`update mail_outbox set failed_at=now(), payload='{}'::jsonb
    where sent_at is null and failed_at is null and first_attempt_at < now() - interval '23 hours'
      and available_at <= now()`;
  const queue = await db<PendingMail[]>`
    with ready as (
      select id from mail_outbox where sent_at is null and failed_at is null and available_at <= now()
      and (${id ?? null}::text is null or id = ${id ?? null})
      order by available_at limit ${id ? 1 : 4} for update skip locked
    )
    update mail_outbox as mail set available_at=now()+interval '5 minutes',
    first_attempt_at=coalesce(first_attempt_at,now()) from ready where mail.id=ready.id returning mail.id,mail.payload
  `;
  await Promise.all(queue.map(async item => {
    try {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST", signal: AbortSignal.timeout(6000),
        headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json",
          "Idempotency-Key": `juliefleur/${item.id}` },
        body: JSON.stringify({ from: process.env.CONTACT_FROM_EMAIL, ...item.payload }),
      });
      if (!response.ok) return;
      const result: { id?: string } = await response.json();
      if (result.id) await db`update mail_outbox set sent_at=now(),provider_id=${result.id},payload='{}'::jsonb where id=${item.id}`;
    } catch {
      // De volgende cronrun probeert het opnieuw met dezelfde idempotentiesleutel.
    }
  }));
}
