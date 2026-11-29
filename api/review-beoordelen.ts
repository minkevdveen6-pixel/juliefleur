import { randomBytes } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";

export default function confirmation(req: IncomingMessage, res: ServerResponse) {
  if (req.method !== "GET" && req.method !== "HEAD") return res.writeHead(405).end();
  const nonce = randomBytes(18).toString("base64");
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Robots-Tag", "noindex, nofollow");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Content-Security-Policy", `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'`);
  res.end(`<!doctype html>
<html lang="nl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Review beoordelen | Julie Fleur</title><style nonce="${nonce}">
*{box-sizing:border-box}body{margin:0;min-height:100svh;display:grid;place-items:center;padding:1.25rem;background:#f5ced4;color:#753347;font:1rem/1.6 system-ui,sans-serif}
main{width:min(100%,32rem);background:#fff9f7;padding:clamp(1.5rem,6vw,3rem)}h1{font-size:2rem;line-height:1.1;font-weight:500}blockquote{margin:1rem 0;white-space:pre-wrap;overflow-wrap:anywhere}button{font:inherit;min-height:44px;padding:.65rem 1rem;background:#56692c;color:white;border:0;cursor:pointer}button:disabled{opacity:.7}
</style></head><body><main><p>Julie Fleur</p><h1>Review beoordelen</h1>
<p id="status" role="status">Je reviewlink wordt gecontroleerd…</p>
<section id="review" hidden><p id="rating"></p><blockquote id="body"></blockquote><p id="name"></p>
<button id="confirm" type="button"></button></section>
<noscript>Schakel JavaScript in om de review te beoordelen.</noscript>
<script nonce="${nonce}">
(() => {
const hash = new URLSearchParams(location.hash.slice(1));
const token = hash.get('sleutel') || '';
const choice = hash.get('keuze') === 'afwijzen' ? 'afwijzen' : 'goedkeuren';
const status = document.getElementById('status');
const review = document.getElementById('review');
const confirm = document.getElementById('confirm');
const send = actie => fetch('/api/reviews?actie=' + actie, {
  method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({token})
});
async function load() {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) {
    status.textContent = 'Open de volledige beoordelingslink uit je e-mail.';
    return;
  }
  try {
    const response = await send('bekijken');
    const result = await response.json();
    status.textContent = result.message;
    if (!response.ok || !result.review) return;
    document.getElementById('rating').textContent = result.review.rating + ' van 5 sterren';
    document.getElementById('body').textContent = result.review.body;
    document.getElementById('name').textContent = result.review.name;
    confirm.textContent = choice === 'afwijzen' ? 'Ja, review afwijzen' : 'Ja, review goedkeuren en publiceren';
    review.hidden = false;
  } catch { status.textContent = 'De review kon niet worden geladen. Vernieuw de pagina om opnieuw te proberen.'; }
}
confirm.addEventListener('click', async () => {
  confirm.disabled = true;
  try {
    const response = await send(choice);
    status.textContent = (await response.json()).message;
    if (response.ok || response.status === 410) review.hidden = true;
  } catch { status.textContent = 'Je keuze is niet bevestigd. Probeer opnieuw.'; }
  finally { confirm.disabled = false; }
});
load();
})();
</script></main></body></html>`);
}
