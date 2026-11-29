import { cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";

export function buildClosedStorefront() {
  rmSync("out", { recursive: true, force: true });
  mkdirSync("out/images/brand", { recursive: true });
  cpSync("public/images/brand/julie-fleur-original.png", "out/images/brand/julie-fleur-original.png");
  cpSync("public/favicon.ico", "out/favicon.ico");
  const page = `<!doctype html>
<html lang="nl">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<link rel="icon" href="/favicon.ico">
<title>Binnenkort online | Julie Fleur</title>
<style>
*{box-sizing:border-box}body{margin:0;min-height:100svh;display:grid;place-items:center;padding:24px;background:#f7efe5;color:#773e49;font:1rem/1.55 system-ui,sans-serif}
main{text-align:center;width:min(100%,32rem);padding:clamp(1.75rem,7vw,4rem);background:#f7e3e6}
img{display:block;width:min(100%,14rem);height:auto;margin:0 auto 2rem;mix-blend-mode:multiply}
h1{font-size:clamp(2rem,7vw,3.25rem);line-height:1.1;font-weight:500;letter-spacing:-.04em;margin:0 0 .65rem}
p{margin:.5rem 0 1.75rem}nav{display:flex;justify-content:center;gap:.5rem 1.5rem;flex-wrap:wrap}
a{color:#56692c;padding:.5rem 0;text-underline-offset:.25em}a:focus-visible{outline:2px solid currentColor;outline-offset:4px}
</style>
<main>
<img src="/images/brand/julie-fleur-original.png" alt="Julie Fleur">
<h1>Binnenkort online</h1>
<p>Ik maak de webshop klaar. Heb je een vraag? Stuur me gerust een bericht.</p>
<nav aria-label="Contact"><a href="mailto:info@juliefleur.nl">E-mail Fleur</a><a href="https://www.instagram.com/juliefleur.nl/">Instagram</a></nav>
</main>
</html>`;
  writeFileSync("out/index.html", page);
  writeFileSync("out/404.html", page);
  writeFileSync("out/robots.txt", "User-agent: *\nDisallow: /\n");
}
