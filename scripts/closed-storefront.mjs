import { cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";

export function buildClosedStorefront() {
  rmSync("out", { recursive: true, force: true });
  for (const directory of ["images/brand", "images/hero", "fonts"]) {
    mkdirSync(`out/${directory}`, { recursive: true });
  }
  for (const file of [
    "images/brand/julie-fleur-original.png",
    "images/hero/naamketting-560.webp",
    "images/hero/naamketting-1100.webp",
    "favicon.ico",
  ]) {
    cpSync(`public/${file}`, `out/${file}`);
  }
  cpSync("node_modules/@fontsource/dm-sans/files/dm-sans-latin-400-normal.woff2", "out/fonts/dm-sans.woff2");
  const page = `<!doctype html>
<html lang="nl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<meta name="theme-color" content="#56692c">
<link rel="icon" href="/favicon.ico">
<title>Binnenkort online | Julie Fleur</title>
<style>
@font-face{font-family:"DM Sans";src:url("/fonts/dm-sans.woff2") format("woff2");font-display:swap}
*{box-sizing:border-box}
body{margin:0;background:#56692c;color:#753347;font:1rem/1.6 "DM Sans",system-ui,sans-serif}
main{width:min(100%,96rem);margin:auto;min-height:100svh;display:grid;grid-template-columns:1fr 1fr;padding:clamp(1.25rem,4vw,4.5rem)}
.announcement{display:flex;flex-direction:column;justify-content:center;align-items:flex-start;padding:clamp(2rem,6vw,7rem);background:#f5ced4}
.brand{width:clamp(8rem,15vw,12rem);aspect-ratio:1180/660;position:relative;overflow:hidden;margin-bottom:clamp(2rem,5vw,4.5rem);mix-blend-mode:darken}
.brand img{position:absolute;display:block;width:111.87%;height:auto;top:-69.7%;left:-6.1%}
h1{font-size:clamp(2.6rem,5.4vw,5.25rem);line-height:1;font-weight:400;letter-spacing:-.065em;margin:0 0 1.25rem}
p{max-width:30ch;margin:0 0 1rem}
nav{display:flex;gap:.25rem 1.5rem;flex-wrap:wrap;margin-top:.5rem}
a{display:inline-flex;align-items:center;min-height:44px;color:#42511f;text-underline-offset:.3em}
a:focus-visible{outline:2px solid currentColor;outline-offset:4px}
figure{position:relative;min-height:100%;margin:0}
figure img{position:absolute;display:block;width:100%;height:100%;object-fit:cover;object-position:50% 43%}
@media(max-width:700px){
  main{grid-template-columns:1fr;grid-template-rows:auto 1fr;padding:0}
  .announcement{padding:2rem clamp(1.5rem,7vw,3rem) 1.75rem}
  .brand{margin-bottom:1.75rem}
  figure{min-height:0;padding-bottom:80%}
}
</style>
</head>
<body>
<main>
<section class="announcement" aria-labelledby="title">
<div class="brand"><img src="/images/brand/julie-fleur-original.png" alt="Julie Fleur" width="1320" height="1597"></div>
<h1 id="title">Binnenkort online</h1>
<p>Achter de schermen wordt gewerkt aan de nieuwe webshop van Julie Fleur.</p>
<p>Volg Julie Fleur alvast op Instagram.</p>
<nav aria-label="Contact"><a href="https://www.instagram.com/juliefleur.nl/">Instagram</a><a href="mailto:info@juliefleur.nl">E-mail Fleur</a></nav>
</section>
<figure><img src="/images/hero/naamketting-1100.webp" srcset="/images/hero/naamketting-560.webp 560w, /images/hero/naamketting-1100.webp 1100w" sizes="(max-width: 700px) 100vw, 50vw" width="1100" height="1467" fetchpriority="high" alt="Zilverkleurige naamketting op het roze kaartje van Julie Fleur"></figure>
</main>
</body>
</html>`;
  writeFileSync("out/index.html", page);
  writeFileSync("out/404.html", page);
  writeFileSync("out/robots.txt", "User-agent: *\nDisallow: /\n");
}
