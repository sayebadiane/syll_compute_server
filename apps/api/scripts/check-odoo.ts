/**
 * Étape 0 : vérifie la connexion à Odoo, en lecture seule.
 * Usage : pnpm check-odoo
 */
import { loadConfig } from "../src/config/env.js";
import { createOdooClient, OdooError } from "../src/odoo/client.js";

const REQUIRED_MODELS = ["product.template", "product.product", "pos.category", "res.partner", "account.move"];

const config = loadConfig();
const odoo = createOdooClient({ url: config.ODOO_URL, db: config.ODOO_DB, apiKey: config.ODOO_API_KEY });

try {
  const ctx = await odoo.call<{ lang: string; tz: string; uid: number }>("res.users", "context_get");
  console.log(`✔ Connecté à ${config.ODOO_URL} (base ${config.ODOO_DB}), utilisateur #${ctx.uid}, ${ctx.lang}, ${ctx.tz}`);

  for (const model of REQUIRED_MODELS) {
    try {
      const count = await odoo.searchCount(model, []);
      console.log(`✔ ${model.padEnd(18)} accessible (${count} enregistrements)`);
    } catch (err) {
      console.log(`✘ ${model.padEnd(18)} ${(err as Error).message}`);
    }
  }

  const products = await odoo.searchRead<{ id: number; name: string; list_price: number; free_qty: number }>(
    "product.product",
    [["sale_ok", "=", true], ["is_storable", "=", true]],
    ["name", "list_price", "free_qty"],
    { limit: 5, order: "name" },
  );
  console.log("\nProduits stockables :");
  for (const p of products) {
    console.log(`  #${p.id} ${p.name} — ${p.list_price.toLocaleString("fr-FR")} FCFA — stock ${p.free_qty}`);
  }
} catch (err) {
  if (err instanceof OdooError && err.status === 401) {
    console.error("✘ Clé API refusée (401). Vérifiez ODOO_API_KEY.");
  } else {
    console.error(`✘ ${(err as Error).message}`);
  }
  process.exit(1);
}
