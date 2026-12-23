import { PRODUCT_SORTS, type Product, type ProductSort } from "@syll/shared";

const priceFormatter = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });

/** 160000 -> "160 000 FCFA" (espaces insécables : le prix ne se coupe jamais en deux lignes). */
export function formatPrice(amount: number): string {
  return `${priceFormatter.format(amount)}\u00a0FCFA`;
}

/** URL d'une image produit ; ?v= change quand le produit est modifié, ce qui permet un cache long. */
export function imageUrl(product: Pick<Product, "id" | "updatedAt">, width: 200 | 400 | 800): string {
  return `/img/${product.id}/${width}.webp?v=${encodeURIComponent(product.updatedAt)}`;
}

/** Toutes les photos d'un produit (principale puis galerie), en deux tailles chacune. */
export function productPhotos(
  product: Pick<Product, "id" | "updatedAt" | "hasImage" | "gallery">,
  [small, large]: [200 | 400, 400 | 800] = [400, 800],
): { small: string; large: string }[] {
  const photos = product.hasImage ? [{ small: imageUrl(product, small), large: imageUrl(product, large) }] : [];
  for (const id of product.gallery) {
    photos.push({ small: `/img/${product.id}/gallery/${id}/${small}.webp`, large: `/img/${product.id}/gallery/${id}/${large}.webp` });
  }
  return photos;
}

/** « venant » -> « Venant » (le nom saisi dans Odoo peut être en minuscules). */
export function tagLabel(name: string): string {
  return name.charAt(0).toLocaleUpperCase("fr") + name.slice(1);
}

/** Couleur d'étiquette Odoo acceptée en CSS : uniquement « #rgb » / « #rrggbb ». */
export function safeColor(color: string | null): string | null {
  return color && /^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(color) ? color : null;
}

/** Remise en % arrondie (« -10 % ») entre le prix barré et le prix promo, ou null. */
export function discountPercent(price: number, compareAtPrice: number | null): number | null {
  if (!compareAtPrice || compareAtPrice <= price) return null;
  return Math.max(1, Math.round((1 - price / compareAtPrice) * 100));
}

/** Tranches de prix proposées dans le catalogue (FCFA). */
export const PRICE_RANGES: { label: string; min?: number; max?: number }[] = [
  { label: "Moins de 100 000", max: 100_000 },
  { label: "100 000 – 250 000", min: 100_000, max: 250_000 },
  { label: "250 000 – 500 000", min: 250_000, max: 500_000 },
  { label: "Plus de 500 000", min: 500_000 },
];

/** Note moyenne (une décimale) et nombre d'avis, ou null sans avis. */
export function ratingSummary(reviews: { rating: number }[]): { average: number; count: number } | null {
  if (reviews.length === 0) return null;
  const average = reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length;
  return { average: Math.round(average * 10) / 10, count: reviews.length };
}

export const SORT_LABELS: Record<ProductSort, string> = {
  name: "Nom (A → Z)",
  popular: "Les plus vendus",
  price_asc: "Prix croissant",
  price_desc: "Prix décroissant",
  newest: "Nouveautés",
};

/** Entier positif ou undefined (paramètres d'URL saisis à la main). */
export function parsePositiveInt(value: string | null): number | undefined {
  if (!value || !/^\d{1,9}$/.test(value)) return undefined;
  const n = Number(value);
  return n > 0 ? n : undefined;
}

export function parseSort(value: string | null): ProductSort {
  return PRODUCT_SORTS.includes(value as ProductSort) ? (value as ProductSort) : "name";
}
