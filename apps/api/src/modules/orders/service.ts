import {
  type CartQuote,
  DELIVERY_ZONE_LABELS,
  deliveryZone,
  type OrderRequest,
  type OrderResult,
  orderReference,
  PAYMENT_LABELS,
} from "@syll/shared";
import { createKeyLock } from "../../lib/key-lock.js";
import { formatSenegalPhone } from "../../lib/phone.js";
import { mergeItems, quoteCart } from "../cart/quote.js";
import type { OrderGateway } from "./gateway.js";

/** Le panier n'est plus valable (produit retiré de la vente) : le site doit le réafficher. */
export class CartChangedError extends Error {
  constructor(readonly quote: CartQuote) {
    super("Le panier a changé");
    this.name = "CartChangedError";
  }
}

/** Les prix ont changé depuis l'affichage : le client doit confirmer le nouveau total. */
export class PriceChangedError extends Error {
  constructor(readonly quote: CartQuote) {
    super("Le prix a changé");
    this.name = "PriceChangedError";
  }
}

/** Le code de commande existe déjà pour un autre client. */
export class OrderCodeConflictError extends Error {
  constructor() {
    super("Code de commande déjà utilisé");
    this.name = "OrderCodeConflictError";
  }
}

/** Requête validée par la route : téléphone déjà normalisé en E.164. */
export type ValidOrder = OrderRequest & { customer: { name: string; phone: string } };

const escapeHtml = (text: string) =>
  text.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Informations de livraison et de paiement, visibles par le vendeur dans la facture Odoo. */
function orderNotes(order: ValidOrder): string {
  const zone = deliveryZone(order.delivery.region);
  const rows: [string, string][] = [
    ["Commande", `${orderReference(order.code)} (site web)`],
    ["Client", `${order.customer.name} — ${formatSenegalPhone(order.customer.phone)}`],
    ["Livraison", `${DELIVERY_ZONE_LABELS[zone].title} — ${DELIVERY_ZONE_LABELS[zone].detail}`],
    ["Adresse", `${order.delivery.address}, ${order.delivery.city} (région de ${order.delivery.region})`],
    ["Paiement", PAYMENT_LABELS[order.paymentMethod]],
  ];
  if (order.note) rows.push(["Note du client", order.note]);
  return rows.map(([label, value]) => `<p><strong>${escapeHtml(label)} :</strong> ${escapeHtml(value)}</p>`).join("");
}

export function createOrderService(gateway: OrderGateway, log: { warn: (obj: object, msg: string) => void }) {
  const withLock = createKeyLock();

  async function createOrder(order: ValidOrder): Promise<OrderResult> {
    const reference = orderReference(order.code);
    const partnerId = await gateway.findPartnerByPhone(order.customer.phone);

    const existing = await gateway.findOrder(reference);
    if (existing) {
      if (existing.partnerId !== partnerId) throw new OrderCodeConflictError();
      return { reference, total: existing.total, lines: existing.lines };
    }

    const items = mergeItems(order.items);
    const quote = quoteCart(items, await gateway.fetchProducts(items.map((i) => i.productId)));
    if (!quote.valid) throw new CartChangedError(quote);
    // Jamais de facture à un prix que le client n'a pas vu.
    if (quote.total !== order.expectedTotal) throw new PriceChangedError(quote);

    const customerId =
      partnerId ??
      (await gateway.createPartner({
        name: order.customer.name,
        phone: formatSenegalPhone(order.customer.phone),
        street: order.delivery.address,
        city: order.delivery.city,
      }));

    const invoice = await gateway.createDraftInvoice({
      partnerId: customerId,
      reference,
      lines: quote.lines.map((l) => ({ productId: l.productId, quantity: l.quantity, unitPrice: l.unitPrice })),
      notesHtml: orderNotes(order),
    });

    if (invoice.total !== quote.total) {
      // Ex. taxe du produit modifiée dans Odoo : le vendeur verra le bon montant dans la facture.
      log.warn({ reference, expected: quote.total, odoo: invoice.total }, "total Odoo différent du total calculé");
    }

    return {
      reference,
      total: invoice.total,
      lines: quote.lines.map((l) => ({ name: l.name, quantity: l.quantity, lineTotal: l.lineTotal })),
    };
  }

  return {
    /**
     * Crée la commande (facture brouillon) après revérification des produits et des prix dans Odoo.
     * Idempotent : renvoyer le même code renvoie la commande déjà créée. Les envois simultanés d'un
     * même code ou d'un même téléphone sont traités l'un après l'autre : ni facture ni client en double.
     */
    placeOrder(order: ValidOrder): Promise<OrderResult> {
      return withLock(`code:${order.code}`, () => withLock(`phone:${order.customer.phone}`, () => createOrder(order)));
    },
  };
}

export type OrderService = ReturnType<typeof createOrderService>;
