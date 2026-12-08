import sharp from "sharp";
import { createLru } from "../../lib/lru.js";
import type { CatalogService } from "../catalog/service.js";
import type { ImageSource } from "./odoo-source.js";

/** Largeurs servies : vignette de liste, carte, fiche produit. */
export const IMAGE_WIDTHS = [200, 400, 800] as const;
export type ImageWidth = (typeof IMAGE_WIDTHS)[number];

interface Options {
  /** Nombre d'images redimensionnées gardées en mémoire (~10-40 Ko chacune). */
  maxEntries?: number;
}

export function createImageService(source: ImageSource, catalog: CatalogService, { maxEntries = 300 }: Options = {}) {
  // `null` est mis en cache aussi : un produit sans photo ne doit pas réinterroger Odoo à chaque visite.
  const cache = createLru<Buffer | null>(maxEntries);
  const inFlight = new Map<string, Promise<Buffer | null>>();

  /** Récupère l'original, le redimensionne en WebP, avec cache et déduplication des requêtes simultanées. */
  async function cached(key: string, width: ImageWidth, fetchOriginal: () => Promise<Buffer | null>) {
    if (cache.has(key)) return cache.get(key) ?? null;

    let pending = inFlight.get(key);
    if (!pending) {
      pending = fetchOriginal()
        .then((original) =>
          original
            ? sharp(original).rotate().resize({ width, withoutEnlargement: true }).webp({ quality: 72 }).toBuffer()
            : null,
        )
        .then((image) => {
          cache.set(key, image);
          return image;
        })
        .finally(() => inFlight.delete(key));
      inFlight.set(key, pending);
    }
    return pending;
  }

  // Seuls les produits du catalogue public (en stock) sont servis.
  return {
    /** Image principale WebP, ou null si le produit est inconnu, en rupture ou sans photo. */
    async getImage(productId: number, width: ImageWidth): Promise<Buffer | null> {
      const product = await catalog.getProduct(productId);
      if (!product?.hasImage) return null;
      // updatedAt change quand le produit (et donc sa photo) est modifié dans Odoo.
      return cached(`${productId}:${width}:${product.updatedAt}`, width, () => source.fetchImage(productId));
    },

    /** Photo de galerie WebP, uniquement si elle appartient bien à ce produit. */
    async getGalleryImage(productId: number, attachmentId: number, width: ImageWidth): Promise<Buffer | null> {
      const product = await catalog.getProduct(productId);
      if (!product?.gallery.includes(attachmentId)) return null;
      // Une pièce jointe Odoo ne change pas de contenu : son id suffit comme clé.
      return cached(`a${attachmentId}:${width}`, width, () => source.fetchAttachment(attachmentId));
    },
  };
}

export type ImageService = ReturnType<typeof createImageService>;
