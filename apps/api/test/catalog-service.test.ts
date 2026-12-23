import { describe, expect, it, vi } from "vitest";
import { CatalogUnavailableError, createCatalogService, type ProductQuery } from "../src/modules/catalog/service.js";
import { sampleCatalog } from "./fixtures.js";

const baseQuery: ProductQuery = { sort: "name", page: 1, limit: 24 };

function setup() {
  let time = 0;
  const fetchCatalog = vi.fn(async () => sampleCatalog);
  const service = createCatalogService({ fetchCatalog }, { ttlMs: 60_000, now: () => time });
  return { service, fetchCatalog, advance: (ms: number) => (time += ms) };
}

const names = (page: { items: { name: string }[] }) => page.items.map((p) => p.name);

describe("listProducts", () => {
  it("recherche sans tenir compte des accents ni des majuscules", async () => {
    const { service } = setup();
    expect(names(await service.listProducts({ ...baseQuery, q: "ecouteurs" }))).toEqual(["Écouteurs Sans Fil"]);
    expect(names(await service.listProducts({ ...baseQuery, q: "zbook HP" }))).toEqual(["HP Zbook 14"]);
    expect(names(await service.listProducts({ ...baseQuery, q: "ec-01" }))).toEqual(["Écouteurs Sans Fil"]);
  });

  it("filtre par catégorie et par prix", async () => {
    const { service } = setup();
    expect(names(await service.listProducts({ ...baseQuery, category: 1 }))).toEqual(["hp 840", "HP Zbook 14"]);
    expect(names(await service.listProducts({ ...baseQuery, minPrice: 100_000, maxPrice: 200_000 }))).toEqual(["hp 840"]);
  });

  it("trie par prix et par nouveauté", async () => {
    const { service } = setup();
    expect(names(await service.listProducts({ ...baseQuery, sort: "price_desc" }))[0]).toBe("HP Zbook 14");
    expect(names(await service.listProducts({ ...baseQuery, sort: "price_asc" }))[0]).toBe("Écouteurs Sans Fil");
    expect(names(await service.listProducts({ ...baseQuery, sort: "newest" }))[0]).toBe("HP Zbook 14");
  });

  it("pagine", async () => {
    const { service } = setup();
    const page2 = await service.listProducts({ ...baseQuery, sort: "price_asc", page: 2, limit: 2 });
    expect(page2).toMatchObject({ total: 3, page: 2, pageCount: 2 });
    expect(names(page2)).toEqual(["HP Zbook 14"]);
  });
});

describe("cache", () => {
  it("n'interroge la source qu'une fois pendant la durée du cache", async () => {
    const { service, fetchCatalog, advance } = setup();
    await Promise.all([service.listProducts(baseQuery), service.listProducts(baseQuery)]);
    await service.getProduct(6);
    expect(fetchCatalog).toHaveBeenCalledTimes(1);

    advance(61_000);
    await service.getProduct(6);
    expect(fetchCatalog).toHaveBeenCalledTimes(2);
  });

  it("sert l'ancienne version si la source tombe après expiration", async () => {
    const { service, fetchCatalog, advance } = setup();
    await service.getCatalog();
    fetchCatalog.mockRejectedValueOnce(new Error("Odoo hors ligne"));
    advance(61_000);
    await expect(service.getProduct(7)).resolves.toMatchObject({ name: "HP Zbook 14" });
  });

  it("sert l'ancienne version sans attendre si la source ne répond plus", async () => {
    let time = 0;
    const fetchCatalog = vi.fn(async () => sampleCatalog);
    const fetchReviews = vi.fn(() => new Promise<never>(() => {}));
    const service = createCatalogService({ fetchCatalog, fetchReviews }, { ttlMs: 60_000, refreshWaitMs: 20, now: () => time });
    await service.getCatalog();
    fetchCatalog.mockImplementation(() => new Promise<never>(() => {}));
    time += 61_000;
    await expect(service.getProduct(7)).resolves.toMatchObject({ name: "HP Zbook 14" });
    await expect(service.getReviews(7)).resolves.toEqual([]);
    expect(fetchCatalog).toHaveBeenCalledTimes(2);
  });

  it("signale l'indisponibilité s'il n'y a encore aucune version en cache", async () => {
    const { service, fetchCatalog } = setup();
    fetchCatalog.mockRejectedValueOnce(new Error("Odoo hors ligne"));
    await expect(service.getCatalog()).rejects.toBeInstanceOf(CatalogUnavailableError);
  });
});

describe("étiquettes", () => {
  it("filtre par étiquette et masque les étiquettes sans produit", async () => {
    const { service } = setup();
    expect(names(await service.listProducts({ ...baseQuery, tag: 1 }))).toEqual(["hp 840"]);
    expect((await service.listTags()).map((t) => t.name)).toEqual(["Venant"]);
  });
});

describe("listCategories", () => {
  it("masque les catégories sans produit en stock", async () => {
    const { service } = setup();
    expect((await service.listCategories()).map((c) => c.name)).toEqual(["HP", "Audio"]);
  });
});

describe("produits optionnels", () => {
  it("propose les accessoires d'abord, puis les produits de la même catégorie", async () => {
    const catalog = {
      ...sampleCatalog,
      products: sampleCatalog.products.map((p) => (p.id === 6 ? { ...p, optionalIds: [7, 9, 404] } : p)),
    };
    const service = createCatalogService({ fetchCatalog: async () => catalog }, { ttlMs: 60_000 });
    expect((await service.getOptionalProducts(6))!.map((p) => p.id)).toEqual([9, 7]);
    expect(await service.getOptionalProducts(404)).toBeNull();
  });
});
