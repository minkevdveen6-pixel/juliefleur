import type { IncomingMessage, ServerResponse } from "node:http";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { extname, join } from "node:path";
import { pipeline } from "node:stream/promises";
import { createPreviewSession, hasPreviewSession, previewConfigured, previewCookie, previewLifetime } from "../server/preview-session.ts";

type Request = IncomingMessage & { body?: unknown };
const attempts = new Map<string, number>();
const windowSeconds = 15 * 60;
const privateDirectory = join(process.cwd(), "private-preview-files");
let windowEnd = 0;
let totalAttempts = 0;

function allowAttempt(ip: string) {
  const now = Date.now();
  if (now >= windowEnd) {
    windowEnd = now + windowSeconds * 1000;
    attempts.clear();
    totalAttempts = 0;
  }
  const count = attempts.get(ip) ?? 0;
  if (count >= 6 || totalAttempts >= 100) return false;
  attempts.set(ip, count + 1);
  totalAttempts++;
  return true;
}

function cookie(value: string, age: number) {
  return `${previewCookie}=${value}; Path=/; Max-Age=${age}; Secure; HttpOnly; SameSite=Lax`;
}

function loginPage(res: ServerResponse, status: number, feedback = "", authorized = false) {
  const form = authorized ? `<p><a href="/preview/shop/">Bekijk de webshop</a></p>
<form method="post" action="/preview/logout"><button>Uitloggen</button></form>` : previewConfigured() ? `<form method="post" action="/preview">
<label for="password">Wachtwoord</label>
<input id="password" name="password" type="password" autocomplete="current-password" maxlength="512" required>
<button>Inloggen</button>
</form>` : "<p>Privétoegang is nog niet ingesteld.</p>";
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");
  res.writeHead(status).end(`<!doctype html><html lang="nl"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex,nofollow">
<title>Privépreview | Julie Fleur</title><style>
*{box-sizing:border-box}body{margin:0;min-height:100svh;display:grid;place-items:center;padding:1.25rem;background:#56692c;color:#753347;font:1rem/1.5 system-ui,sans-serif}
main{width:min(100%,27rem);background:#f5ced4;padding:clamp(1.5rem,6vw,3rem)}h1{font-size:2rem;line-height:1.1;font-weight:500}
label,input,button{display:block;width:100%}input,button{font:inherit;min-height:44px;padding:.65rem;margin-top:.5rem}input{border:1px solid #753347;background:#fff9f7;color:#292520}
button{background:#56692c;color:white;border:0;cursor:pointer}a{color:#42511f}a:focus-visible,button:focus-visible,input:focus-visible{outline:2px solid #753347;outline-offset:3px}
</style><main><p>Julie Fleur</p><h1>Privépreview</h1>${feedback ? `<p role="alert">${feedback}</p>` : ""}${form}<p><a href="/">Terug naar de website</a></p></main></html>`);
}

const types: Record<string, string> = {
  ".html": "text/html; charset=utf-8", ".txt": "text/plain; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".woff2": "font/woff2", ".woff": "font/woff", ".webp": "image/webp",
  ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
  ".ico": "image/x-icon", ".svg": "image/svg+xml", ".mp4": "video/mp4",
};

function assetPath(path: string) {
  if (path === "preview/shop" || path === "preview/shop/") return "index.html";
  if (!/^(?:[a-zA-Z0-9_-][a-zA-Z0-9_.$-]*\/)*[a-zA-Z0-9_-][a-zA-Z0-9_.$-]*\/?$/.test(path)) return;
  if (path.endsWith("/")) return `${path}index.html`;
  return extname(path) ? path : `${path}/index.html`;
}

export default async function preview(req: Request, res: ServerResponse) {
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("Vary", "Cookie");
  res.setHeader("X-Robots-Tag", "noindex, nofollow");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  const url = new URL(req.url ?? "/", "https://www.juliefleur.nl");
  const path = url.searchParams.get("previewPath") ?? "";
  const authorized = hasPreviewSession(req.headers.cookie);

  if (req.method === "POST" && (!path || path === "logout")) {
    if (req.headers.origin !== `https://${req.headers.host}`) return res.writeHead(403).end();
    if (path === "logout") return res.writeHead(303, { Location: "/preview", "Set-Cookie": cookie("", 0) }).end();
    if (!previewConfigured()) return loginPage(res, 503);
    if (!allowAttempt(req.headers["x-vercel-forwarded-for"]?.toString().split(",")[0].trim() || "unknown")) {
      res.setHeader("Retry-After", String(windowSeconds));
      return loginPage(res, 429, "Te veel pogingen. Probeer over 15 minuten opnieuw.");
    }
    if (req.headers["content-type"]?.split(";")[0] !== "application/x-www-form-urlencoded") return res.writeHead(415).end();
    if (Number(req.headers["content-length"]) > 4096) return res.writeHead(413).end();
    const body = req.body;
    const password = typeof body === "string" ? new URLSearchParams(body).get("password") :
      typeof body === "object" && body !== null && "password" in body ? body.password : undefined;
    const token = typeof password === "string" ? createPreviewSession(password) : undefined;
    if (!token) return loginPage(res, 401, "Het wachtwoord klopt niet.");
    return res.writeHead(303, {
      Location: "/preview/shop/",
      "Set-Cookie": cookie(token, previewLifetime),
    }).end();
  }

  if (req.method !== "GET" && req.method !== "HEAD") return res.writeHead(405, { Allow: "GET, HEAD, POST" }).end();
  if (!path) {
    if (process.env.VERCEL_ENV === "production" && process.env.JULIE_FLEUR_SHOP_OPEN !== "true") {
      const homepage = await stat(join(privateDirectory, "index.html")).catch(() => undefined);
      if (!homepage?.isFile()) return loginPage(res, 503, "De privéshop is tijdelijk niet beschikbaar.");
    }
    return loginPage(res, previewConfigured() ? 200 : 503, "", authorized);
  }
  if (!authorized) return res.writeHead(404).end();
  if (process.env.JULIE_FLEUR_SHOP_OPEN === "true") {
    return res.writeHead(path === "preview/shop" || path === "preview/shop/" ? 302 : 404,
      path === "preview/shop" || path === "preview/shop/" ? { Location: "/" } : {}).end();
  }
  const productId = path.match(/^[^/]+-p([1-9]\d{0,11})\/?$/)?.[1];
  if (productId) return res.writeHead(302, { Location: `/winkel/?product=${productId}` }).end();
  const asset = assetPath(path);
  const contentType = asset && types[extname(asset)];
  if (!asset || !contentType) return res.writeHead(404).end();
  const file = join(privateDirectory, asset);
  const info = await stat(file).catch(() => undefined);
  if (!info?.isFile()) return res.writeHead(404).end();
  res.setHeader("Content-Type", contentType);
  res.setHeader("Content-Length", info.size);
  if (req.method === "HEAD") return res.end();
  await pipeline(createReadStream(file), res).catch(() => res.destroy());
}
