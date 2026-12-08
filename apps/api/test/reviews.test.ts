import { describe, expect, it, vi } from "vitest";
import { buildApp } from "../src/app.js";
import { createOdooCatalogSource } from "../src/modules/catalog/odoo-source.js";
import { createCatalogService } from "../src/modules/catalog/service.js";
import { parseReviewMessage, publicAuthorName, reviewSubject } from "../src/modules/reviews/odoo-reviews.js";
import type { OdooClient } from "../src/odoo/client.js";
import { noImages, noOrders, sampleCatalog, testConfig } from "./fixtures.js";

describe("format des avis dans Odoo", () => {
  it("publie seulement le prénom et l'initiale", () => {
    expect(publicAuthorName("awa diop")).toBe("Awa D.");
    expect(publicAuthorName("Mamadou Lamine Ndiaye")).toBe("Mamadou N.");
    expect(publicAuthorName("Fatou")).toBe("Fatou");
  });

  it("relit un avis : note, auteur, achat vérifié, commentaire sans le téléphone", () => {
    const review = parseReviewMessage({
      id: 42,
      res_id: 7,
      subject: reviewSubject(4, "Awa D.", true),
      body: "<p>Très bon PC, livré en 24 h.<br><br>Téléphone : +221 77 731 25 66 — Awa Diop (non publié)</p>",
      date: "2026-11-26 10:00:00",
      reaction_ids: [1],
    });
    expect(review).toEqual({
      id: 42,
      templateId: 7,
      rating: 4,
      author: "Awa D.",
      verified: true,
      comment: "Très bon PC, livré en 24 h.",
      date: "2026-11-26T10:00:00Z",
    });
  });

  it("ignore les messages qui ne sont pas des avis", () => {
    expect(parseReviewMessage({ id: 1, res_id: 7, subject: "Re: devis", body: "x", date: "2026-11-26 10:00:00", reaction_ids: [1] })).toBeNull();
  });
});

describe("note moyenne dans le catalogue", () => {
  it("calcule la moyenne des avis publiés du modèle de produit", async () => {
    const searchRead = vi.fn(async (model: string) => {
      if (model === "product.product") {
        return [
          {
            id: 7,
            product_tmpl_id: [70, "HP Zbook 14"],
            display_name: "HP Zbook 14",
            lst_price: 210_000,
            free_qty: 8,
            pos_categ_ids: [],
            all_product_tag_ids: [],
            default_code: false,
            description_sale: false,
            public_description: false,
            pos_optional_product_ids: [],
            write_date: "2026-11-25 19:00:00",
          },
        ];
      }
      if (model === "mail.message") {
        return [5, 4, 4].map((rating, i) => ({
          id: i + 1,
          res_id: 70,
          subject: reviewSubject(rating, "Client", false),
          body: "<p>Très bien</p>",
          date: "2026-11-26 10:00:00",
          reaction_ids: [1],
        }));
      }
      return [];
    });
    const odoo = { searchRead, call: vi.fn(async () => []) } as unknown as OdooClient;
    const catalog = await createOdooCatalogSource(odoo).fetchCatalog();
    expect(catalog.products[0]?.rating).toEqual({ average: 4.3, count: 3 });
    // Seuls les messages ayant au moins une réaction (validés par le vendeur) sont demandés.
    expect(searchRead).toHaveBeenCalledWith("mail.message", expect.arrayContaining([["reaction_ids", "!=", false]]), expect.any(Array), expect.any(Object));
  });
});

describe("POST /api/reviews", () => {
  function setup(purchased: boolean) {
    const catalog = createCatalogService({ fetchCatalog: async () => sampleCatalog }, { ttlMs: 60_000 });
    const reviews = {
      fetchPublishedReviews: vi.fn(async () => new Map()),
      hasPurchased: vi.fn(async () => purchased),
      postReview: vi.fn(async () => 99),
    };
    const app = buildApp({ config: testConfig, catalog, images: noImages, orders: noOrders, reviews });
    const post = (payload: object, ip = "41.82.0.1") =>
      app.inject({ method: "POST", url: "/api/reviews", payload, headers: { "x-client-ip": ip } });
    return { reviews, post };
  }
  const valid = { productId: 7, name: "Awa Diop", phone: "77 731 25 66", rating: 5, comment: "Excellent ordinateur, très rapide." };

  it("dépose l'avis dans Odoo, en attente de validation, avec achat vérifié", async () => {
    const { reviews, post } = setup(true);
    const res = await post(valid);
    expect(res.statusCode).toBe(201);
    expect(res.json()).toEqual({ status: "pending", verified: true });
    expect(reviews.hasPurchased).toHaveBeenCalledWith("+221777312566", 7);
    expect(reviews.postReview).toHaveBeenCalledWith(
      7,
      "Avis client — 5/5 — Awa D. — achat vérifié",
      expect.stringContaining("Excellent ordinateur"),
    );
  });

  it("refuse un avis incomplet avec des messages en français", async () => {
    const { reviews, post } = setup(false);
    const res = await post({ productId: 7, name: "A", phone: "12", rating: 0, comment: "Bof" });
    expect(res.statusCode).toBe(400);
    expect(res.json().fields).toEqual({
      name: "Au moins 2 caractères",
      phone: "Numéro sénégalais invalide",
      rating: "Choisissez une note",
      comment: "Au moins 10 caractères",
    });
    expect(reviews.postReview).not.toHaveBeenCalled();
  });

  it("limite à 3 avis par heure et par client", async () => {
    const { post } = setup(false);
    const statuses = [];
    for (let i = 0; i < 4; i++) statuses.push((await post(valid)).statusCode);
    expect(statuses).toEqual([201, 201, 201, 429]);
  });
});

describe("fraîcheur des avis", () => {
  it("relit les avis toutes les minutes, sans attendre le rafraîchissement du catalogue", async () => {
    let time = 0;
    const review = (author: string) => ({ id: 1, author, rating: 5, comment: "Très bien", date: "2026-11-26T10:00:00Z", verified: false });
    const fetchCatalog = vi.fn(async () => sampleCatalog);
    const fetchReviews = vi
      .fn()
      .mockResolvedValueOnce(new Map([[7, [review("Awa D.")]]]))
      .mockResolvedValueOnce(new Map([[7, [review("Awa D."), review("Moussa")]]]));
    const service = createCatalogService({ fetchCatalog, fetchReviews }, { ttlMs: 300_000, reviewsTtlMs: 60_000, now: () => time });

    expect((await service.getReviews(7))?.map((r) => r.author)).toEqual(["Awa D."]);
    time += 61_000; // le vendeur valide un nouvel avis ; une minute plus tard il est visible
    expect((await service.getReviews(7))?.map((r) => r.author)).toEqual(["Awa D.", "Moussa"]);
    expect(fetchCatalog).toHaveBeenCalledTimes(1);
  });

  it("garde la dernière liste connue si Odoo ne répond pas", async () => {
    let time = 0;
    const fetchReviews = vi
      .fn()
      .mockResolvedValueOnce(new Map([[7, [{ id: 1, author: "Awa D.", rating: 5, comment: "Bien", date: "2026-11-26T10:00:00Z", verified: false }]]]))
      .mockRejectedValueOnce(new Error("429"));
    const service = createCatalogService({ fetchCatalog: async () => sampleCatalog, fetchReviews }, { ttlMs: 300_000, now: () => time });
    await service.getReviews(7);
    time += 61_000;
    expect((await service.getReviews(7))?.map((r) => r.author)).toEqual(["Awa D."]);
  });
});
