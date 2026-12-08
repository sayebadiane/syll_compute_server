import { htmlToLines, htmlToText } from "../../lib/html.js";
import { productDisplayName, slugify } from "../../lib/slug.js";
import type { OdooClient } from "../../odoo/client.js";
import { createOdooReviewGateway } from "../reviews/odoo-reviews.js";
import { detectBrand, fetchBrandAttributes } from "./brands.js";
import { fetchUnitsSold } from "./popularity.js";
import { fetchPromotionRules, type PromotionRule, promoPrice } from "./promotions.js";
import type { Catalog, CatalogSource, Category, Product, Review, Tag } from "./types.js";

type Many2one = [number, string] | false;

interface OdooProduct {
  id: number;
  product_tmpl_id: Many2one;
  display_name: string;
  lst_price: number;
  free_qty: number;
  pos_categ_ids: number[];
  /** Étiquettes du modèle et de la variante. */
  all_product_tag_ids: number[];
  default_code: string | false;
  description_sale: string | false;
  /** « Informations produit » (HTML). */
  public_description: string | false;
  /** « Produits optionnels » (ids de product.template). */
  pos_optional_product_ids: number[];
  write_date: string;
}

interface OdooTag {
  id: number;
  name: string;
  color: string | false;
  pos_description: string | false;
}

interface OdooCategory {
  id: number;
  name: string;
  parent_id: Many2one;
  sequence: number;
}

/** Produits vendables et stockables ; exclut les articles techniques du PdV (Tips, Deposit…). */
const PRODUCT_DOMAIN = [
  ["sale_ok", "=", true],
  ["is_storable", "=", true],
];

interface OdooImageAttachment {
  res_model: "product.template" | "product.product";
  res_id: number;
}

interface OdooGalleryAttachment {
  id: number;
  res_id: number;
}

const PRODUCT_FIELDS = [
  "product_tmpl_id",
  "display_name",
  "lst_price",
  "free_qty",
  "pos_categ_ids",
  "all_product_tag_ids",
  "default_code",
  "description_sale",
  "public_description",
  "pos_optional_product_ids",
  "write_date",
];

const UNITS_SOLD_TTL_MS = 60 * 60 * 1000;

interface Options {
  /** Texte cherché dans le nom des listes de prix « promotion ». */
  promoPricelist?: string;
  now?: () => Date;
  /** Promotions et ventes sont facultatives : en cas d'erreur, le catalogue reste servi sans elles. */
  onOptionalError?: (what: string, err: unknown) => void;
}

export function createOdooCatalogSource(
  odoo: OdooClient,
  { promoPricelist = "Promo", now = () => new Date(), onOptionalError }: Options = {},
): CatalogSource {
  // Les ventes évoluent lentement : relues au plus une fois par heure (moins de requêtes Odoo).
  let unitsSoldCache: { value: Map<number, number>; at: number } | null = null;
  async function loadUnitsSold(): Promise<Map<number, number>> {
    if (unitsSoldCache && now().getTime() - unitsSoldCache.at < UNITS_SOLD_TTL_MS) return unitsSoldCache.value;
    const value = await fetchUnitsSold(odoo, now());
    unitsSoldCache = { value, at: now().getTime() };
    return value;
  }

  async function optional<T>(what: string, load: () => Promise<T>, fallback: T): Promise<T> {
    try {
      return await load();
    } catch (err) {
      onOptionalError?.(what, err);
      return fallback;
    }
  }

  return {
    fetchReviews: () => createOdooReviewGateway(odoo).fetchPublishedReviews(),

    async fetchCatalog(): Promise<Catalog> {
      const [rules, unitsSold, brandAttributes, reviews] = await Promise.all([
        optional<PromotionRule[]>("promotions", () => fetchPromotionRules(odoo, promoPricelist), []),
        optional("ventes", loadUnitsSold, unitsSoldCache?.value ?? new Map<number, number>()),
        optional("marques", () => fetchBrandAttributes(odoo), new Map<number, string>()),
        optional("avis", () => createOdooReviewGateway(odoo).fetchPublishedReviews(), new Map<number, Review[]>()),
      ]);
      const [rawProducts, rawCategories, rawTags, imageAttachments, galleryAttachments] = await Promise.all([
        odoo.searchRead<OdooProduct>("product.product", PRODUCT_DOMAIN, PRODUCT_FIELDS, { order: "id" }),
        odoo.searchRead<OdooCategory>("pos.category", [], ["name", "parent_id", "sequence"], { order: "sequence, name" }),
        // Seules les étiquettes cochées « Visible par les clients » sont publiées.
        odoo.searchRead<OdooTag>(
          "product.tag",
          [["visible_to_customers", "=", true]],
          ["name", "color", "pos_description"],
          { order: "sequence, name" },
        ),
        // Savoir qui a une photo sans télécharger les images : on liste les pièces jointes des champs image.
        odoo.searchRead<OdooImageAttachment>(
          "ir.attachment",
          [
            ["res_model", "in", ["product.template", "product.product"]],
            ["res_field", "in", ["image_1920", "image_variant_1920"]],
          ],
          ["res_model", "res_id"],
        ),
        // Galerie : images jointes à la fiche produit (trombone / discussion dans Odoo).
        odoo.searchRead<OdooGalleryAttachment>(
          "ir.attachment",
          [
            ["res_model", "=", "product.template"],
            ["res_field", "=", false],
            ["mimetype", "=like", "image/%"],
          ],
          ["res_id"],
          { order: "id" },
        ),
      ]);

      const galleryByTemplate = new Map<number, number[]>();
      for (const a of galleryAttachments) {
        galleryByTemplate.set(a.res_id, [...(galleryByTemplate.get(a.res_id) ?? []), a.id]);
      }

      const withImage = new Set(imageAttachments.map((a) => `${a.res_model}:${a.res_id}`));
      const hasImage = (p: OdooProduct) =>
        withImage.has(`product.product:${p.id}`) ||
        (p.product_tmpl_id !== false && withImage.has(`product.template:${p.product_tmpl_id[0]}`));

      const visibleTags = new Set(rawTags.map((t) => t.id));

      const at = now();

      // Un produit est publié dès que « Suivre l'inventaire » est coché (filtre Odoo), quelle que soit la
      // quantité saisie : la boutique ne publie pas ses niveaux de stock.
      const products: Product[] = rawProducts
        .map((p) => {
          const listPrice = Math.round(p.lst_price);
          const promo = promoPrice(
            { id: p.id, templateId: p.product_tmpl_id ? p.product_tmpl_id[0] : null, listPrice },
            rules,
            at,
          );
          const templateId = p.product_tmpl_id ? p.product_tmpl_id[0] : p.id;
          const productReviews = reviews.get(templateId) ?? [];
          return {
          id: p.id,
          templateId,
          rating: productReviews.length
            ? {
                average: Math.round((productReviews.reduce((s, r) => s + r.rating, 0) / productReviews.length) * 10) / 10,
                count: productReviews.length,
              }
            : null,
          slug: slugify(productDisplayName(p.display_name), p.id),
          name: productDisplayName(p.display_name),
          price: promo ?? listPrice,
          compareAtPrice: promo === null ? null : listPrice,
          popularity: unitsSold.get(p.id) ?? 0,
          stock: Math.floor(p.free_qty),
          categoryIds: p.pos_categ_ids,
          brand: (p.product_tmpl_id && brandAttributes.get(p.product_tmpl_id[0])) || detectBrand(productDisplayName(p.display_name)),
          tagIds: p.all_product_tag_ids.filter((id) => visibleTags.has(id)),
          hasImage: hasImage(p),
          gallery: p.product_tmpl_id ? (galleryByTemplate.get(p.product_tmpl_id[0]) ?? []) : [],
          reference: p.default_code || null,
          description: p.description_sale || null,
          details: htmlToLines(p.public_description),
          optionalIds: p.pos_optional_product_ids,
          updatedAt: p.write_date,
          };
        });

      // Produits optionnels : Odoo donne des modèles (product.template) ; on garde les produits publiés.
      const productsByTemplate = new Map<number, number[]>();
      for (const p of products) productsByTemplate.set(p.templateId, [...(productsByTemplate.get(p.templateId) ?? []), p.id]);
      for (const p of products) {
        p.optionalIds = p.optionalIds.filter((t) => t !== p.templateId).flatMap((t) => productsByTemplate.get(t) ?? []);
      }

      const categories: Category[] = rawCategories.map((c) => ({
        id: c.id,
        slug: slugify(c.name, c.id),
        name: c.name,
        parentId: c.parent_id ? c.parent_id[0] : null,
        productCount: products.filter((p) => p.categoryIds.includes(c.id)).length,
      }));

      const tags: Tag[] = rawTags.map((t) => ({
        id: t.id,
        slug: slugify(t.name, t.id),
        name: t.name,
        color: t.color || null,
        description: htmlToText(t.pos_description),
        productCount: products.filter((p) => p.tagIds.includes(t.id)).length,
      }));

      return { products, categories, tags, reviews };
    },
  };
}
