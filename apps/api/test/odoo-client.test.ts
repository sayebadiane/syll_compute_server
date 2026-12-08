import { describe, expect, it, vi } from "vitest";
import { createOdooClient, OdooError } from "../src/odoo/client.js";

function fakeFetch(...responses: Array<{ status: number; body: unknown } | Error>) {
  const queue = [...responses];
  return vi.fn(async () => {
    const next = queue.shift();
    if (!next) throw new Error("aucune réponse prévue");
    if (next instanceof Error) throw next;
    return new Response(JSON.stringify(next.body), { status: next.status });
  });
}

function client(fetchMock: ReturnType<typeof fakeFetch>, extra: Partial<Parameters<typeof createOdooClient>[0]> = {}) {
  return createOdooClient({
    url: "https://exemple.odoo.com",
    db: "exemple",
    apiKey: "cle-secrete",
    retries: 2,
    rateLimitBackoffMs: 5,
    fetch: fetchMock as unknown as typeof fetch,
    ...extra,
  });
}

describe("createOdooClient", () => {
  it("envoie la bonne requête JSON-2", async () => {
    const fetchMock = fakeFetch({ status: 200, body: [{ id: 1, name: "hp 840" }] });
    const rows = await client(fetchMock).searchRead("product.product", [["sale_ok", "=", true]], ["name"], { limit: 3 });

    expect(rows).toEqual([{ id: 1, name: "hp 840" }]);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://exemple.odoo.com/json/2/product.product/search_read");
    expect(init.headers).toMatchObject({ Authorization: "bearer cle-secrete", "X-Odoo-Database": "exemple" });
    expect(JSON.parse(init.body as string)).toEqual({ domain: [["sale_ok", "=", true]], fields: ["name"], limit: 3 });
  });

  it("transforme une erreur Odoo en OdooError sans la trace serveur", async () => {
    const fetchMock = fakeFetch({
      status: 404,
      body: { name: "werkzeug.exceptions.NotFound", message: "the model 'sale.order' does not exist", debug: "Traceback…" },
    });
    const err = await client(fetchMock).searchCount("sale.order", []).catch((e) => e);

    expect(err).toBeInstanceOf(OdooError);
    expect(err.status).toBe(404);
    expect(err.odooName).toBe("werkzeug.exceptions.NotFound");
    expect(err.message).not.toContain("Traceback");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("réessaie une lecture après une erreur 503", async () => {
    const fetchMock = fakeFetch({ status: 503, body: {} }, { status: 200, body: 7 });
    await expect(client(fetchMock).searchCount("product.product", [])).resolves.toBe(7);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("ne réessaie jamais une création (risque de doublon)", async () => {
    const fetchMock = fakeFetch(new Error("connexion coupée"), { status: 200, body: [42] });
    const err = await client(fetchMock).create("res.partner", [{ name: "Awa" }]).catch((e) => e);

    expect(err).toBeInstanceOf(OdooError);
    expect(err.status).toBe(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("réessaie après un refus 429 d'Odoo Online, même pour une écriture", async () => {
    const limited = () => new Response("<html><title>Rate limit exceeded</title></html>", { status: 429 });
    const fetchMock = vi.fn(async () => limited());
    fetchMock.mockImplementationOnce(async () => limited()).mockImplementationOnce(async () => new Response("[42]", { status: 200 }));
    await expect(client(fetchMock as never).create("res.partner", [{ name: "Awa" }])).resolves.toEqual([42]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("garde un message lisible quand Odoo renvoie une page HTML", async () => {
    const fetchMock = vi.fn(async () => new Response("<html><title>Rate limit exceeded</title></html>", { status: 429 }));
    const err = await client(fetchMock as never, { retries: 0 }).searchCount("product.product", []).catch((e) => e);
    expect(err.message).toBe("Odoo 429 (product.product.search_count) : Rate limit exceeded");
  });

  it("n'envoie jamais plus de requêtes simultanées que la limite", async () => {
    let inFlight = 0;
    let peak = 0;
    const fetchMock = vi.fn(async () => {
      inFlight++;
      peak = Math.max(peak, inFlight);
      await new Promise((r) => setTimeout(r, 10));
      inFlight--;
      return new Response("1", { status: 200 });
    });
    const odoo = client(fetchMock as never, { maxConcurrent: 2 });
    await Promise.all(Array.from({ length: 7 }, () => odoo.searchCount("product.product", [])));
    expect(fetchMock).toHaveBeenCalledTimes(7);
    expect(peak).toBe(2);
  });
});
