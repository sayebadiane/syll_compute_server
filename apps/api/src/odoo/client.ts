/**
 * Client minimal pour l'API externe JSON-2 d'Odoo 19.
 * POST {url}/json/2/{model}/{method}, corps JSON = arguments nommés.
 * Chaque appel est une transaction Odoo séparée.
 */

export type Domain = unknown[];

export interface OdooClientOptions {
  url: string;
  db: string;
  apiKey: string;
  timeoutMs?: number;
  /** Nouvelles tentatives pour les lectures uniquement (jamais pour create/write, sauf refus 429). */
  retries?: number;
  /**
   * Requêtes simultanées maximum vers Odoo. Odoo Online limite le débit (réponse 429) :
   * les requêtes au-delà attendent leur tour.
   */
  maxConcurrent?: number;
  /** Attente de base avant de réessayer après un 429 (doublée à chaque essai). */
  rateLimitBackoffMs?: number;
  fetch?: typeof fetch;
}

export interface SearchReadOptions {
  limit?: number;
  offset?: number;
  order?: string;
  context?: Record<string, unknown>;
}

export class OdooError extends Error {
  constructor(
    message: string,
    /** Code HTTP renvoyé par Odoo, ou 0 pour une erreur réseau / délai dépassé. */
    readonly status: number,
    /** Nom de l'exception Odoo, ex. "odoo.exceptions.AccessError". */
    readonly odooName?: string,
    /** Délai demandé par Odoo (en-tête Retry-After) après un 429. */
    readonly retryAfterMs?: number,
  ) {
    super(message);
    this.name = "OdooError";
  }

  get retryable(): boolean {
    return this.status === 0 || this.status === 429 || this.status >= 500;
  }
}

const READ_METHODS = new Set(["search_read", "search_count", "read", "fields_get", "search", "context_get"]);

export function createOdooClient(options: OdooClientOptions) {
  const { url, db, apiKey, timeoutMs = 10_000, retries = 2, maxConcurrent = 3, rateLimitBackoffMs = 1_000 } = options;
  const doFetch = options.fetch ?? fetch;

  // File d'attente simple : au plus `maxConcurrent` requêtes en cours vers Odoo.
  let running = 0;
  const waiting: (() => void)[] = [];
  async function withSlot<T>(task: () => Promise<T>): Promise<T> {
    // La place est transmise directement à la requête suivante : aucune nouvelle venue ne peut la doubler.
    if (running >= maxConcurrent) await new Promise<void>((resolve) => waiting.push(resolve));
    else running++;
    try {
      return await task();
    } finally {
      const next = waiting.shift();
      if (next) next();
      else running--;
    }
  }

  async function callOnce<T>(model: string, method: string, body: Record<string, unknown>): Promise<T> {
    let response: Response;
    try {
      response = await doFetch(`${url}/json/2/${model}/${method}`, {
        method: "POST",
        headers: {
          Authorization: `bearer ${apiKey}`,
          "X-Odoo-Database": db,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      throw new OdooError(`Odoo injoignable (${model}.${method}) : ${(err as Error).message}`, 0);
    }

    const text = await response.text();
    if (!response.ok) {
      // Odoo renvoie {name, message, debug}. On ne garde jamais `debug` (trace serveur).
      let name: string | undefined;
      let message = text.slice(0, 200);
      try {
        const payload = JSON.parse(text) as { name?: string; message?: string };
        name = payload.name;
        message = payload.message ?? message;
      } catch {
        // Réponse non JSON (page HTML du limiteur de débit, proxy…) : on garde le titre.
        message = /<title>([^<]*)<\/title>/i.exec(text)?.[1]?.trim() ?? `HTTP ${response.status}`;
      }
      const retryAfter = Number(response.headers.get("retry-after"));
      throw new OdooError(
        `Odoo ${response.status} (${model}.${method}) : ${message}`,
        response.status,
        name,
        Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : undefined,
      );
    }
    return JSON.parse(text) as T;
  }

  async function call<T>(model: string, method: string, body: Record<string, unknown> = {}): Promise<T> {
    const isRead = READ_METHODS.has(method);
    for (let attempt = 1; ; attempt++) {
      try {
        return await withSlot(() => callOnce<T>(model, method, body));
      } catch (err) {
        if (!(err instanceof OdooError) || !err.retryable || attempt > retries) throw err;
        // Un 429 est refusé avant tout traitement : on peut réessayer même une écriture.
        const rateLimited = err.status === 429;
        if (!isRead && !rateLimited) throw err;
        const delay = rateLimited
          ? Math.max(err.retryAfterMs ?? 0, rateLimitBackoffMs * 2 ** (attempt - 1))
          : 200 * 2 ** (attempt - 1);
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }
  }

  return {
    call,

    searchRead<T>(model: string, domain: Domain, fields: string[], opts: SearchReadOptions = {}) {
      return call<T[]>(model, "search_read", { domain, fields, ...opts });
    },

    searchCount(model: string, domain: Domain) {
      return call<number>(model, "search_count", { domain });
    },

    read<T>(model: string, ids: number[], fields: string[]) {
      return call<T[]>(model, "read", { ids, fields });
    },

    /** Crée un ou plusieurs enregistrements ; renvoie leurs ids. */
    create(model: string, valsList: Record<string, unknown>[], context?: Record<string, unknown>) {
      return call<number[]>(model, "create", { vals_list: valsList, ...(context ? { context } : {}) });
    },
  };
}

export type OdooClient = ReturnType<typeof createOdooClient>;
