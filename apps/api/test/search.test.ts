import { describe, expect, it } from "vitest";
import { normalizeSearch, queryTerms } from "../src/lib/search.js";
import { createCatalogService, type ProductQuery } from "../src/modules/catalog/service.js";
import type { Catalog } from "../src/modules/catalog/types.js";
import { product } from "./fixtures.js";

describe("normalizeSearch", () => {
  it("unifie accents, majuscules et unités", () => {
    expect(normalizeSearch("Écran 14″ — 16 Go DDR4, 512GB SSD, 1 To")).toBe("ecran 14 16go ddr4 512go ssd 1to");
  });
});

describe("queryTerms", () => {
  it("ajoute les synonymes et gère le pluriel", () => {
    expect(queryTerms("PC")[0]).toContain("ordinateur");
    expect(queryTerms("ordinateurs")[0]).toContain("ordinateur");
    expect(queryTerms("occasion")[0]).toContain("venant");
  });
});

// Catalogue proche du vrai : ordinateurs HP avec étiquettes et caractéristiques.
const catalog: Catalog = {
  products: [
    product({
      id: 7,
      name: "HP Zbook 14",
      price: 210_000,
      categoryIds: [3],
      tagIds: [1],
      description: "HP Zbook Firefly 14 G7 Tactile Core i5-10310U I 16Go I 512Go SSD [Remis à Neuf]",
      details: "CPU : Intel Core i5-10310U\nRAM : 16Go DDR4",
    }),
    product({ id: 6, name: "hp 840", price: 160_000, categoryIds: [3], tagIds: [2], details: "RAM : 8 Go\nCPU : Intel Core i7" }),
    product({ id: 9, name: "Écouteurs Bluetooth", price: 15_000, categoryIds: [4] }),
  ],
  categories: [
    { id: 3, slug: "ordinateurs-3", name: "Ordinateurs", parentId: null, productCount: 2 },
    { id: 4, slug: "audio-4", name: "Audio", parentId: null, productCount: 1 },
  ],
  tags: [
    { id: 1, slug: "venant-1", name: "venant", color: null, description: null, productCount: 1 },
    { id: 2, slug: "neuf-2", name: "Neuf", color: null, description: null, productCount: 1 },
  ],
  reviews: new Map(),
};

const service = createCatalogService({ fetchCatalog: async () => catalog }, { ttlMs: 60_000 });
const search = async (q: string, extra: Partial<ProductQuery> = {}) => {
  const page = await service.listProducts({ q, sort: "name", page: 1, limit: 24, ...extra });
  return { names: page.items.map((p) => p.name), approximate: page.approximate ?? false };
};

describe("recherche dans le catalogue", () => {
  it.each([
    ["ordinateur", ["HP Zbook 14", "hp 840"]],
    ["pc portable", ["HP Zbook 14", "hp 840"]],
    ["laptop", ["HP Zbook 14", "hp 840"]],
    ["i5", ["HP Zbook 14"]],
    ["16 go", ["HP Zbook 14"]],
    ["firefly", ["HP Zbook 14"]],
    ["venant", ["HP Zbook 14"]],
    ["occasion", ["HP Zbook 14"]],
    ["reconditionné", ["HP Zbook 14"]],
    ["neuf", ["HP Zbook 14", "hp 840"]],
    ["ecouteur", ["Écouteurs Bluetooth"]],
    ["zbo", ["HP Zbook 14"]],
  ])("« %s » trouve %j", async (q, expected) => {
    expect((await search(q)).names.sort()).toEqual([...expected].sort());
  });

  it("classe par pertinence : le nom passe avant la description", async () => {
    expect((await search("hp i7")).names).toEqual(["hp 840"]);
    expect((await search("zbook")).names[0]).toBe("HP Zbook 14");
  });

  it("ne trouve pas un mot au milieu d'un autre", async () => {
    expect((await search("ram")).names.sort()).toEqual(["HP Zbook 14", "hp 840"]);
    expect((await search("gramme")).names).toEqual([]);
  });

  it("propose des résultats approchants quand aucun produit n'a tous les mots", async () => {
    expect(await search("macbook hp")).toEqual({ names: ["hp 840", "HP Zbook 14"], approximate: true });
    expect(await search("iphone")).toEqual({ names: [], approximate: false });
  });

  it("respecte un tri choisi par le client", async () => {
    expect((await search("ordinateur", { sort: "price_asc" })).names).toEqual(["hp 840", "HP Zbook 14"]);
  });
});
