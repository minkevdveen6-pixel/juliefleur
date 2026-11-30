"use client";

import { useEffect, useState } from "react";
import { SiteLink } from "./site-link";
import styles from "./ecwid-store.module.css";

type Card = { id: number; name: string; price: string; image?: string; soldOut: boolean };
type Detail = Pick<Card, "id" | "name" | "price"> & {
  description: string[]; images: string[];
  options: { title: string; required: boolean; values: string[] }[];
};
type Catalog = { products?: Card[]; product?: Detail };

export function PrivateCatalog({ categoryId, productId, main, search }: { categoryId?: number; productId?: string; main?: boolean; search?: boolean }) {
  const [state, setState] = useState<Catalog | "error" | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [term, setTerm] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    const timeout = setTimeout(() => { setState("error"); controller.abort(); }, 8500);
    const query = productId ? `?product=${productId}` : categoryId ? `?category=${categoryId}` : "";
    fetch(`/api/private-catalog${query}`, { signal: controller.signal, cache: "no-store" })
      .then(async response => {
        if (!response.ok) throw new Error("Catalog unavailable");
        const data: Catalog = await response.json();
        if (!controller.signal.aborted) setState(data);
      })
      .catch(() => { if (!controller.signal.aborted) setState("error"); })
      .finally(() => clearTimeout(timeout));
    return () => { clearTimeout(timeout); controller.abort(); };
  }, [attempt, categoryId, productId]);

  if (state === "error") return <div className={styles.error} role="alert">
    <h2>De catalogus is even niet bereikbaar</h2>
    <p>Ecwid kon de producten niet ophalen.</p>
    <button type="button" className="button button-small" onClick={() => { setState(null); setAttempt(value => value + 1); }}>Probeer opnieuw</button>
  </div>;
  if (!state) return <p className={styles.status} role="status">Producten ophalen…</p>;
  if (state.product) {
    const product = state.product;
    return <article className={styles.privateProduct}>
      <div className={styles.privatePictures}>
        {product.images.map((image, index) => (
          // The original image is already served by Ecwid’s image CDN.
          // eslint-disable-next-line @next/next/no-img-element
          <img key={image} src={image} alt={product.name} loading={index ? "lazy" : "eager"} width={560} height={560} />
        ))}
      </div>
      <div>
        <h1>{product.name}</h1>
        <p className={styles.privatePrice}>{product.price}</p>
        {product.options.length > 0 && <section aria-label="Productopties">
          <h2>Personalisatie</h2>
          {product.options.map((option, index) => <div key={index}>
            <p>{option.title}{option.required ? " (verplicht)" : ""}</p>
            {option.values.length > 0 && <details><summary>Bekijk de keuzes</summary><ul>{option.values.map(value => <li key={value}>{value}</li>)}</ul></details>}
          </div>)}
        </section>}
        <SiteLink className="button button-small" href={`/winkel/?native=1&product=${product.id}`}>Samenstellen in Ecwid</SiteLink>
        {product.description.length > 0 && <details className="faq-item"><summary>Productinformatie</summary>{product.description.map((line, index) => <p key={index}>{line}</p>)}</details>}
      </div>
    </article>;
  }
  const products = state.products?.filter(product => product.name.toLocaleLowerCase("nl").includes(term.trim().toLocaleLowerCase("nl")));
  return <>
    {main && <h1>Alle producten</h1>}
    {search && <div className="contact-field"><label htmlFor="private-catalog-search">Zoek op productnaam</label><input id="private-catalog-search" type="search" value={term} onChange={event => setTerm(event.target.value)} /></div>}
    {products?.length ? <ul className={styles.privateGrid}>
      {products.map(product => <li key={product.id}>
        <SiteLink href={`/winkel/?product=${product.id}`}>
          {product.image && (
            // The original image is already served by Ecwid’s image CDN.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={product.image} alt="" width={320} height={320} loading="lazy" />
          )}
          <span>{product.name}</span>
          {product.price && <small>{product.price}</small>}
          {product.soldOut && <small>Uitverkocht</small>}
        </SiteLink>
      </li>)}
    </ul> : <p>{search && term ? "Geen producten gevonden." : "Er zijn op dit moment geen producten in deze collectie."}</p>}
  </>;
}

export function PrivateStore({ categoryId, main, native }: { categoryId?: number; main?: boolean; native: React.ReactNode }) {
  const [route, setRoute] = useState<{ product?: string; native: boolean }>();
  useEffect(() => {
    function update() {
      const { search, hash } = window.location;
      const query = new URLSearchParams(search);
      const path = hash.match(/(?:\/p\/|[-]p)([1-9]\d{0,11})(?:$|[/?&])/);
      const requested = query.get("product") ?? path?.[1];
      setRoute({
        product: requested && /^[1-9]\d{0,11}$/.test(requested) ? requested : undefined,
        native: query.get("native") === "1" || (main === true && /^#!\/~\//.test(hash)),
      });
    }
    update();
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, [main]);
  if (!route) return <p className={styles.status} role="status">Producten ophalen…</p>;
  return route.native ? native : <PrivateCatalog key={route.product ?? categoryId ?? "shop"} productId={route.product} categoryId={categoryId} main={main} />;
}
