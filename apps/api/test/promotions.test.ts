import { describe, expect, it, vi } from "vitest";
import { createOdooCatalogSource } from "../src/modules/catalog/odoo-source.js";
import { type PromotionRule, promoPrice } from "../src/modules/catalog/promotions.js";
import { createCatalogService } from "../src/modules/catalog/service.js";
import { createOdooOrderGateway } from "../src/modules/orders/gateway.js";
import type { OdooClient } from "../src/odoo/client.js";
import { product } from "./fixtures.js";

const now = new Date("2026-11-26T12:00:00Z");
const zbook = { id: 7, templateId: 70, listPrice: 210_000 };
const rule = (r: Partial<PromotionRule>): PromotionRule => ({
  scope: "product",
  productId: null,
  templateId: 70,
  kind: "fixed",
  value: 190_000,
  start: null,
  end: null,
  ...r,
});

describe("promoPrice", () => {
  it("applique un prix fixe ou une remise en %", () => {
    expect(promoPrice(zbook, [rule({})], now)).toBe(190_000);
    expect(promoPrice(zbook, [rule({ kind: "percentage", value: 10 })], now)).toBe(189_000);
  });

  it("respecte les dates de début et de fin", () => {
    expect(promoPrice(zbook, [rule({ start: new Date("2026-12-01T00:00:00Z") })], now)).toBeNull();
    expect(promoPrice(zbook, [rule({ end: new Date("2026-11-20T00:00:00Z") })], now)).toBeNull();
  });

  it("prend la règle la plus précise et ignore une « promo » qui ne baisse pas le prix", () => {
    const rules = [rule({ scope: "global", templateId: null, kind: "percentage", value: 5 }), rule({ scope: "variant", productId: 7, value: 180_000 })];
    expect(promoPrice(zbook, rules, now)).toBe(180_000);
    expect(promoPrice(zbook, [rule({ value: 250_000 })], now)).toBeNull();
    expect(promoPrice({ ...zbook, templateId: 99 }, [rule({})], now)).toBeNull();
  });
});

/** Faux Odoo : 1 produit, une liste « Promo -10 % », des ventes de caisse et de factures. */
function fakeOdoo() {
  const searchRead = vi.fn(async (model: string) => {
    switch (model) {
      case "product.product":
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
      case "product.pricelist":
        return [{ id: 3 }];
      case "product.pricelist.item":
        return [
          {
            applied_on: "1_product",
            product_id: false,
            product_tmpl_id: [70, "HP Zbook 14"],
            compute_price: "percentage",
            fixed_price: 0,
            percent_price: 10,
            date_start: "2026-11-01 00:00:00",
            date_end: "2026-12-31 23:59:59",
          },
        ];
      default:
        return [];
    }
  });
  const call = vi.fn(async (model: string) =>
    model === "pos.order.line" ? [{ product_id: [7, "HP Zbook 14"], "qty:sum": 3 }] : [{ product_id: [7, "HP Zbook 14"], "quantity:sum": 2 }],
  );
  return { searchRead, call } as unknown as OdooClient;
}

describe("catalogue et commande avec promotion", () => {
  it("affiche le prix promo, le prix barré et les ventes", async () => {
    const catalog = await createOdooCatalogSource(fakeOdoo(), { now: () => now }).fetchCatalog();
    expect(catalog.products[0]).toMatchObject({ price: 189_000, compareAtPrice: 210_000, popularity: 5 });
  });

  it("facture le même prix promo que celui affiché", async () => {
    const products = await createOdooOrderGateway(fakeOdoo(), { now: () => now }).fetchProducts([7]);
    expect(products.get(7)?.price).toBe(189_000);
  });

  it("reste disponible si les promotions ou les ventes sont illisibles", async () => {
    const odoo = fakeOdoo();
    (odoo.call as ReturnType<typeof vi.fn>).mockRejectedValue(new Error("droits insuffisants"));
    const onOptionalError = vi.fn();
    const catalog = await createOdooCatalogSource(odoo, { now: () => now, onOptionalError }).fetchCatalog();
    expect(catalog.products[0]).toMatchObject({ popularity: 0, price: 189_000 });
    expect(onOptionalError).toHaveBeenCalledWith("ventes", expect.any(Error));
  });
});

describe("tri « Les plus vendus » et filtre promotions", () => {
  const service = createCatalogService(
    {
      fetchCatalog: async () => ({
        products: [
          product({ id: 1, name: "A", popularity: 2 }),
          product({ id: 2, name: "B", popularity: 9, price: 90_000, compareAtPrice: 100_000 }),
          product({ id: 3, name: "C", popularity: 0 }),
        ],
        categories: [],
        tags: [],
        reviews: new Map(),
      }),
    },
    { ttlMs: 60_000 },
  );
  it("trie par ventes et filtre les promotions", async () => {
    const popular = await service.listProducts({ sort: "popular", page: 1, limit: 10 });
    expect(popular.items.map((p) => p.name)).toEqual(["B", "A", "C"]);
    const promos = await service.listProducts({ sort: "name", promo: true, page: 1, limit: 10 });
    expect(promos.items.map((p) => p.name)).toEqual(["B"]);
  });
});
