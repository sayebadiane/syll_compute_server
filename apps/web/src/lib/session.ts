import type { CartItem, DeliveryZone, OrderResult, PaymentMethod } from "@syll/shared";
import type { AstroGlobal } from "astro";
import { CART_COOKIE, parseCart, serializeCart } from "./cart";

const secure = import.meta.env.PROD;

export function readCart(Astro: AstroGlobal): CartItem[] {
  return parseCart(Astro.cookies.get(CART_COOKIE)?.value);
}

export function writeCart(Astro: AstroGlobal, items: CartItem[]): void {
  if (items.length === 0) {
    Astro.cookies.delete(CART_COOKIE, { path: "/" });
    return;
  }
  // Non HttpOnly : le compteur du panier dans l'en-tête le lit en JavaScript.
  Astro.cookies.set(CART_COOKIE, serializeCart(items), { path: "/", maxAge: 60 * 60 * 24 * 30, sameSite: "lax", secure });
}

let warnedMissingIp = false;

/**
 * IP du client, écrite par le reverse proxy dans X-Client-IP (voir infra/Caddyfile.demo).
 * X-Forwarded-For n'est pas lu : le client peut y mettre ce qu'il veut et contourner les limites d'envoi.
 */
export function clientIp(Astro: Pick<AstroGlobal, "request" | "clientAddress">): string {
  const ip = Astro.request.headers.get("x-client-ip")?.trim();
  if (ip) return ip;
  if (secure && !warnedMissingIp) {
    warnedMissingIp = true;
    console.warn("X-Client-IP absent : le reverse proxy doit le fournir, sinon les limites d'envoi sont contournables.");
  }
  return Astro.clientAddress;
}

/** Récapitulatif affiché sur la page de confirmation (le client voit ses propres données). */
export interface LastOrder extends OrderResult {
  name: string;
  zone: DeliveryZone;
  /** « Mbour (Thiès) » */
  place?: string;
  paymentMethod: PaymentMethod;
}

const LAST_ORDER_COOKIE = "derniere_commande";

export function writeLastOrder(Astro: AstroGlobal, order: LastOrder): void {
  Astro.cookies.set(LAST_ORDER_COOKIE, JSON.stringify(order), {
    path: "/commande",
    maxAge: 60 * 60 * 24,
    httpOnly: true,
    sameSite: "lax",
    secure,
  });
}

export function readLastOrder(Astro: AstroGlobal): LastOrder | null {
  try {
    return Astro.cookies.get(LAST_ORDER_COOKIE)?.json() ?? null;
  } catch {
    return null;
  }
}
