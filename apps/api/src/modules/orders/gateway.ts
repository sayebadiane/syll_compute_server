import { productDisplayName, slugify } from "../../lib/slug.js";
import type { OdooClient } from "../../odoo/client.js";
import type { PricedProduct } from "../cart/quote.js";
import { fetchPromotionRules, promoPrice } from "../catalog/promotions.js";

export interface NewPartner {
  name: string;
  /** Format lisible, ex. « +221 77 123 45 67 ». */
  phone: string;
  street: string;
  city: string | null;
}

export interface ExistingOrder {
  id: number;
  partnerId: number;
  total: number;
  lines: { name: string; quantity: number; lineTotal: number }[];
}

/** Ce dont le service de commande a besoin côté back-office. Odoo aujourd'hui, remplaçable. */
export interface OrderGateway {
  /** Produits vendables lus à l'instant (sans cache) : prix et stock à jour. */
  fetchProducts(ids: number[]): Promise<Map<number, PricedProduct>>;
  findOrder(reference: string): Promise<ExistingOrder | null>;
  findPartnerByPhone(e164: string): Promise<number | null>;
  createPartner(partner: NewPartner): Promise<number>;
  createDraftInvoice(input: {
    partnerId: number;
    reference: string;
    lines: { productId: number; quantity: number; unitPrice: number }[];
    notesHtml: string;
  }): Promise<{ id: number; total: number }>;
}

interface OdooLine {
  name: string | false;
  quantity: number;
  price_total: number;
}

interface GatewayOptions {
  /** Même réglage que le catalogue : la commande applique le prix promo affiché au client. */
  promoPricelist?: string;
  now?: () => Date;
}

export function createOdooOrderGateway(
  odoo: OdooClient,
  { promoPricelist = "Promo", now = () => new Date() }: GatewayOptions = {},
): OrderGateway {
  let senegalId: number | null | undefined;

  async function readLines(moveId: number) {
    const lines = await odoo.searchRead<OdooLine>(
      "account.move.line",
      [["move_id", "=", moveId], ["display_type", "=", "product"]],
      ["name", "quantity", "price_total"],
      { order: "sequence, id" },
    );
    // Le libellé Odoo d'une ligne peut contenir la description de vente : on garde la première ligne.
    return lines.map((l) => ({
      name: (l.name || "").split("\n")[0]!,
      quantity: l.quantity,
      lineTotal: Math.round(l.price_total),
    }));
  }

  return {
    async fetchProducts(ids) {
      // Pas de repli silencieux ici : si les promotions sont illisibles, mieux vaut refuser la
      // commande que facturer un autre prix que celui affiché.
      const [rows, rules] = await Promise.all([
        odoo.searchRead<{
          id: number;
          product_tmpl_id: [number, string] | false;
          display_name: string;
          lst_price: number;
          free_qty: number;
          write_date: string;
        }>(
          "product.product",
          [["id", "in", ids], ["sale_ok", "=", true], ["is_storable", "=", true]],
          ["product_tmpl_id", "display_name", "lst_price", "free_qty", "write_date"],
        ),
        fetchPromotionRules(odoo, promoPricelist),
      ]);
      const at = now();
      return new Map(
        rows.map((r) => [
          r.id,
          {
            id: r.id,
            slug: slugify(productDisplayName(r.display_name), r.id),
            name: productDisplayName(r.display_name),
            price:
              promoPrice(
                { id: r.id, templateId: r.product_tmpl_id ? r.product_tmpl_id[0] : null, listPrice: Math.round(r.lst_price) },
                rules,
                at,
              ) ?? Math.round(r.lst_price),
            stock: Math.max(0, Math.floor(r.free_qty)),
            hasImage: false,
            updatedAt: r.write_date,
          },
        ]),
      );
    },

    async findOrder(reference) {
      const [move] = await odoo.searchRead<{ id: number; partner_id: [number, string] | false; amount_total: number }>(
        "account.move",
        [["ref", "=", reference], ["move_type", "=", "out_invoice"]],
        ["partner_id", "amount_total"],
        { limit: 1 },
      );
      if (!move) return null;
      return {
        id: move.id,
        partnerId: move.partner_id ? move.partner_id[0] : 0,
        total: Math.round(move.amount_total),
        lines: await readLines(move.id),
      };
    },

    async findPartnerByPhone(e164) {
      // phone_sanitized est calculé par Odoo au format E.164, quel que soit le format saisi.
      const [partner] = await odoo.searchRead<{ id: number }>(
        "res.partner",
        [["phone_sanitized", "=", e164]],
        ["id"],
        { limit: 1, order: "id" },
      );
      return partner?.id ?? null;
    },

    async createPartner({ name, phone, street, city }) {
      if (senegalId === undefined) {
        const [country] = await odoo.searchRead<{ id: number }>("res.country", [["code", "=", "SN"]], ["id"], { limit: 1 });
        senegalId = country?.id ?? null;
      }
      const [id] = await odoo.create("res.partner", [
        { name, phone, street, city, country_id: senegalId || false, comment: "<p>Client créé par le site web.</p>" },
      ]);
      return id!;
    },

    async createDraftInvoice({ partnerId, reference, lines, notesHtml }) {
      // Facture et lignes en un seul appel : pas de facture à moitié créée.
      const [id] = await odoo.create("account.move", [
        {
          move_type: "out_invoice",
          partner_id: partnerId,
          ref: reference,
          narration: notesHtml,
          invoice_line_ids: lines.map((l) => [0, 0, { product_id: l.productId, quantity: l.quantity, price_unit: l.unitPrice }]),
        },
      ]);
      const [move] = await odoo.read<{ amount_total: number }>("account.move", [id!], ["amount_total"]);
      return { id: id!, total: Math.round(move?.amount_total ?? 0) };
    },
  };
}
