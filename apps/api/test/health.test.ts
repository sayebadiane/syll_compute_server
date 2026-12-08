import { describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { createCatalogService } from "../src/modules/catalog/service.js";
import { noImages, noOrders, sampleCatalog, testConfig, noReviews } from "./fixtures.js";

describe("GET /health", () => {
  it("répond ok", async () => {
    const catalog = createCatalogService({ fetchCatalog: async () => sampleCatalog }, { ttlMs: 0 });
    const app = buildApp({ config: testConfig, catalog, images: noImages, orders: noOrders, reviews: noReviews });
    const res = await app.inject({ method: "GET", url: "/health" });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: "ok" });
  });
});

describe("erreurs inattendues", () => {
  it("ne divulguent pas le détail interne au navigateur", async () => {
    const catalog = createCatalogService({ fetchCatalog: async () => sampleCatalog }, { ttlMs: 0 });
    const images = {
      ...noImages,
      getImage: async () => {
        throw new Error("Odoo 500 : Invalid field 'datas'");
      },
    };
    const app = buildApp({ config: testConfig, catalog, images, orders: noOrders, reviews: noReviews });
    const res = await app.inject({ url: "/img/7/400.webp" });
    expect(res.statusCode).toBe(500);
    expect(res.body).not.toContain("datas");
  });
});
