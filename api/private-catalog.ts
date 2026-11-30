import type { IncomingMessage, ServerResponse } from "node:http";
import { load } from "cheerio";
import categories from "../src/data/ecwid-categories.json" with { type: "json" };
import { isSampleProduct } from "../src/lib/ecwid-integration.ts";
import { hasPreviewSession } from "../server/preview-session.ts";

const storeId = 145090752;
const categoryIds = new Set(Object.values(categories));
const assetHost = "d2j6dbq0eux0bg.cloudfront.net";
type Card = { id: number; name: string; price: string; image?: string; soldOut: boolean };

function productImage(value: string | undefined) {
  if (!value) return;
  try {
    const url = new URL(value);
    if (url.protocol === "https:" && url.hostname === assetHost &&
        url.pathname.startsWith(`/images/${storeId}/products/`)) return url.href;
  } catch { /* Alleen geldige Ecwid-productafbeeldingen. */ }
}

async function snapshot(path: string) {
  const response = await fetch(`https://storefront.ecwid.com/${path}/static-code?lang=nl&limit=100`, {
    signal: AbortSignal.timeout(6500), redirect: "error",
  });
  if (!response.ok) throw new Error("Ecwid response unavailable");
  const { htmlCode } = await response.json() as { htmlCode?: unknown };
  if (typeof htmlCode !== "string" || !htmlCode || /class="[^"]*\becwid-maintenance-message\b/.test(htmlCode)) {
    throw new Error("Ecwid storefront unavailable");
  }
  return load(htmlCode);
}

function cards($: ReturnType<typeof load>): Card[] {
  return $(".grid-product__wrap[data-product-id]").toArray().flatMap(node => {
    const card = $(node);
    const id = Number(card.attr("data-product-id"));
    const name = card.find(".grid-product__title-inner").first().text().trim();
    if (!Number.isSafeInteger(id) || id <= 0 || !name || isSampleProduct(id)) return [];
    return [{
      id, name, price: card.find(".grid-product__price-value").first().text().trim(),
      image: productImage(card.find("img.grid-product__picture").attr("src")),
      soldOut: card.find(".grid-product__label--out-of-stock,.ec-label--out-of-stock").length > 0,
    }];
  });
}

async function detail(id: number) {
  const $ = await snapshot(`product-page/${storeId}/${id}`);
  const name = $(".product-details__product-title").first().text().trim();
  if (!name) throw new Error("Ecwid product unavailable");
  const photos = $(".product-details__gallery img, .product-details__photo img").toArray()
    .map(node => productImage($(node).attr("src"))).filter((value): value is string => !!value);
  const description = $(".product-details__product-description").first();
  description.find("script,style,template,iframe").remove();
  description.find("br").replaceWith("\n");
  description.find("p,div,li,h1,h2,h3,h4").append("\n");
  const options = $(".details-product-option").toArray().flatMap(node => {
    const option = $(node);
    const title = option.find(".details-product-option__title").first().text().trim();
    if (!title) return [];
    return [{ title, required: option.find(".marker-required").length > 0,
      values: [...new Set(option.find("select option[value], .form-control__radio-view, .form-control__checkbox-view")
        .map((_, choice) => $(choice).text().trim()).get().filter(Boolean))],
    }];
  });
  return {
    id, name,
    price: $(".product-details__product-price").first().text().trim(),
    description: description.text().split(/\n+/).map(line => line.trim()).filter(Boolean),
    images: [...new Set(photos)], options,
  };
}

type RestProduct = {
  id: number; name: string; enabled: boolean; inStock?: boolean; price?: number;
  defaultDisplayedPriceFormatted?: string; imageUrl?: string; thumbnailUrl?: string;
  originalImageUrl?: string; description?: string;
  galleryImages?: { url?: string }[];
  options?: { name: string; required: boolean; choices?: { text: string }[] }[];
};

async function readEcwid<T>(path: string, token: string): Promise<T> {
  const response = await fetch(`https://app.ecwid.com/api/v3/${storeId}/products${path}`, {
    headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(6500), redirect: "error",
  });
  if (!response.ok) throw new Error("Ecwid catalog access failed");
  return response.json() as Promise<T>;
}

function restCard(product: RestProduct): Card {
  return {
    id: product.id, name: product.name,
    price: product.defaultDisplayedPriceFormatted ?? (typeof product.price === "number"
      ? new Intl.NumberFormat("nl-NL", { style: "currency", currency: "EUR" }).format(product.price) : ""),
    image: productImage(product.imageUrl ?? product.thumbnailUrl),
    soldOut: product.inStock === false,
  };
}

async function restCatalog(token: string, category: string | null) {
  const products: Card[] = [];
  let offset = 0;
  for (;;) {
    const response = await readEcwid<{ items: RestProduct[]; total: number }>(
      `?enabled=true&visibleInStorefront=true&limit=100&offset=${offset}${category ? `&category=${Number(category)}` : ""}`, token,
    );
    products.push(...response.items.filter(product => !isSampleProduct(product.id)).map(restCard));
    offset += response.items.length;
    if (offset >= response.total || !response.items.length) return products;
  }
}

async function restDetail(id: number, token: string) {
  const product = await readEcwid<RestProduct>(`/${id}`, token);
  if (!product.enabled) return null;
  const $ = load(product.description ?? "");
  $("script,style,template,iframe").remove();
  $("br").replaceWith("\n");
  $("p,div,li,h1,h2,h3,h4").append("\n");
  const images = [product.originalImageUrl, product.imageUrl, ...(product.galleryImages ?? []).map(image => image.url)]
    .map(productImage).filter((value): value is string => !!value);
  return {
    ...restCard(product), images: [...new Set(images)],
    description: $("body").text().split(/\n+/).map(line => line.trim()).filter(Boolean),
    options: (product.options ?? []).map(option => ({
      title: option.name, required: option.required, values: (option.choices ?? []).map(choice => choice.text),
    })),
  };
}

export default async function privateCatalog(req: IncomingMessage, res: ServerResponse) {
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("X-Robots-Tag", "noindex, nofollow");
  const reply = (status: number, payload: object = {}) => res.writeHead(status).end(JSON.stringify(payload));
  if (!hasPreviewSession(req.headers.cookie)) return reply(404);
  if (req.method !== "GET") return reply(405);
  const params = new URL(req.url ?? "/", "https://www.juliefleur.nl").searchParams;
  const product = params.get("product");
  const category = params.get("category");
  if (product && (!/^[1-9]\d{0,11}$/.test(product) || category)) return reply(400);
  if (category && !categoryIds.has(Number(category))) return reply(400);
  if (product && isSampleProduct(Number(product))) return reply(404);
  try {
    const token = process.env.ECWID_CATALOG_TOKEN;
    if (token) {
      if (!product) return reply(200, { products: await restCatalog(token, category) });
      const item = await restDetail(Number(product), token);
      return item ? reply(200, { product: item }) : reply(404);
    }
    if (product) return reply(200, { product: await detail(Number(product)) });
    const paths = category ? [`category-page/${storeId}/${Number(category)}`] :
      [`home-page/${storeId}`, ...Array.from(categoryIds, id => `category-page/${storeId}/${id}`)];
    const result = await Promise.all(paths.map(async path => {
      const $ = await snapshot(path);
      if (!$(".ec-store, .grid, .ec-grid").length) throw new Error("Ecwid category unavailable");
      return cards($);
    }));
    return reply(200, { products: [...new Map(result.flat().map(card => [card.id, card])).values()] });
  } catch {
    return reply(502, { message: "Ecwid levert de catalogus momenteel niet. Probeer het opnieuw." });
  }
}
