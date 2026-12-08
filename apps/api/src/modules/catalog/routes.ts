import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { idFromSlug } from "../../lib/slug.js";
import type { CatalogService } from "./service.js";
import { PRODUCT_SORTS } from "./types.js";

const productQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  category: z.coerce.number().int().positive().optional(),
  tag: z.coerce.number().int().positive().optional(),
  brand: z
    .string()
    .regex(/^[a-z0-9-]{1,40}$/)
    .optional(),
  promo: z
    .enum(["1", "true"])
    .transform(() => true)
    .optional(),
  minPrice: z.coerce.number().int().nonnegative().optional(),
  maxPrice: z.coerce.number().int().nonnegative().optional(),
  sort: z.enum(PRODUCT_SORTS).default("name"),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(48).default(24),
});

/** Les navigateurs et Cloudflare peuvent garder la réponse 1 minute. */
const CACHE_HEADER = "public, max-age=60, stale-while-revalidate=300";

export async function catalogRoutes(app: FastifyInstance, { catalog }: { catalog: CatalogService }) {
  app.get("/products", async (request, reply) => {
    const parsed = productQuerySchema.safeParse(request.query);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Paramètres invalides", details: parsed.error.flatten().fieldErrors });
    }
    reply.header("Cache-Control", CACHE_HEADER);
    return catalog.listProducts(parsed.data);
  });

  app.get<{ Params: { slug: string } }>("/products/:slug", async (request, reply) => {
    const id = idFromSlug(request.params.slug);
    const product = id === null ? null : await catalog.getProduct(id);
    if (!product) return reply.code(404).send({ error: "Produit introuvable ou en rupture de stock" });
    reply.header("Cache-Control", CACHE_HEADER);
    return product;
  });

  app.get<{ Params: { slug: string } }>("/products/:slug/optional", async (request, reply) => {
    const id = idFromSlug(request.params.slug);
    const optional = id === null ? null : await catalog.getOptionalProducts(id);
    if (!optional) return reply.code(404).send({ error: "Produit introuvable" });
    reply.header("Cache-Control", CACHE_HEADER);
    return optional;
  });

  app.get<{ Params: { slug: string } }>("/products/:slug/reviews", async (request, reply) => {
    const id = idFromSlug(request.params.slug);
    const reviews = id === null ? null : await catalog.getReviews(id);
    if (!reviews) return reply.code(404).send({ error: "Produit introuvable" });
    reply.header("Cache-Control", CACHE_HEADER);
    return reviews;
  });

  app.get("/categories", async (_request, reply) => {
    reply.header("Cache-Control", CACHE_HEADER);
    return catalog.listCategories();
  });

  app.get<{ Querystring: { category?: string } }>("/brands", async (request, reply) => {
    const category = Number(request.query.category);
    reply.header("Cache-Control", CACHE_HEADER);
    return catalog.listBrands(Number.isInteger(category) && category > 0 ? category : undefined);
  });

  app.get("/tags", async (_request, reply) => {
    reply.header("Cache-Control", CACHE_HEADER);
    return catalog.listTags();
  });
}
