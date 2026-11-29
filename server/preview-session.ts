import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const previewCookie = "__Host-julie-preview";
export const previewLifetime = 8 * 60 * 60;

function credentials() {
  const password = process.env.JULIE_FLEUR_PREVIEW_PASSWORD;
  const key = process.env.JULIE_FLEUR_PREVIEW_SESSION_SECRET;
  if (!password?.trim() || password.length < 12 || password.length > 512) return;
  if (!key?.trim() || Buffer.byteLength(key, "utf8") < 32 || password === key) return;
  return { password, key };
}

export function previewConfigured() {
  return !!credentials();
}

function equal(left: string, right: string) {
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(left), digest(right));
}

function signature(value: string, password: string, key: string) {
  return createHmac("sha256", key).update(password).update("\0").update(value).digest("base64url");
}

export function createPreviewSession(password: string) {
  const config = credentials();
  if (!config || password.length > 512 || !equal(password, config.password)) return;
  const expires = Math.floor(Date.now() / 1000) + previewLifetime;
  const value = `${expires}.${randomBytes(18).toString("base64url")}`;
  return `${value}.${signature(value, config.password, config.key)}`;
}

export function hasPreviewSession(cookie: string | undefined) {
  const config = credentials();
  if (!config || !cookie) return false;
  const token = cookie.split(/;\s*/).find(value => value.startsWith(`${previewCookie}=`))?.slice(previewCookie.length + 1);
  const match = token?.match(/^(\d{10})\.([\w-]{24})\.([\w-]{43})$/);
  if (!match) return false;
  const [, expiry, nonce, mac] = match;
  const now = Math.floor(Date.now() / 1000);
  return Number(expiry) > now && Number(expiry) <= now + previewLifetime &&
    equal(mac, signature(`${expiry}.${nonce}`, config.password, config.key));
}
