import rateLimit from "@fastify/rate-limit";
import { MAX_RATING, MIN_RATING } from "@syll/shared";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import { formatSenegalPhone, normalizeSenegalPhone } from "../../lib/phone.js";
import type { CatalogService } from "../catalog/service.js";
import { publicAuthorName, type ReviewGateway, reviewSubject } from "./odoo-reviews.js";

const reviewSchema = z.object({
  productId: z.number().int().positive(),
  name: z.string({ required_error: "Champ obligatoire" }).trim().min(2, "Au moins 2 caractères").max(60),
  phone: z
    .string({ required_error: "Champ obligatoire" })
    .transform((v, ctx) => normalizeSenegalPhone(v) ?? (ctx.addIssue({ code: "custom", message: "Numéro sénégalais invalide" }), z.NEVER)),
  rating: z.number({ invalid_type_error: "Choisissez une note" }).int().min(MIN_RATING, "Choisissez une note").max(MAX_RATING),
  comment: z
    .string({ required_error: "Champ obligatoire" })
    .trim()
    .min(10, "Au moins 10 caractères")
    .max(1000, "1000 caractères maximum")
    .refine((s) => !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(s), "Caractères non autorisés"),
});

const clientKey = (request: FastifyRequest) => String(request.headers["x-client-ip"] ?? request.ip);

/** POST /api/reviews : avis client, déposé dans Odoo en attente de validation par le vendeur. */
export async function reviewRoutes(
  app: FastifyInstance,
  { catalog, reviews }: { catalog: CatalogService; reviews: ReviewGateway },
) {
  await app.register(rateLimit, {
    max: 3,
    timeWindow: "1 hour",
    keyGenerator: clientKey,
    errorResponseBuilder: () => ({ statusCode: 429, error: "Trop d'avis envoyés. Réessayez plus tard." }),
  });

  app.post("/reviews", async (request, reply) => {
    const parsed = reviewSchema.safeParse(request.body);
    if (!parsed.success) {
      const fields: Record<string, string> = {};
      for (const issue of parsed.error.issues) fields[issue.path.join(".")] ??= issue.message;
      return reply.code(400).send({ error: "Avis incomplet", fields });
    }
    const { productId, name, phone, rating, comment } = parsed.data;
    const product = await catalog.getProduct(productId);
    if (!product) return reply.code(404).send({ error: "Produit introuvable" });

    const verified = await reviews.hasPurchased(phone, product.templateId);
    await reviews.postReview(
      product.templateId,
      reviewSubject(rating, publicAuthorName(name), verified),
      `${comment}\n\nTéléphone : ${formatSenegalPhone(phone)} — ${name} (non publié)`,
    );
    request.log.info({ productId, rating, verified }, "avis reçu");
    return reply.code(201).send({ status: "pending", verified });
  });
}
