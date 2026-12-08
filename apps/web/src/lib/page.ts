import type { AstroGlobal } from "astro";
import { ApiUnavailableError } from "./api";

/** Pages publiques : 1 min en cache navigateur/CDN, puis resservies pendant le rafraîchissement. */
export function setPublicCache(Astro: AstroGlobal): void {
  Astro.response.headers.set("Cache-Control", "public, max-age=30, stale-while-revalidate=60");
}

/**
 * Exécute les appels API d'une page. Si le backend ne répond pas, renvoie null et passe la page en 503
 * (sans mise en cache) pour qu'elle affiche le message d'indisponibilité.
 */
export async function loadOrUnavailable<T>(Astro: AstroGlobal, load: () => Promise<T>): Promise<T | null> {
  try {
    return await load();
  } catch (err) {
    if (!(err instanceof ApiUnavailableError)) throw err;
    console.error(err.message);
    Astro.response.status = 503;
    Astro.response.headers.set("Cache-Control", "no-store");
    return null;
  }
}
