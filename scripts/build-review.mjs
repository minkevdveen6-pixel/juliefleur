import { spawnSync } from "node:child_process";
import { buildClosedStorefront } from "./closed-storefront.mjs";
import { reviewEnvironment } from "./review-environment.mjs";

if (process.env.VERCEL_ENV === "production" && process.env.JULIE_FLEUR_SHOP_OPEN !== "true") {
  buildClosedStorefront();
  console.log("Coming soon · publieke winkelroutes zijn niet geëxporteerd.");
  process.exit(0);
}

// Alleen de vrijgegeven productiecatalogus staat open voor indexering.
const environment=reviewEnvironment(process.env);
console.log(`Beoordelingsbuild: https://juliefleur.nl · ${environment.NEXT_PUBLIC_SITE_INDEXABLE==="true"?"indexeerbaar":"noindex"} · Ecwid ${environment.NEXT_PUBLIC_ECWID_CATALOG_PUBLISHED==="true"?"live catalogus":environment.NEXT_PUBLIC_ECWID_PREVIEW==="true"?"Preview":"uit"}.`);
const result=spawnSync(process.execPath,["node_modules/next/dist/bin/next","build"],{stdio:"inherit",env:{...process.env,...environment}});
if(result.error)throw result.error;
process.exit(result.status??1);
