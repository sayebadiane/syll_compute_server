import { describe, expect, it } from "vitest";
import { detectBrand } from "../src/modules/catalog/brands.js";
import { createCatalogService } from "../src/modules/catalog/service.js";
import { product } from "./fixtures.js";

describe("detectBrand", () => {
  it.each([
    ["hp 840", "HP"],
    ["HP Zbook 14", "HP"],
    ["EliteBook 840 G6 i5", "HP"],
    ["ThinkPad T480", "Lenovo"],
    ["MacBook Air M1", "Apple"],
    ["iPhone 13 Pro", "Apple"],
    ["Samsung Galaxy A54", "Samsung"],
    ["Dell Latitude 5420", "Dell"],
    ["Écouteurs JBL Tune", "JBL"],
  ])("« %s » -> %s", (name, brand) => {
    expect(detectBrand(name)).toBe(brand);
  });

  it("ne devine pas au hasard", () => {
    expect(detectBrand("Câble USB-C 2 m")).toBeNull();
    expect(detectBrand("Chapeau")).toBeNull(); // « hp » au milieu d'un mot ne compte pas
  });
});

describe("filtre par marque", () => {
  const service = createCatalogService(
    {
      fetchCatalog: async () => ({
        products: [
          product({ id: 1, name: "hp 840", brand: "HP", categoryIds: [3] }),
          product({ id: 2, name: "HP Zbook", brand: "HP", categoryIds: [3] }),
          product({ id: 3, name: "ThinkPad T480", brand: "Lenovo", categoryIds: [3] }),
          product({ id: 4, name: "Galaxy A54", brand: "Samsung", categoryIds: [5] }),
          product({ id: 5, name: "Câble", brand: null, categoryIds: [6] }),
        ],
        categories: [],
        tags: [],
        reviews: new Map(),
      }),
    },
    { ttlMs: 60_000 },
  );

  it("liste les marques avec leur nombre de produits, par catégorie si demandé", async () => {
    expect(await service.listBrands()).toEqual([
      { slug: "hp", name: "HP", productCount: 2 },
      { slug: "lenovo", name: "Lenovo", productCount: 1 },
      { slug: "samsung", name: "Samsung", productCount: 1 },
    ]);
    expect((await service.listBrands(3)).map((b) => b.name)).toEqual(["HP", "Lenovo"]);
  });

  it("filtre par marque et la marque est cherchable", async () => {
    const hp = await service.listProducts({ brand: "hp", sort: "name", page: 1, limit: 10 });
    expect(hp.items.map((p) => p.name)).toEqual(["hp 840", "HP Zbook"]);
    const search = await service.listProducts({ q: "lenovo", sort: "name", page: 1, limit: 10 });
    expect(search.items.map((p) => p.name)).toEqual(["ThinkPad T480"]);
  });
});
