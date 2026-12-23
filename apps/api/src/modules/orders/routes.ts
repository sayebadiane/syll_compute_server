import rateLimit from "@fastify/rate-limit";
import { type CartQuote, ORDER_CODE_PATTERN, type OrderConflictReason, PAYMENT_METHODS, SENEGAL_REGIONS } from "@syll/shared";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import { normalizeSenegalPhone } from "../../lib/phone.js";
import { cartItemsSchema } from "../cart/schema.js";
import { CartChangedError, OrderCodeConflictError, type OrderService, PriceChangedError } from "./service.js";

/** Texte saisi par le client : espaces superflus retirés, caractères de contrôle interdits. */
const text = (min: number, max: number) =>
  z
    .string({ required_error: "Champ obligatoire", invalid_type_error: "Champ obligatoire" })
    .trim()
    .min(min, min > 1 ? `Au moins ${min} caractères` : "Champ obligatoire")
    .max(max, `${max} caractères maximum`)
    .refine((s) => !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(s), "Caractères non autorisés");

const orderSchema = z
  .object({
    code: z.string().regex(ORDER_CODE_PATTERN),
    customer: z.object({
      name: text(2, 80),
      phone: z
        .string()
        .transform((v, ctx) => normalizeSenegalPhone(v) ?? (ctx.addIssue({ code: "custom", message: "Numéro sénégalais invalide" }), z.NEVER)),
    }),
    delivery: z.object({
      region: z.enum(SENEGAL_REGIONS, { message: "Choisissez votre région" }),
      city: text(2, 80),
      address: text(3, 200),
    }),
    paymentMethod: z.enum(PAYMENT_METHODS),
    note: text(1, 500).optional(),
    items: cartItemsSchema,
    expectedTotal: z.number().int().nonnegative(),
  });

/** Champs en erreur, sous forme « customer.phone » -> message, pour réafficher le formulaire. */
function fieldErrors(error: z.ZodError): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const issue of error.issues) errors[issue.path.join(".")] ??= issue.message;
  return errors;
}

/**
 * Seul le serveur du site appelle /api (Caddy n'expose que /img au public) : l'IP réelle du
 * client est transmise par le site dans X-Client-IP.
 */
const clientKey = (request: FastifyRequest) => String(request.headers["x-client-ip"] ?? request.ip);

export async function orderRoutes(app: FastifyInstance, { orders, rateLimitMax }: { orders: OrderService; rateLimitMax: number }) {
  await app.register(rateLimit, {
    max: rateLimitMax,
    timeWindow: "10 minutes",
    keyGenerator: clientKey,
    errorResponseBuilder: () => ({
      statusCode: 429,
      error: "Trop de commandes en peu de temps. Réessayez dans quelques minutes ou contactez-nous sur WhatsApp.",
    }),
  });

  const conflict = (reason: OrderConflictReason, error: string, quote?: CartQuote) => ({ error, reason, quote });

  app.post("/orders", async (request, reply) => {
    const parsed = orderSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Formulaire incomplet", fields: fieldErrors(parsed.error) });
    }

    try {
      const result = await orders.placeOrder(parsed.data);
      request.log.info({ reference: result.reference, total: result.total }, "commande créée");
      return reply.code(201).send(result);
    } catch (err) {
      if (err instanceof CartChangedError) {
        return reply.code(409).send(conflict("unavailable", "Certains produits ne sont plus disponibles", err.quote));
      }
      if (err instanceof PriceChangedError) {
        return reply.code(409).send(conflict("price_changed", "Le prix a changé", err.quote));
      }
      if (err instanceof OrderCodeConflictError) {
        return reply.code(409).send(conflict("code_conflict", "Ce numéro de commande est déjà utilisé."));
      }
      throw err;
    }
  });
}
