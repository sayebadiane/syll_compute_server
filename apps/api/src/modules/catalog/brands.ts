import { normalizeText } from "../../lib/slug.js";
import type { OdooClient } from "../../odoo/client.js";

/** Noms d'attribut Odoo considérés comme « marque » (attribut créé par le vendeur ou fourni par Odoo). */
const BRAND_ATTRIBUTES = ["Brand", "Marque", "manufacturer", "Fabricant"];

/**
 * Marques reconnues dans le nom du produit quand l'attribut n'est pas renseigné.
 * Gammes incluses : « EliteBook 840 » est un HP, « ThinkPad » un Lenovo, « Galaxy » un Samsung…
 */
const KNOWN_BRANDS: [brand: string, pattern: RegExp][] = [
  ["HP", /\b(hp|hewlett|elitebook|probook|zbook|pavilion|envy|omen|spectre|victus)\b/],
  ["Dell", /\b(dell|latitude|inspiron|xps|vostro|precision|alienware)\b/],
  ["Lenovo", /\b(lenovo|thinkpad|ideapad|thinkbook|yoga|legion)\b/],
  ["Apple", /\b(apple|macbook|imac|iphone|ipad|airpods)\b/],
  ["Microsoft", /\b(microsoft|surface)\b/],
  ["Samsung", /\b(samsung|galaxy)\b/],
  ["Asus", /\b(asus|zenbook|vivobook|rog)\b/],
  ["Acer", /\b(acer|aspire|predator|swift|travelmate)\b/],
  ["Toshiba", /\b(toshiba|dynabook|satellite)\b/],
  ["MSI", /\bmsi\b/],
  ["Huawei", /\b(huawei|matebook)\b/],
  ["Xiaomi", /\b(xiaomi|redmi|poco)\b/],
  ["Tecno", /\btecno\b/],
  ["Infinix", /\binfinix\b/],
  ["Itel", /\bitel\b/],
  ["Oppo", /\boppo\b/],
  ["Realme", /\brealme\b/],
  ["Google", /\b(google|pixel)\b/],
  ["Sony", /\b(sony|playstation|ps5)\b/],
  ["LG", /\blg\b/],
  ["Hisense", /\bhisense\b/],
  ["TCL", /\btcl\b/],
  ["JBL", /\bjbl\b/],
  ["Bose", /\bbose\b/],
  ["Anker", /\banker\b/],
  ["Logitech", /\blogitech\b/],
  ["Canon", /\bcanon\b/],
  ["Epson", /\bepson\b/],
];

/** Marque déduite du nom (« hp 840 » -> « HP »), ou null. */
export function detectBrand(name: string): string | null {
  const text = normalizeText(name);
  return KNOWN_BRANDS.find(([, pattern]) => pattern.test(text))?.[0] ?? null;
}

/** Marque saisie dans Odoo (attribut « Brand » / « Marque ») par modèle de produit. */
export async function fetchBrandAttributes(odoo: OdooClient): Promise<Map<number, string>> {
  const lines = await odoo.searchRead<{ product_tmpl_id: [number, string]; value_ids: number[] }>(
    "product.template.attribute.line",
    [["attribute_id.name", "in", BRAND_ATTRIBUTES]],
    ["product_tmpl_id", "value_ids"],
  );
  const valueIds = [...new Set(lines.flatMap((l) => l.value_ids))];
  if (valueIds.length === 0) return new Map();

  const values = await odoo.read<{ id: number; name: string }>("product.attribute.value", valueIds, ["name"]);
  const names = new Map(values.map((v) => [v.id, v.name.trim()]));
  const brands = new Map<number, string>();
  for (const line of lines) {
    const name = line.value_ids.map((id) => names.get(id)).find(Boolean);
    if (name) brands.set(line.product_tmpl_id[0], name);
  }
  return brands;
}
