import { renameSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { buildClosedStorefront } from "./closed-storefront.mjs";
import { reviewEnvironment } from "./review-environment.mjs";

const closed = process.env.VERCEL_ENV === "production" && process.env.JULIE_FLEUR_SHOP_OPEN !== "true";
rmSync("private-preview-files", { recursive: true, force: true });
// Alleen de vrijgegeven productiecatalogus staat open voor indexering.
const environment = reviewEnvironment(closed ? {
  ...process.env,
  VERCEL_ENV: "preview",
  ECWID_PREVIEW_ENABLED: "true",
  ECWID_CATALOG_READY: "true",
  NEXT_PUBLIC_ECWID_STORE_ID: "145090752",
} : process.env);
if (closed) environment.NEXT_PUBLIC_JULIE_PRIVATE_BUILD = "true";
console.log(`Beoordelingsbuild: https://juliefleur.nl · ${environment.NEXT_PUBLIC_SITE_INDEXABLE==="true"?"indexeerbaar":"noindex"} · Ecwid ${environment.NEXT_PUBLIC_ECWID_CATALOG_PUBLISHED==="true"?"live catalogus":environment.NEXT_PUBLIC_ECWID_PREVIEW==="true"?"Preview":"uit"}.`);
const result=spawnSync(process.execPath,["node_modules/next/dist/bin/next","build"],{stdio:"inherit",env:{...process.env,...environment}});
if(result.error)throw result.error;
if (result.status !== 0) process.exit(result.status ?? 1);
if (closed) {
  renameSync("out", "private-preview-files");
  buildClosedStorefront();
  console.log("Coming soon · winkelbestanden uitsluitend in de beveiligde functie.");
}
