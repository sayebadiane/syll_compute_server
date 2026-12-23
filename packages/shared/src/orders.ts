export const MAX_CART_LINES = 20;
export const MAX_QUANTITY_PER_LINE = 10;

export const DELIVERY_ZONES = ["dakar", "regions"] as const;
export type DeliveryZone = (typeof DELIVERY_ZONES)[number];

export const DELIVERY_ZONE_LABELS: Record<DeliveryZone, { title: string; detail: string }> = {
  dakar: {
    title: "Dakar et banlieue",
    detail: "Livraison gratuite à domicile.",
  },
  regions: {
    title: "Régions",
    detail: "Livraison gratuite jusqu'à la gare routière des Baux Maraîchers. Le transport vers votre ville est à votre charge.",
  },
};

/** Les 14 régions administratives du Sénégal. */
export const SENEGAL_REGIONS = [
  "Dakar",
  "Diourbel",
  "Fatick",
  "Kaffrine",
  "Kaolack",
  "Kédougou",
  "Kolda",
  "Louga",
  "Matam",
  "Saint-Louis",
  "Sédhiou",
  "Tambacounda",
  "Thiès",
  "Ziguinchor",
] as const;
export type SenegalRegion = (typeof SENEGAL_REGIONS)[number];

/** Région de Dakar : livraison à domicile ; autres régions : jusqu'aux Baux Maraîchers. */
export const deliveryZone = (region: SenegalRegion): DeliveryZone => (region === "Dakar" ? "dakar" : "regions");

export const PAYMENT_METHODS = ["cash", "wave", "orange_money"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_LABELS: Record<PaymentMethod, string> = {
  cash: "Paiement à la livraison",
  wave: "Wave",
  orange_money: "Orange Money",
};

/**
 * Code de commande généré par le site au moment d'afficher le formulaire (8 caractères sans
 * 0/O/1/I). Il sert de référence client (« SCS-K7P3QX9M ») et de clé anti-doublon.
 */
export const ORDER_CODE_PATTERN = /^[A-HJ-NP-Z2-9]{8}$/;
export const orderReference = (code: string) => `SCS-${code}`;

export interface CartItem {
  productId: number;
  quantity: number;
}

export type CartProblem = "unavailable";

export interface CartLine {
  productId: number;
  slug: string;
  name: string;
  /** Prix TTC recalculé par le serveur, jamais celui envoyé par le navigateur. */
  unitPrice: number;
  quantity: number;
  lineTotal: number;
  stock: number;
  hasImage: boolean;
  updatedAt: string;
  problem: CartProblem | null;
}

export interface CartQuote {
  lines: CartLine[];
  total: number;
  itemCount: number;
  /** false si au moins une ligne a un problème : la commande serait refusée. */
  valid: boolean;
}

export interface OrderRequest {
  code: string;
  customer: { name: string; phone: string };
  /** La zone de livraison se déduit de la région (deliveryZone). */
  delivery: { region: SenegalRegion; city: string; address: string };
  paymentMethod: PaymentMethod;
  note?: string;
  items: CartItem[];
  /** Total affiché au client : si le total recalculé diffère, la commande est refusée (409). */
  expectedTotal: number;
}

/** Motif d'un refus 409 : le site corrige le panier, fait reconfirmer le prix ou change de code. */
export type OrderConflictReason = "unavailable" | "price_changed" | "code_conflict";

export interface OrderResult {
  reference: string;
  total: number;
  lines: { name: string; quantity: number; lineTotal: number }[];
}
