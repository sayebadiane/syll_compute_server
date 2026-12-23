import Fastify, { type FastifyError } from "fastify";
import type { Config } from "./config/env.js";
import { cartRoutes } from "./modules/cart/routes.js";
import { catalogRoutes } from "./modules/catalog/routes.js";
import { CatalogUnavailableError, type CatalogService } from "./modules/catalog/service.js";
import { imageRoutes } from "./modules/images/routes.js";
import type { ImageService } from "./modules/images/service.js";
import { orderRoutes } from "./modules/orders/routes.js";
import type { OrderService } from "./modules/orders/service.js";
import type { ReviewGateway } from "./modules/reviews/odoo-reviews.js";
import { reviewRoutes } from "./modules/reviews/routes.js";

export interface AppDeps {
  config: Pick<Config, "LOG_LEVEL" | "ORDER_RATE_LIMIT">;
  catalog: CatalogService;
  images: ImageService;
  orders: OrderService;
  reviews: ReviewGateway;
}

export function buildApp({ config, catalog, images, orders, reviews }: AppDeps) {
  const app = Fastify({
    logger: {
      level: config.LOG_LEVEL,
      // Ne jamais journaliser d'en-têtes sensibles.
      redact: ["req.headers.authorization", "req.headers.cookie"],
    },
  });

  // Erreurs inattendues : détail dans les journaux, message neutre pour le navigateur.
  app.setErrorHandler<FastifyError>((err, request, reply) => {
    if (err instanceof CatalogUnavailableError) {
      request.log.error({ err: err.cause }, "catalogue indisponible");
      return reply.code(503).send({ error: "Catalogue momentanément indisponible, réessayez dans un instant." });
    }
    const status = err.statusCode && err.statusCode < 500 ? err.statusCode : 500;
    if (status >= 500) {
      request.log.error({ err }, "erreur serveur");
      return reply.code(500).send({ error: "Erreur interne, réessayez dans un instant." });
    }
    return reply.code(status).send({ error: err.message });
  });

  // Photos servies directement au public : le navigateur ne doit pas en deviner le type.
  app.addHook("onSend", async (_request, reply) => {
    reply.header("X-Content-Type-Options", "nosniff");
  });

  app.get("/health", async () => ({ status: "ok" }));
  app.register(catalogRoutes, { prefix: "/api", catalog });
  app.register(cartRoutes, { prefix: "/api", catalog });
  app.register(orderRoutes, { prefix: "/api", orders, rateLimitMax: config.ORDER_RATE_LIMIT });
  app.register(reviewRoutes, { prefix: "/api", catalog, reviews });
  app.register(imageRoutes, { prefix: "/img", images });

  return app;
}
