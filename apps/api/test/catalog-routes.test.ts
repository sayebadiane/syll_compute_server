import { describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { createCatalogService } from "../src/modules/catalog/service.js";
import { noImages, noOrders, sampleCatalog, testConfig, noReviews } from "./fixtures.js";

function appWith(fetchCatalog: () => Promise<typeof sampleCatalog>) {
  const catalog = createCatalogService({ fetchCatalog }, { ttlMs: 60_000 });
  return buildApp({ config: testConfig, catalog, images: noImages, orders: noOrders, reviews: noReviews });
}

const app = appWith(async () => sampleCatalog);

describe("GET /api/products", () => {
  it("liste les produits avec en-tête de cache", async () => {
    const res = await app.inject({ url: "/api/products?sort=price_asc&limit=2" });
    expect(res.statusCode).toBe(200);
    expect(res.headers["cache-control"]).toContain("max-age=60");
    expect(res.json()).toMatchObject({ total: 3, page: 1, pageCount: 2 });
    expect(res.json().items).toHaveLength(2);
  });

  it("refuse des paramètres invalides", async () => {
    const res = await app.inject({ url: "/api/products?sort=hack&limit=1000" });
    expect(res.statusCode).toBe(400);
    expect(res.json().details).toHaveProperty("sort");
    expect(res.json().details).toHaveProperty("limit");
  });

  it("renvoie 503 si le catalogue n'a jamais pu être chargé", async () => {
    const broken = appWith(async () => {
      throw new Error("Odoo hors ligne");
    });
    const res = await broken.inject({ url: "/api/products" });
    expect(res.statusCode).toBe(503);
    expect(res.body).not.toContain("Odoo hors ligne");
  });
});

describe("GET /api/products/:slug", () => {
  it("trouve un produit par son slug ou son id", async () => {
    expect((await app.inject({ url: "/api/products/hp-zbook-14-7" })).json().name).toBe("HP Zbook 14");
    expect((await app.inject({ url: "/api/products/7" })).json().name).toBe("HP Zbook 14");
  });

  it("renvoie 404 pour un produit inconnu ou en rupture", async () => {
    expect((await app.inject({ url: "/api/products/inconnu-999" })).statusCode).toBe(404);
    expect((await app.inject({ url: "/api/products/pas-d-id" })).statusCode).toBe(404);
  });
});

describe("GET /api/categories", () => {
  it("liste les catégories non vides", async () => {
    const res = await app.inject({ url: "/api/categories" });
    expect(res.json().map((c: { name: string }) => c.name)).toEqual(["HP", "Audio"]);
  });
});
