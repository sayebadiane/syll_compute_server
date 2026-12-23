import { buildApp } from "./app.js";
import { loadConfig } from "./config/env.js";
import { createOdooCatalogSource } from "./modules/catalog/odoo-source.js";
import { createCatalogService } from "./modules/catalog/service.js";
import { createOdooImageSource } from "./modules/images/odoo-source.js";
import { createImageService } from "./modules/images/service.js";
import { createOdooOrderGateway } from "./modules/orders/gateway.js";
import { createOrderService } from "./modules/orders/service.js";
import { createOdooReviewGateway } from "./modules/reviews/odoo-reviews.js";
import { createOdooClient } from "./odoo/client.js";

const config = loadConfig();
const odoo = createOdooClient({ url: config.ODOO_URL, db: config.ODOO_DB, apiKey: config.ODOO_API_KEY });

// Déclarée avant son affectation : les rappels ci-dessous la lisent (app?.log) une fois le serveur construit.
// eslint-disable-next-line prefer-const
let app: ReturnType<typeof buildApp> | undefined;
const catalogSource = createOdooCatalogSource(odoo, {
  promoPricelist: config.PROMO_PRICELIST,
  onOptionalError: (what, err) => app?.log.warn({ err }, `lecture des ${what} impossible, catalogue servi sans`),
});
const catalog = createCatalogService(catalogSource, {
  ttlMs: config.CATALOG_CACHE_TTL * 1000,
  onRefreshError: (err) => app?.log.warn({ err }, "rafraîchissement du catalogue échoué, ancienne version servie"),
});
const images = createImageService(createOdooImageSource(odoo), catalog);
const orders = createOrderService(createOdooOrderGateway(odoo, { promoPricelist: config.PROMO_PRICELIST }), {
  warn: (obj, msg) => app?.log.warn(obj, msg),
});

app = buildApp({ config, catalog, images, orders, reviews: createOdooReviewGateway(odoo) });

try {
  await app.listen({ port: config.PORT, host: config.HOST });
} catch (err) {
  app.log.error(err);
  process.exit(1);
}
