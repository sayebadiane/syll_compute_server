import { type CartItem, MAX_CART_LINES, MAX_QUANTITY_PER_LINE } from "@syll/shared";

/** Cookie « panier » : « 6:1,7:2 » (id produit : quantité). Lisible par le petit script du compteur. */
export const CART_COOKIE = "panier";

const clampQuantity = (n: number) => Math.min(MAX_QUANTITY_PER_LINE, Math.max(1, Math.floor(n)));

/** Lit le cookie en ignorant toute valeur invalide (cookie modifié à la main, ancienne version…). */
export function parseCart(value: string | undefined): CartItem[] {
  if (!value) return [];
  const items = new Map<number, number>();
  for (const part of value.split(",")) {
    const m = /^(\d{1,9}):(\d{1,3})$/.exec(part.trim());
    if (!m) continue;
    const productId = Number(m[1]);
    const quantity = Number(m[2]);
    if (productId > 0 && quantity > 0) items.set(productId, clampQuantity((items.get(productId) ?? 0) + quantity));
  }
  return [...items].slice(0, MAX_CART_LINES).map(([productId, quantity]) => ({ productId, quantity }));
}

export function serializeCart(items: CartItem[]): string {
  return items.map((i) => `${i.productId}:${i.quantity}`).join(",");
}

export function addToCart(items: CartItem[], productId: number, quantity = 1): CartItem[] {
  const existing = items.find((i) => i.productId === productId);
  if (existing) return setQuantity(items, productId, existing.quantity + quantity);
  if (items.length >= MAX_CART_LINES) return items;
  return [...items, { productId, quantity: clampQuantity(quantity) }];
}

/** Quantité 0 = suppression de la ligne. */
export function setQuantity(items: CartItem[], productId: number, quantity: number): CartItem[] {
  if (quantity <= 0) return items.filter((i) => i.productId !== productId);
  return items.map((i) => (i.productId === productId ? { ...i, quantity: clampQuantity(quantity) } : i));
}

export const cartCount = (items: CartItem[]) => items.reduce((sum, i) => sum + i.quantity, 0);

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** Code de commande aléatoire (8 caractères, sans 0/O/1/I), conforme à ORDER_CODE_PATTERN. */
export function newOrderCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join("");
}
