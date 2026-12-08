import type { APIRoute } from "astro";
import { api, ApiUnavailableError } from "../lib/api";
import { formatPrice, imageUrl, tagLabel } from "../lib/format";

export interface SearchSuggestion {
  name: string;
  url: string;
  price: string;
  image: string | null;
  badge: string | null;
}

export interface SearchSuggestions {
  items: SearchSuggestion[];
  total: number;
  approximate: boolean;
  /** Page complète des résultats. */
  searchUrl: string;
}

const MAX_SUGGESTIONS = 6;

/** GET /recherche.json?q=… : suggestions pour la recherche instantanée de l'en-tête. */
export const GET: APIRoute = async ({ url }) => {
  const q = url.searchParams.get("q")?.trim().slice(0, 100) ?? "";
  const searchUrl = `/catalogue?q=${encodeURIComponent(q)}`;
  if (q.length < 2) return Response.json({ items: [], total: 0, approximate: false, searchUrl } satisfies SearchSuggestions);

  try {
    const [page, tags] = await Promise.all([api.listProducts({ q, limit: MAX_SUGGESTIONS }), api.listTags()]);
    const body: SearchSuggestions = {
      items: page.items.map((p) => ({
        name: p.name,
        url: `/produit/${p.slug}`,
        price: formatPrice(p.price),
        image: p.hasImage ? imageUrl(p, 200) : null,
        badge: tagLabel(tags.find((t) => p.tagIds.includes(t.id))?.name ?? "") || null,
      })),
      total: page.total,
      approximate: page.approximate ?? false,
      searchUrl,
    };
    return Response.json(body, { headers: { "Cache-Control": "public, max-age=60" } });
  } catch (err) {
    if (err instanceof ApiUnavailableError) return Response.json({ error: "indisponible" }, { status: 503 });
    throw err;
  }
};
