import { matchTerms, queryTerms } from "../../lib/search.js";
import { slugify } from "../../lib/slug.js";
import type { Brand, Catalog, CatalogSource, Category, Product, ProductPage, ProductSort, Review, Tag } from "./types.js";

/** « HP » -> « hp », « Hewlett Packard » -> « hewlett-packard » */
export const brandSlug = (name: string) => slugify(name, 0).replace(/-0$/, "");

export interface ProductQuery {
  q?: string;
  category?: number;
  /** Étiquette (ex. « Venant »). */
  tag?: number;
  /** Seulement les produits en promotion. */
  promo?: boolean;
  /** Slug de marque (« hp », « lenovo »…). */
  brand?: string;
  minPrice?: number;
  maxPrice?: number;
  sort: ProductSort;
  page: number;
  limit: number;
}

export class CatalogUnavailableError extends Error {
  constructor(cause: unknown) {
    super("Catalogue indisponible", { cause });
    this.name = "CatalogUnavailableError";
  }
}

const SORTERS: Record<ProductSort, (a: Product, b: Product) => number> = {
  name: (a, b) => a.name.localeCompare(b.name, "fr"),
  popular: (a, b) => b.popularity - a.popularity || b.updatedAt.localeCompare(a.updatedAt),
  price_asc: (a, b) => a.price - b.price,
  price_desc: (a, b) => b.price - a.price,
  newest: (a, b) => b.updatedAt.localeCompare(a.updatedAt),
};

interface Options {
  ttlMs: number;
  /** Durée du cache des avis (plus courte que celle du catalogue). */
  reviewsTtlMs?: number;
  now?: () => number;
  onRefreshError?: (err: unknown) => void;
}

/**
 * Catalogue complet gardé en mémoire et rafraîchi après `ttlMs`.
 * Si Odoo ne répond pas, on continue de servir la dernière version connue.
 */
export function createCatalogService(source: CatalogSource, { ttlMs, now = Date.now, onRefreshError, reviewsTtlMs = 60_000 }: Options) {
  let cached: { catalog: Catalog; expiresAt: number } | null = null;
  let inFlight: Promise<Catalog> | null = null;

  function refresh(): Promise<Catalog> {
    inFlight ??= source
      .fetchCatalog()
      .then((catalog) => {
        cached = { catalog, expiresAt: now() + ttlMs };
        return catalog;
      })
      .finally(() => {
        inFlight = null;
      });
    return inFlight;
  }

  async function getCatalog(): Promise<Catalog> {
    if (cached && now() < cached.expiresAt) return cached.catalog;
    try {
      return await refresh();
    } catch (err) {
      if (cached) {
        onRefreshError?.(err);
        return cached.catalog;
      }
      throw new CatalogUnavailableError(err);
    }
  }

  // Avis : cache court et séparé. En cas d'erreur, on garde la dernière liste connue (ou celle du catalogue).
  let reviewsCache: { value: Map<number, Review[]>; expiresAt: number } | null = null;
  let reviewsInFlight: Promise<Map<number, Review[]>> | null = null;
  async function freshReviews(): Promise<Map<number, Review[]> | null> {
    if (!source.fetchReviews) return null;
    if (reviewsCache && now() < reviewsCache.expiresAt) return reviewsCache.value;
    reviewsInFlight ??= source
      .fetchReviews()
      .then((value) => {
        reviewsCache = { value, expiresAt: now() + reviewsTtlMs };
        return value;
      })
      .finally(() => {
        reviewsInFlight = null;
      });
    try {
      return await reviewsInFlight;
    } catch (err) {
      onRefreshError?.(err);
      return reviewsCache?.value ?? null;
    }
  }

  return {
    getCatalog,

    async listProducts(query: ProductQuery): Promise<ProductPage> {
      const { products, categories, tags } = await getCatalog();

      let filtered = products.filter((p) => {
        if (query.category !== undefined && !p.categoryIds.includes(query.category)) return false;
        if (query.tag !== undefined && !p.tagIds.includes(query.tag)) return false;
        if (query.promo && p.compareAtPrice === null) return false;
        if (query.brand && (!p.brand || brandSlug(p.brand) !== query.brand)) return false;
        if (query.minPrice !== undefined && p.price < query.minPrice) return false;
        if (query.maxPrice !== undefined && p.price > query.maxPrice) return false;
        return true;
      });

      let approximate = false;
      const terms = query.q ? queryTerms(query.q) : [];
      if (terms.length) {
        const categoryNames = new Map(categories.map((c) => [c.id, c.name]));
        const tagNames = new Map(tags.map((t) => [t.id, t.name]));
        const scored = filtered.map((p) => ({
          product: p,
          ...matchTerms(
            {
              title: `${p.name} ${p.brand ?? ""} ${p.reference ?? ""}`,
              body: [
                ...p.categoryIds.map((id) => categoryNames.get(id)),
                ...p.tagIds.map((id) => tagNames.get(id)),
                p.description,
                p.details,
              ]
                .filter(Boolean)
                .join(" "),
            },
            terms,
          ),
        }));
        // Tous les mots trouvés ; sinon, à défaut, les produits qui en contiennent au moins un.
        let hits = scored.filter((s) => s.matched === terms.length);
        if (hits.length === 0) {
          hits = scored.filter((s) => s.matched > 0);
          approximate = hits.length > 0;
        }
        // Tri par défaut d'une recherche : pertinence (puis nom) ; un tri choisi (prix…) reste prioritaire.
        hits.sort((a, b) =>
          query.sort === "name" ? b.matched - a.matched || b.score - a.score || SORTERS.name(a.product, b.product) : 0,
        );
        filtered = hits.map((s) => s.product);
        if (query.sort !== "name") filtered.sort(SORTERS[query.sort]);
      } else {
        filtered.sort(SORTERS[query.sort]);
      }

      const start = (query.page - 1) * query.limit;
      return {
        items: filtered.slice(start, start + query.limit),
        total: filtered.length,
        page: query.page,
        pageCount: Math.max(1, Math.ceil(filtered.length / query.limit)),
        ...(approximate && { approximate }),
      };
    },

    async getProduct(id: number): Promise<Product | null> {
      const { products } = await getCatalog();
      return products.find((p) => p.id === id) ?? null;
    },

    /**
     * Produits optionnels d'un produit, à proposer en complément : les accessoires (autre catégorie)
     * d'abord, puis les autres, dans l'ordre choisi dans Odoo.
     */
    async getOptionalProducts(productId: number, limit = 8): Promise<Product[] | null> {
      const { products } = await getCatalog();
      const product = products.find((p) => p.id === productId);
      if (!product) return null;
      const byId = new Map(products.map((p) => [p.id, p]));
      const sameCategory = (p: Product) => p.categoryIds.some((id) => product.categoryIds.includes(id));
      return product.optionalIds
        .map((id) => byId.get(id))
        .filter((p): p is Product => p !== undefined)
        .sort((a, b) => Number(sameCategory(a)) - Number(sameCategory(b)))
        .slice(0, limit);
    },

    /** Catégories contenant au moins un produit en stock. */
    async listCategories(): Promise<Category[]> {
      const { categories } = await getCatalog();
      return categories.filter((c) => c.productCount > 0);
    },

    /** Avis publiés d'un produit (du plus récent au plus ancien). */
    async getReviews(productId: number): Promise<Review[] | null> {
      const { products, reviews } = await getCatalog();
      const product = products.find((p) => p.id === productId);
      if (!product) return null;
      return ((await freshReviews()) ?? reviews).get(product.templateId) ?? [];
    },

    /** Marques présentes en stock (dans une catégorie si précisée), de la plus fournie à la moins fournie. */
    async listBrands(category?: number): Promise<Brand[]> {
      const { products } = await getCatalog();
      const counts = new Map<string, Brand>();
      for (const p of products) {
        if (!p.brand || (category !== undefined && !p.categoryIds.includes(category))) continue;
        const slug = brandSlug(p.brand);
        const entry = counts.get(slug) ?? { slug, name: p.brand, productCount: 0 };
        entry.productCount++;
        counts.set(slug, entry);
      }
      return [...counts.values()].sort((a, b) => b.productCount - a.productCount || a.name.localeCompare(b.name, "fr"));
    },

    /** Étiquettes portées par au moins un produit en stock. */
    async listTags(): Promise<Tag[]> {
      const { tags } = await getCatalog();
      return tags.filter((t) => t.productCount > 0);
    },
  };
}

export type CatalogService = ReturnType<typeof createCatalogService>;
