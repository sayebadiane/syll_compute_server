import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { CatalogService } from "../catalog/service.js";
import { quoteCart } from "./quote.js";
import { cartItemsSchema } from "./schema.js";

const quoteBodySchema = z.object({ items: cartItemsSchema });

/** POST /api/cart/quote : recalcule un panier avec les prix et stocks du catalogue. */
export async function cartRoutes(app: FastifyInstance, { catalog }: { catalog: CatalogService }) {
  app.post("/cart/quote", async (request, reply) => {
    const parsed = quoteBodySchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Panier invalide", details: parsed.error.flatten().fieldErrors });
    }
    const { products } = await catalog.getCatalog();
    return quoteCart(parsed.data.items, new Map(products.map((p) => [p.id, p])));
  });
}
