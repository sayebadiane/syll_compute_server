import type { Catalog, Product } from "../src/modules/catalog/types.js";

export function product(overrides: Partial<Product> & Pick<Product, "id" | "name">): Product {
  return {
    slug: `${overrides.name.toLowerCase().replace(/\s+/g, "-")}-${overrides.id}`,
    templateId: overrides.id,
    rating: null,
    price: 100_000,
    compareAtPrice: null,
    popularity: 0,
    stock: 3,
    categoryIds: [],
    brand: null,
    tagIds: [],
    hasImage: false,
    gallery: [],
    reference: null,
    description: null,
    details: null,
    optionalIds: [],
    updatedAt: "2026-11-25 10:00:00",
    ...overrides,
  };
}

export const sampleCatalog: Catalog = {
  products: [
    product({ id: 6, name: "hp 840", price: 160_000, categoryIds: [1], tagIds: [1], updatedAt: "2026-11-20 10:00:00" }),
    product({ id: 7, name: "HP Zbook 14", price: 210_000, categoryIds: [1], hasImage: true, gallery: [501], updatedAt: "2026-11-25 10:00:00" }),
    product({ id: 9, name: "Écouteurs Sans Fil", price: 15_000, categoryIds: [2], reference: "EC-01" }),
  ],
  categories: [
    { id: 1, slug: "hp-1", name: "HP", parentId: null, productCount: 2 },
    { id: 2, slug: "audio-2", name: "Audio", parentId: null, productCount: 1 },
    { id: 3, slug: "tv-3", name: "TV", parentId: null, productCount: 0 },
  ],
  tags: [
    { id: 1, slug: "venant-1", name: "Venant", color: "#3C3C3C", description: "Venant des États-Unis.", productCount: 1 },
    { id: 2, slug: "neuf-2", name: "Neuf", color: null, description: null, productCount: 0 },
  ],
  reviews: new Map(),
};

/** Service images factice pour les tests qui ne portent pas sur les images. */
export const noImages = { getImage: async () => null, getGalleryImage: async () => null };

/** Service commandes factice pour les tests qui ne portent pas sur les commandes. */
export const noOrders = {
  placeOrder: async () => {
    throw new Error("non prévu dans ce test");
  },
};

export const testConfig = { LOG_LEVEL: "silent", ORDER_RATE_LIMIT: 5 } as const;

/** Avis factices pour les tests qui ne portent pas sur les avis. */
export const noReviews = {
  fetchPublishedReviews: async () => new Map(),
  hasPurchased: async () => false,
  postReview: async () => 1,
};
