import type {
  Brand,
  CartItem,
  CartQuote,
  Category,
  OrderConflictReason,
  OrderRequest,
  OrderResult,
  Product,
  ProductPage,
  ProductSort,
  Review,
  ReviewRequest,
  Tag,
} from "@syll/shared";

// Lu à l'exécution (pas au build) : la même image Docker sert en préproduction et en production.
const API_URL = (process.env.API_URL ?? "http://localhost:3000").replace(/\/+$/, "");

/** Le backend ne répond pas, ou répond une erreur : la page affiche un message d'attente. */
export class ApiUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ApiUnavailableError";
  }
}

async function get<T>(path: string, params: Record<string, string | number | undefined> = {}): Promise<T | null> {
  const url = new URL(`${API_URL}${path}`);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") url.searchParams.set(key, String(value));
  }

  let res: Response;
  try {
    res = await fetch(url, { signal: AbortSignal.timeout(8_000) });
  } catch (err) {
    throw new ApiUnavailableError(`API injoignable : ${(err as Error).message}`);
  }
  if (res.status === 404) return null;
  if (!res.ok) throw new ApiUnavailableError(`API ${res.status} sur ${path}`);
  return (await res.json()) as T;
}

async function post(path: string, body: unknown, headers: Record<string, string> = {}): Promise<Response> {
  try {
    return await fetch(`${API_URL}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
      // La création d'une commande enchaîne plusieurs appels Odoo : délai plus long.
      signal: AbortSignal.timeout(20_000),
    });
  } catch (err) {
    throw new ApiUnavailableError(`API injoignable : ${(err as Error).message}`);
  }
}

export type PlaceOrderOutcome =
  | { ok: true; result: OrderResult }
  | { ok: false; kind: "invalid"; fields: Record<string, string> }
  | { ok: false; kind: "cart_changed" }
  | { ok: false; kind: "code_conflict" }
  | { ok: false; kind: "price_changed"; quote: CartQuote }
  | { ok: false; kind: "rate_limited" | "unavailable"; message: string };

export type SubmitReviewOutcome =
  | { ok: true; verified: boolean }
  | { ok: false; fields?: Record<string, string>; message?: string };

export interface ProductFilters {
  q?: string;
  category?: number;
  tag?: number;
  promo?: boolean;
  brand?: string;
  minPrice?: number;
  maxPrice?: number;
  sort?: ProductSort;
  page?: number;
  limit?: number;
}

export const api = {
  async listProducts(filters: ProductFilters = {}): Promise<ProductPage> {
    const { promo, ...rest } = filters;
    return (
      (await get<ProductPage>("/api/products", { ...rest, promo: promo ? 1 : undefined })) ?? {
        items: [],
        total: 0,
        page: 1,
        pageCount: 1,
      }
    );
  },

  getProduct(slug: string): Promise<Product | null> {
    return get<Product>(`/api/products/${encodeURIComponent(slug)}`);
  },

  /** Produits optionnels (« À ajouter à votre achat »). */
  async getOptionalProducts(slug: string): Promise<Product[]> {
    return (await get<Product[]>(`/api/products/${encodeURIComponent(slug)}/optional`)) ?? [];
  },

  async getReviews(slug: string): Promise<Review[]> {
    return (await get<Review[]>(`/api/products/${encodeURIComponent(slug)}/reviews`)) ?? [];
  },

  async submitReview(review: ReviewRequest, clientIp: string): Promise<SubmitReviewOutcome> {
    let res: Response;
    try {
      res = await post("/api/reviews", review, { "X-Client-IP": clientIp });
    } catch {
      return { ok: false, message: "Le service ne répond pas. Réessayez dans un instant." };
    }
    const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (res.status === 201) return { ok: true, verified: Boolean(body.verified) };
    if (res.status === 400) return { ok: false, fields: (body.fields as Record<string, string>) ?? {}, message: "Merci de corriger les champs signalés." };
    return { ok: false, message: String(body.error ?? "Le service ne répond pas. Réessayez dans un instant.") };
  },

  async listCategories(): Promise<Category[]> {
    return (await get<Category[]>("/api/categories")) ?? [];
  },

  async listBrands(category?: number): Promise<Brand[]> {
    return (await get<Brand[]>("/api/brands", { category })) ?? [];
  },

  async listTags(): Promise<Tag[]> {
    return (await get<Tag[]>("/api/tags")) ?? [];
  },

  /** Panier recalculé par le serveur (prix, stock, produits disparus). */
  async quoteCart(items: CartItem[]): Promise<CartQuote> {
    if (items.length === 0) return { lines: [], total: 0, itemCount: 0, valid: false };
    const res = await post("/api/cart/quote", { items });
    if (!res.ok) throw new ApiUnavailableError(`API ${res.status} sur /api/cart/quote`);
    return (await res.json()) as CartQuote;
  },

  /** `clientIp` sert à limiter le nombre de commandes par client. */
  async placeOrder(order: OrderRequest, clientIp: string): Promise<PlaceOrderOutcome> {
    let res: Response;
    try {
      res = await post("/api/orders", order, { "X-Client-IP": clientIp });
    } catch {
      return { ok: false, kind: "unavailable", message: "Le service de commande ne répond pas. Réessayez dans un instant." };
    }
    const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;

    if (res.status === 201) return { ok: true, result: body as unknown as OrderResult };
    if (res.status === 400) return { ok: false, kind: "invalid", fields: (body.fields as Record<string, string>) ?? {} };
    if (res.status === 409) {
      const reason = body.reason as OrderConflictReason | undefined;
      if (reason === "price_changed") return { ok: false, kind: "price_changed", quote: body.quote as CartQuote };
      return { ok: false, kind: reason === "code_conflict" ? "code_conflict" : "cart_changed" };
    }
    if (res.status === 429) return { ok: false, kind: "rate_limited", message: String(body.error ?? "") };
    return { ok: false, kind: "unavailable", message: "Le service de commande ne répond pas. Réessayez dans un instant." };
  },
};
