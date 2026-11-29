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

export function moderationMail(review: Review, token: string) {
  const link = `https://www.juliefleur.nl/review-beoordelen#sleutel=${token}&keuze=`;
  return {
    to: ["info@juliefleur.nl"],
    subject: "Nieuwe review voor Julie Fleur",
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
