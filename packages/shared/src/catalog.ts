export interface Product {
  /** Id de la variante Odoo (product.product). */
  id: number;
  /** Id du modèle Odoo (product.template) : les avis sont rattachés au modèle. */
  templateId: number;
  slug: string;
  name: string;
  /** Prix TTC en FCFA, promotion comprise. */
  price: number;
  /** Prix normal avant promotion (prix barré), ou null hors promotion. */
  compareAtPrice: number | null;
  /** Note moyenne des avis publiés, ou null sans avis. */
  rating: { average: number; count: number } | null;
  /** Unités vendues sur les derniers mois (caisse + factures) : sert au tri « Les plus vendus ». */
  popularity: number;
  /** Quantité disponible (non réservée). Toujours > 0 : les produits sans stock ne sont pas exposés. */
  stock: number;
  categoryIds: number[];
  /** Marque : attribut « Brand » / « Marque » d'Odoo, sinon reconnue dans le nom. */
  brand: string | null;
  /** Étiquettes Odoo visibles par les clients (ex. « Venant », « Neuf »). */
  tagIds: number[];
  /** Le produit a une photo, servie par /img/{id}/{largeur}.webp?v={updatedAt}. */
  hasImage: boolean;
  /**
   * Photos supplémentaires (ids de pièces jointes Odoo), servies par
   * /img/{id}/gallery/{attachmentId}/{largeur}.webp.
   */
  gallery: number[];
  reference: string | null;
  /** « Description de vente » Odoo : texte court, lignes « Libellé : valeur » possibles. */
  description: string | null;
  /** « Informations produit » Odoo, converti en texte (une ligne par paragraphe) : caractéristiques. */
  details: string | null;
  /** « Produits optionnels » Odoo (onglet Point de Vente) publiés sur le site : ids de produits. */
  optionalIds: number[];
  updatedAt: string;
}

export interface Category {
  id: number;
  slug: string;
  name: string;
  parentId: number | null;
  /** Nombre de produits en stock dans cette catégorie. */
  productCount: number;
}

/** Étiquette produit Odoo, cochée « Visible par les clients ». */
export interface Tag {
  id: number;
  slug: string;
  name: string;
  /** Couleur choisie dans Odoo (« #3C3C3C »), ou null. */
  color: string | null;
  /** Description de l'étiquette, en texte brut (ex. provenance, garantie). */
  description: string | null;
  /** Nombre de produits en stock portant cette étiquette. */
  productCount: number;
}

export interface Brand {
  slug: string;
  name: string;
  productCount: number;
}

export interface Catalog {
  products: Product[];
  categories: Category[];
  tags: Tag[];
  /** Avis publiés par modèle de produit (templateId). */
  reviews: Map<number, Review[]>;
}

/**
 * Origine des données du catalogue. Aujourd'hui Odoo ; remplaçable (export CSV…)
 * si l'accès à l'API Odoo venait à être coupé.
 */
export interface CatalogSource {
  fetchCatalog(): Promise<Catalog>;
  /** Avis publiés seuls, relus plus souvent que le catalogue (une validation doit vite se voir). */
  fetchReviews?(): Promise<Map<number, Review[]>>;
}

export const PRODUCT_SORTS = ["name", "popular", "price_asc", "price_desc", "newest"] as const;
export type ProductSort = (typeof PRODUCT_SORTS)[number];

export interface ProductPage {
  items: Product[];
  total: number;
  page: number;
  pageCount: number;
  /** Recherche sans résultat exact : produits contenant une partie des mots cherchés. */
  approximate?: boolean;
}

export const MIN_RATING = 1;
export const MAX_RATING = 5;

/** Avis client publié (validé par le vendeur dans Odoo). */
export interface Review {
  id: number;
  /** Prénom et initiale (« Awa D. ») : le nom complet et le téléphone ne sont jamais publiés. */
  author: string;
  rating: number;
  comment: string;
  /** Date ISO. */
  date: string;
  /** Le téléphone correspond à un client qui a acheté ce produit. */
  verified: boolean;
}

export interface ReviewRequest {
  productId: number;
  name: string;
  phone: string;
  rating: number;
  comment: string;
}
