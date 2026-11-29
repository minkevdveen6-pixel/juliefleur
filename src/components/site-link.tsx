import NextLink from "next/link";
import type { ComponentProps } from "react";
import { ecwid } from "@/lib/site";

// Volledige navigatie voorkomt een achtergebleven Ecwid-widget bij App Router-overgangen.
export function SiteLink(props: ComponentProps<"a"> & { href: string }) {
  const privateHome = process.env.NEXT_PUBLIC_JULIE_PRIVATE_BUILD === "true" && props.href === "/";
  const href = privateHome ? "/preview/shop/" : props.href;
  return ecwid.enabled ? <a {...props} href={href} /> : <NextLink {...props} />;
}
