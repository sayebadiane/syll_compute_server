import type { APIRoute } from "astro";
import { absoluteUrl } from "../lib/seo";

export const GET: APIRoute = () =>
  new Response(
    `User-agent: *
Disallow: /panier
Disallow: /commande
Allow: /

Sitemap: ${absoluteUrl("/sitemap.xml")}
`,
    { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=86400" } },
  );
