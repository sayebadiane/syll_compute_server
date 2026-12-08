import type { Product } from "@syll/shared";
import type { APIRoute } from "astro";
import { api } from "../lib/api";
import { INFO_PAGES } from "../lib/info-pages";
import { absoluteUrl } from "../lib/seo";

const escapeXml = (s: string) => s.replace(/[<>&'"]/g, (c) => `&#${c.charCodeAt(0)};`);

/** « 2026-11-25 19:07:39 » (UTC, format Odoo) -> « 2026-11-25 ». */
const day = (odooDate: string) => odooDate.slice(0, 10);

/** Plan du site pour Google : accueil, catalogue, catégories et tous les produits en stock. */
export const GET: APIRoute = async () => {
  const categories = await api.listCategories();
  const products: Product[] = [];
  for (let page = 1; ; page++) {
    const result = await api.listProducts({ page, limit: 48, sort: "newest" });
    products.push(...result.items);
    if (page >= result.pageCount) break;
  }

  const urls = [
    { loc: absoluteUrl("/"), lastmod: products[0] && day(products[0].updatedAt) },
    { loc: absoluteUrl("/catalogue") },
    ...categories.map((c) => ({ loc: absoluteUrl(`/categorie/${c.slug}`) })),
    ...INFO_PAGES.map((page) => ({ loc: absoluteUrl(page.path) })),
    ...products.map((p) => ({ loc: absoluteUrl(`/produit/${p.slug}`), lastmod: day(p.updatedAt) })),
  ];

  const body = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${escapeXml(u.loc)}</loc>${u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ""}</url>`).join("\n")}
</urlset>
`;
  return new Response(body, {
    headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=3600" },
  });
};
