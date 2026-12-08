import type { OdooClient } from "../../odoo/client.js";

/** Origine des images produit ; remplaçable comme la source du catalogue. */
export interface ImageSource {
  /** Image principale du produit, ou null s'il n'en a pas. */
  fetchImage(productId: number): Promise<Buffer | null>;
  /** Photo de galerie (pièce jointe), ou null si elle n'existe plus. */
  fetchAttachment(attachmentId: number): Promise<Buffer | null>;
}

export function createOdooImageSource(odoo: OdooClient): ImageSource {
  return {
    async fetchImage(productId) {
      // image_1024 d'une variante retombe sur l'image du modèle si la variante n'en a pas.
      const [row] = await odoo.read<{ image_1024: string | false }>("product.product", [productId], ["image_1024"]);
      return row?.image_1024 ? Buffer.from(row.image_1024, "base64") : null;
    },

    async fetchAttachment(attachmentId) {
      // Odoo 19 : le contenu est dans `raw` (l'ancien champ `datas` n'existe plus), encodé en base64 dans le JSON.
      const [row] = await odoo.read<{ raw: string | false }>("ir.attachment", [attachmentId], ["raw"]);
      return row?.raw ? Buffer.from(row.raw, "base64") : null;
    },
  };
}
