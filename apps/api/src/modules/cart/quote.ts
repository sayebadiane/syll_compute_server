import type { CartItem, CartLine, CartQuote } from "@syll/shared";

/** Données produit nécessaires au calcul d'un panier, quelle que soit leur origine (cache ou Odoo). */
export interface PricedProduct {
  id: number;
  slug: string;
  name: string;
  price: number;
  stock: number;
  hasImage: boolean;
  updatedAt: string;
}

/** Fusionne les lignes d'un même produit (un panier modifié à la main peut en contenir plusieurs). */
export function mergeItems(items: CartItem[]): CartItem[] {
  const byId = new Map<number, number>();
  for (const { productId, quantity } of items) byId.set(productId, (byId.get(productId) ?? 0) + quantity);
  return [...byId].map(([productId, quantity]) => ({ productId, quantity }));
}

/**
 * Calcule le panier avec les prix du serveur (la quantité en stock ne limite pas la commande).
 * `products` ne contient que les produits vendables : un id absent est « indisponible ».
 */
export function quoteCart(items: CartItem[], products: Map<number, PricedProduct>): CartQuote {
  const lines: CartLine[] = mergeItems(items).map(({ productId, quantity }) => {
    const product = products.get(productId);
    if (!product) {
      return {
        productId,
        slug: String(productId),
        name: "Produit indisponible",
        unitPrice: 0,
        quantity,
        lineTotal: 0,
        stock: 0,
        hasImage: false,
        updatedAt: "",
        problem: "unavailable",
      };
    }
    return {
      productId,
      slug: product.slug,
      name: product.name,
      unitPrice: product.price,
      quantity,
      lineTotal: product.price * quantity,
      stock: product.stock,
      hasImage: product.hasImage,
      updatedAt: product.updatedAt,
      problem: null,
    };
  });

  return {
    lines,
    total: lines.reduce((sum, l) => sum + (l.problem === "unavailable" ? 0 : l.lineTotal), 0),
    itemCount: lines.reduce((sum, l) => sum + l.quantity, 0),
    valid: lines.length > 0 && lines.every((l) => l.problem === null),
  };
}
