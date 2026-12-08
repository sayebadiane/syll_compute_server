import sharp from "sharp";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { buildApp } from "../src/app.js";
import { createCatalogService } from "../src/modules/catalog/service.js";
import { createImageService } from "../src/modules/images/service.js";
import { noOrders, sampleCatalog, testConfig, noReviews } from "./fixtures.js";

let photo: Buffer;

beforeAll(async () => {
  // Photo de 1600x1200 au format PNG, comme un vendeur pourrait en envoyer dans Odoo.
  photo = await sharp({ create: { width: 1600, height: 1200, channels: 3, background: "#3366cc" } })
    .png()
    .toBuffer();
});

function setup() {
  const catalog = createCatalogService({ fetchCatalog: async () => sampleCatalog }, { ttlMs: 60_000 });
  // Le produit 7 a une photo, le 6 n'en a pas.
  const fetchImage = vi.fn(async (id: number) => (id === 7 ? photo : null));
  // Pièce jointe 501 : galerie du produit 7 ; 777 existe dans Odoo mais n'appartient à aucun produit public.
  const fetchAttachment = vi.fn(async (id: number) => (id === 501 || id === 777 ? photo : null));
  const images = createImageService({ fetchImage, fetchAttachment }, catalog);
  const app = buildApp({ config: testConfig, catalog, images, orders: noOrders, reviews: noReviews });
  return { app, fetchImage, fetchAttachment };
}

describe("GET /img/:id/:width.webp", () => {
  it("renvoie un WebP redimensionné avec cache long quand la version est fournie", async () => {
    const { app } = setup();
    const res = await app.inject({ url: "/img/7/400.webp?v=2026-11-25" });

    expect(res.statusCode).toBe(200);
    expect(res.headers["content-type"]).toBe("image/webp");
    expect(res.headers["cache-control"]).toContain("immutable");
    const meta = await sharp(res.rawPayload).metadata();
    expect(meta).toMatchObject({ format: "webp", width: 400, height: 300 });
  });

  it("met en cache : une seule lecture Odoo pour des requêtes répétées", async () => {
    const { app, fetchImage } = setup();
    await Promise.all([app.inject({ url: "/img/7/200.webp" }), app.inject({ url: "/img/7/200.webp" })]);
    await app.inject({ url: "/img/7/200.webp" });
    expect(fetchImage).toHaveBeenCalledTimes(1);
  });

  it("renvoie 404 pour un produit sans photo, sans interroger Odoo", async () => {
    const { app, fetchImage } = setup();
    expect((await app.inject({ url: "/img/6/400.webp" })).statusCode).toBe(404);
    expect(fetchImage).not.toHaveBeenCalled();
  });

  it("refuse les tailles non prévues et les produits hors catalogue", async () => {
    const { app, fetchImage } = setup();
    expect((await app.inject({ url: "/img/7/5000.webp" })).statusCode).toBe(404);
    expect((await app.inject({ url: "/img/7/400.png" })).statusCode).toBe(404);
    expect((await app.inject({ url: "/img/999/400.webp" })).statusCode).toBe(404);
    expect(fetchImage).not.toHaveBeenCalled();
  });
});

describe("GET /img/:id/gallery/:attachmentId/:width.webp", () => {
  it("sert une photo de galerie du produit", async () => {
    const { app } = setup();
    const res = await app.inject({ url: "/img/7/gallery/501/800.webp" });
    expect(res.statusCode).toBe(200);
    expect(res.headers["cache-control"]).toContain("immutable");
    expect((await sharp(res.rawPayload).metadata()).width).toBe(800);
  });

  it("refuse une pièce jointe qui n'appartient pas au produit", async () => {
    const { app, fetchAttachment } = setup();
    expect((await app.inject({ url: "/img/7/gallery/777/400.webp" })).statusCode).toBe(404);
    expect((await app.inject({ url: "/img/6/gallery/501/400.webp" })).statusCode).toBe(404);
    expect(fetchAttachment).not.toHaveBeenCalled();
  });
});
