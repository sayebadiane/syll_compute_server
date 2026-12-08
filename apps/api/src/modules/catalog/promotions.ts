import type { OdooClient } from "../../odoo/client.js";

/**
 * Promotions = règles d'une liste de prix Odoo dont le nom contient « Promo » (configurable).
 * Gérées par le vendeur dans Odoo : prix fixe ou remise en %, par produit, variante ou pour tout
 * le catalogue, avec dates de début et de fin.
 */
export interface PromotionRule {
  scope: "variant" | "product" | "global";
  productId: number | null;
  templateId: number | null;
  kind: "fixed" | "percentage";
  value: number;
  start: Date | null;
  end: Date | null;
}

interface OdooPricelistItem {
  applied_on: "3_global" | "2_product_category" | "1_product" | "0_product_variant";
  product_id: [number, string] | false;
  product_tmpl_id: [number, string] | false;
  compute_price: "fixed" | "percentage" | "formula";
  fixed_price: number;
  percent_price: number;
  date_start: string | false;
  date_end: string | false;
}

const SCOPES = { "0_product_variant": "variant", "1_product": "product", "3_global": "global" } as const;

/** « 2026-12-01 00:00:00 » (UTC, format Odoo) -> Date */
const odooDate = (value: string | false) => (value ? new Date(`${value.replace(" ", "T")}Z`) : null);

export async function fetchPromotionRules(odoo: OdooClient, pricelistName: string): Promise<PromotionRule[]> {
  const pricelists = await odoo.searchRead<{ id: number }>("product.pricelist", [["name", "ilike", pricelistName]], ["id"]);
  if (pricelists.length === 0) return [];

  const items = await odoo.searchRead<OdooPricelistItem>(
    "product.pricelist.item",
    [
      ["pricelist_id", "in", pricelists.map((p) => p.id)],
      // Seules les règles simples sont prises en charge : pas de quantité minimum ni de formule.
      ["min_quantity", "<=", 1],
      ["compute_price", "in", ["fixed", "percentage"]],
      ["applied_on", "in", Object.keys(SCOPES)],
    ],
    ["applied_on", "product_id", "product_tmpl_id", "compute_price", "fixed_price", "percent_price", "date_start", "date_end"],
  );

  return items.map((item) => ({
    scope: SCOPES[item.applied_on as keyof typeof SCOPES],
    productId: item.product_id ? item.product_id[0] : null,
    templateId: item.product_tmpl_id ? item.product_tmpl_id[0] : null,
    kind: item.compute_price as "fixed" | "percentage",
    value: item.compute_price === "fixed" ? item.fixed_price : item.percent_price,
    start: odooDate(item.date_start),
    end: odooDate(item.date_end),
  }));
}

const PRIORITY = { variant: 0, product: 1, global: 2 } as const;

/**
 * Prix promotionnel d'un produit à l'instant `now`, ou null s'il n'est pas en promotion.
 * Comme dans Odoo, la règle la plus précise l'emporte (variante > produit > tout le catalogue).
 * Une « promo » qui ne baisse pas le prix est ignorée.
 */
export function promoPrice(
  product: { id: number; templateId: number | null; listPrice: number },
  rules: PromotionRule[],
  now: Date,
): number | null {
  const rule = rules
    .filter(
      (r) =>
        (!r.start || r.start <= now) &&
        (!r.end || now <= r.end) &&
        (r.scope === "global" ||
          (r.scope === "variant" && r.productId === product.id) ||
          (r.scope === "product" && r.templateId !== null && r.templateId === product.templateId)),
    )
    .sort((a, b) => PRIORITY[a.scope] - PRIORITY[b.scope])[0];
  if (!rule) return null;

  const price = Math.round(rule.kind === "fixed" ? rule.value : product.listPrice * (1 - rule.value / 100));
  return price > 0 && price < Math.round(product.listPrice) ? price : null;
}
