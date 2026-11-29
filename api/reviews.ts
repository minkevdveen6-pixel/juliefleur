import type { IncomingMessage, ServerResponse } from "node:http";
import { createHmac, randomUUID } from "node:crypto";
import { get, put, BlobPreconditionFailedError } from "@vercel/blob";
import { hasPreviewSession } from "../server/preview-session.ts";

type Review = { id: string; name: string; rating: number; text: string; approved: boolean };
type Submission = { source: string; time: number };
type ReviewData = { reviews: Review[]; submissions: Submission[] };
const pathname = "julie-fleur/reviews-v1.json";
const hour = 60 * 60_000;

async function readReviews() {
  const result = await get(pathname, { access: "private", useCache: false, abortSignal: AbortSignal.timeout(5000) });
  if (!result) return { data: { reviews: [], submissions: [] } as ReviewData, etag: undefined };
  const data: ReviewData = await new Response(result.stream).json();
  return { data, etag: result.blob.etag };
}

export default async function reviews(req: IncomingMessage & { body?: unknown }, res: ServerResponse) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  const reply = (status: number, value: object = {}) => res.writeHead(status).end(JSON.stringify(value));
  const authorized = hasPreviewSession(req.headers.cookie);
  const admin = new URL(req.url ?? "/", "https://www.juliefleur.nl").searchParams.get("admin") === "1";
  if ((admin || process.env.JULIE_FLEUR_SHOP_OPEN !== "true") && !authorized) return reply(404);
  if (!process.env.BLOB_READ_WRITE_TOKEN && !process.env.BLOB_STORE_ID) return reply(503);
  if (req.method === "GET") {
    try {
      const { data } = await readReviews();
      return reply(200, { reviews: admin ? data.reviews : data.reviews.filter(review => review.approved) });
    } catch {
      return reply(503);
    }
  }
  if (req.method !== "POST") return reply(405);
  if (req.headers.origin !== `https://${req.headers.host}`) return reply(403);
  if (req.headers["content-type"]?.split(";")[0] !== "application/json") return reply(415);
  if (Number(req.headers["content-length"]) > 8192) return reply(413);
  if (!req.body || typeof req.body !== "object") return reply(400);
  const body = req.body as Record<string, unknown>;
  let review: Review | undefined;
  if (admin) {
    if (typeof body.id !== "string" || !/^[\da-f-]{36}$/.test(body.id) || (body.action !== "approve" && body.action !== "delete")) return reply(400);
  } else {
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const text = typeof body.text === "string" ? body.text.trim() : "";
    const rating = body.rating;
    if (name.length < 2 || name.length > 70 || text.length < 15 || text.length > 1500 ||
        typeof rating !== "number" || !Number.isInteger(rating) || rating < 1 || rating > 5 || body.website !== "") return reply(400);
    review = { id: randomUUID(), name, text, rating, approved: false };
  }
  try {
    const { data, etag } = await readReviews();
    const now = Date.now();
    data.submissions = data.submissions.filter(item => now - item.time < hour);
    if (review) {
      const key = process.env.JULIE_FLEUR_PREVIEW_SESSION_SECRET;
      if (!key) return reply(503);
      const ip = req.headers["x-vercel-forwarded-for"]?.toString().split(",")[0].trim() || "unknown";
      const source = createHmac("sha256", key).update(ip).digest("base64url");
      if (data.submissions.length >= 30 || data.submissions.filter(item => item.source === source).length >= 3) {
        res.setHeader("Retry-After", "3600");
        return reply(429);
      }
      if (data.reviews.length >= 500) return reply(503);
      data.reviews.unshift(review);
      data.submissions.push({ source, time: now });
    } else {
      const item = data.reviews.find(item => item.id === body.id);
      if (!item) return reply(404);
      if (body.action === "approve") item.approved = true;
      else data.reviews = data.reviews.filter(candidate => candidate.id !== item.id);
    }
    await put(pathname, JSON.stringify(data), {
      access: "private", contentType: "application/json", addRandomSuffix: false,
      ...(etag ? { allowOverwrite: true, ifMatch: etag } : { allowOverwrite: false }),
      abortSignal: AbortSignal.timeout(5000),
    });
    return reply(200, { ok: true });
  } catch (error) {
    return reply(error instanceof BlobPreconditionFailedError ? 409 : 503);
  }
}
