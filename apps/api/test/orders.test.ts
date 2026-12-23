import type { OrderRequest } from "@syll/shared";
import { describe, expect, it, vi } from "vitest";
import { buildApp } from "../src/app.js";
import { formatSenegalPhone, normalizeSenegalPhone } from "../src/lib/phone.js";
import type { PricedProduct } from "../src/modules/cart/quote.js";
import { createCatalogService } from "../src/modules/catalog/service.js";
import type { ExistingOrder, OrderGateway } from "../src/modules/orders/gateway.js";
import { createOrderService } from "../src/modules/orders/service.js";
import { noImages, noReviews, sampleCatalog, testConfig } from "./fixtures.js";

describe("normalizeSenegalPhone", () => {
  it.each([
    ["77 731 25 66", "+221777312566"],
    ["+221 78 364 40 35", "+221783644035"],
    ["00221776511545", "+221776511545"],
    ["221-70-123-45-67", "+221701234567"],
    ["33 849 06 66", "+221338490666"],
  ])("%s -> %s", (input, expected) => {
    expect(normalizeSenegalPhone(input)).toBe(expected);
  });

  it.each(["12345", "77 731 25", "+33 6 12 34 56 78", "77a7312566", ""])("refuse %s", (input) => {
    expect(normalizeSenegalPhone(input)).toBeNull();
  });

  it("formate pour Odoo", () => {
    expect(formatSenegalPhone("+221777312566")).toBe("+221 77 731 25 66");
  });
});

const hp840: PricedProduct = { id: 6, slug: "hp-840-6", name: "hp 840", price: 160_000, stock: 7, hasImage: true, updatedAt: "x" };
const zbook: PricedProduct = { id: 7, slug: "hp-zbook-14-7", name: "HP Zbook 14", price: 210_000, stock: 1, hasImage: true, updatedAt: "x" };

const validOrder = (overrides: Partial<OrderRequest> = {}): OrderRequest => ({
  code: "K7P3QX9M",
  customer: { name: "Awa Diop", phone: "+221777312566" },
  delivery: { region: "Dakar", city: "Dakar", address: "Sicap Liberté 6, villa 12" },
  paymentMethod: "cash",
  items: [{ productId: 6, quantity: 2 }],
  expectedTotal: 320_000,
  ...overrides,
});

/** Faux Odoo en mémoire. */
function fakeGateway(products: PricedProduct[] = [hp840, zbook]) {
  const partners = new Map<string, number>([["+221783644035", 7]]);
  const orders = new Map<string, ExistingOrder & { notes: string }>();
  const gateway = {
    fetchProducts: vi.fn(async (ids: number[]) => new Map(products.filter((p) => ids.includes(p.id)).map((p) => [p.id, p]))),
    findOrder: vi.fn(async (ref: string) => orders.get(ref) ?? null),
    findPartnerByPhone: vi.fn(async (phone: string) => partners.get(phone) ?? null),
    createPartner: vi.fn(async ({ phone }: { phone: string }) => {
      const id = 100 + partners.size;
      partners.set(normalizeSenegalPhone(phone)!, id);
      return id;
    }),
    createDraftInvoice: vi.fn(async (input: Parameters<OrderGateway["createDraftInvoice"]>[0]) => {
      const total = input.lines.reduce((s, l) => s + l.unitPrice * l.quantity, 0);
      orders.set(input.reference, {
        id: orders.size + 1,
        partnerId: input.partnerId,
        total,
        lines: input.lines.map((l) => ({ name: `#${l.productId}`, quantity: l.quantity, lineTotal: l.unitPrice * l.quantity })),
        notes: input.notesHtml,
      });
      return { id: orders.size, total };
    }),
  } satisfies OrderGateway;
  return { gateway, orders, partners };
}

const silentLog = { warn: () => {} };

describe("placeOrder", () => {
  it("crée le client puis la facture brouillon avec les prix du serveur", async () => {
    const { gateway, orders } = fakeGateway();
    const result = await createOrderService(gateway, silentLog).placeOrder(validOrder());

    expect(result).toMatchObject({ reference: "SCS-K7P3QX9M", total: 320_000 });
    expect(gateway.createPartner).toHaveBeenCalledWith({
      name: "Awa Diop",
      phone: "+221 77 731 25 66",
      street: "Sicap Liberté 6, villa 12",
      city: "Dakar",
    });
    expect(gateway.createDraftInvoice).toHaveBeenCalledWith(
      expect.objectContaining({ reference: "SCS-K7P3QX9M", lines: [{ productId: 6, quantity: 2, unitPrice: 160_000 }] }),
    );
    expect(orders.get("SCS-K7P3QX9M")!.notes).toContain("Paiement à la livraison");
    expect(orders.get("SCS-K7P3QX9M")!.notes).toContain("Dakar et banlieue");
  });

  it("déduit la livraison de la région et note région et ville pour le vendeur", async () => {
    const { gateway, orders } = fakeGateway();
    await createOrderService(gateway, silentLog).placeOrder(
      validOrder({ delivery: { region: "Thiès", city: "Mbour", address: "Quartier Tefess" } }),
    );
    const notes = orders.get("SCS-K7P3QX9M")!.notes;
    expect(notes).toContain("Baux Maraîchers");
    expect(notes).toContain("Quartier Tefess, Mbour (région de Thiès)");
    expect(gateway.createPartner).toHaveBeenCalledWith(expect.objectContaining({ city: "Mbour" }));
  });

  it("réutilise un client existant retrouvé par son téléphone", async () => {
    const { gateway } = fakeGateway();
    await createOrderService(gateway, silentLog).placeOrder(
      validOrder({ customer: { name: "Makhtar", phone: "+221783644035" } }),
    );
    expect(gateway.createPartner).not.toHaveBeenCalled();
    expect(gateway.createDraftInvoice).toHaveBeenCalledWith(expect.objectContaining({ partnerId: 7 }));
  });

  it("ne crée jamais deux fois la même commande (double envoi en 3G)", async () => {
    const { gateway } = fakeGateway();
    const service = createOrderService(gateway, silentLog);
    const first = await service.placeOrder(validOrder());
    const second = await service.placeOrder(validOrder());
    expect(second).toMatchObject({ reference: first.reference, total: first.total });
    expect(gateway.createDraftInvoice).toHaveBeenCalledTimes(1);
  });

  it("ne crée ni facture ni client en double si deux envois arrivent en même temps", async () => {
    const { gateway } = fakeGateway();
    const service = createOrderService(gateway, silentLog);
    const [first, second] = await Promise.all([service.placeOrder(validOrder()), service.placeOrder(validOrder())]);
    expect(second).toMatchObject({ reference: first.reference, total: first.total });
    expect(gateway.createPartner).toHaveBeenCalledTimes(1);
    expect(gateway.createDraftInvoice).toHaveBeenCalledTimes(1);
  });

  it("crée un seul client pour deux commandes simultanées du même téléphone", async () => {
    const { gateway } = fakeGateway();
    const service = createOrderService(gateway, silentLog);
    await Promise.all([service.placeOrder(validOrder()), service.placeOrder(validOrder({ code: "AAAAAAA2" }))]);
    expect(gateway.createPartner).toHaveBeenCalledTimes(1);
    expect(gateway.createDraftInvoice).toHaveBeenCalledTimes(2);
  });

  it("refuse, sans rien créer, si le prix a changé depuis l'affichage", async () => {
    const { gateway } = fakeGateway([{ ...hp840, price: 200_000 }]);
    const service = createOrderService(gateway, silentLog);
    await expect(service.placeOrder(validOrder())).rejects.toMatchObject({ name: "PriceChangedError", quote: { total: 400_000 } });
    expect(gateway.createPartner).not.toHaveBeenCalled();
    expect(gateway.createDraftInvoice).not.toHaveBeenCalled();

    // Le client confirme le nouveau total avec le même code.
    await expect(service.placeOrder(validOrder({ expectedTotal: 400_000 }))).resolves.toMatchObject({ total: 400_000 });
  });

  it("rend la commande déjà créée même si le prix a changé ensuite", async () => {
    const products = [{ ...hp840 }];
    const { gateway } = fakeGateway(products);
    const service = createOrderService(gateway, silentLog);
    await service.placeOrder(validOrder());
    products[0]!.price = 200_000;
    await expect(service.placeOrder(validOrder())).resolves.toMatchObject({ total: 320_000 });
  });

  it("refuse de réutiliser le code de commande d'un autre client", async () => {
    const { gateway } = fakeGateway();
    const service = createOrderService(gateway, silentLog);
    await service.placeOrder(validOrder());
    await expect(
      service.placeOrder(validOrder({ customer: { name: "Intrus", phone: "+221701234567" } })),
    ).rejects.toThrow("Code de commande déjà utilisé");
  });

  it("accepte une quantité supérieure au stock saisi dans Odoo", async () => {
    const { gateway } = fakeGateway();
    const result = await createOrderService(gateway, silentLog).placeOrder(validOrder({ items: [{ productId: 7, quantity: 3 }], expectedTotal: 630_000 }));
    expect(result.total).toBe(630_000);
  });

  it("refuse si un produit n'est plus en vente, sans rien créer", async () => {
    const { gateway } = fakeGateway();
    await expect(
      createOrderService(gateway, silentLog).placeOrder(validOrder({ items: [{ productId: 99, quantity: 1 }] })),
    ).rejects.toMatchObject({ name: "CartChangedError", quote: { valid: false } });
    expect(gateway.createPartner).not.toHaveBeenCalled();
    expect(gateway.createDraftInvoice).not.toHaveBeenCalled();
  });

  it("neutralise le HTML saisi par le client dans les notes Odoo", async () => {
    const { gateway, orders } = fakeGateway();
    await createOrderService(gateway, silentLog).placeOrder(validOrder({ note: '<img src=x onerror="alert(1)">' }));
    const notes = orders.get("SCS-K7P3QX9M")!.notes;
    expect(notes).not.toContain("<img");
    expect(notes).toContain("&lt;img");
  });
});

function appWith(gateway: OrderGateway, rateLimit = 5) {
  const catalog = createCatalogService({ fetchCatalog: async () => sampleCatalog }, { ttlMs: 60_000 });
  const orders = createOrderService(gateway, silentLog);
  return buildApp({ config: { ...testConfig, ORDER_RATE_LIMIT: rateLimit }, catalog, images: noImages, orders, reviews: noReviews });
}

const post = (app: ReturnType<typeof appWith>, payload: unknown, ip = "41.82.0.1") =>
  app.inject({ method: "POST", url: "/api/orders", payload: payload as object, headers: { "x-client-ip": ip } });

describe("POST /api/orders", () => {
  it("crée la commande (201) en normalisant le téléphone", async () => {
    const { gateway } = fakeGateway();
    const res = await post(appWith(gateway), { ...validOrder(), customer: { name: "Awa Diop", phone: "77 731 25 66" } });
    expect(res.statusCode).toBe(201);
    expect(res.json().reference).toBe("SCS-K7P3QX9M");
  });

  it("renvoie les champs en erreur (400)", async () => {
    const { gateway } = fakeGateway();
    const res = await post(appWith(gateway), {
      ...validOrder(),
      customer: { name: "A", phone: "123" },
      delivery: { region: "Paris", address: "Quartier Escale" },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().fields).toMatchObject({
      "customer.name": expect.any(String),
      "customer.phone": "Numéro sénégalais invalide",
      "delivery.region": "Choisissez votre région",
      "delivery.city": "Champ obligatoire",
    });
    expect(gateway.createDraftInvoice).not.toHaveBeenCalled();
  });

  it("ignore un prix envoyé par le navigateur", async () => {
    const { gateway } = fakeGateway();
    const res = await post(appWith(gateway), { ...validOrder(), items: [{ productId: 6, quantity: 1, price: 1 }], expectedTotal: 160_000 });
    expect(res.statusCode).toBe(201);
    expect(res.json().total).toBe(160_000);
  });

  it("renvoie le panier corrigé (409) si un produit n'est plus en vente", async () => {
    const { gateway } = fakeGateway();
    const res = await post(appWith(gateway), validOrder({ items: [{ productId: 99, quantity: 1 }] }));
    expect(res.statusCode).toBe(409);
    expect(res.json().reason).toBe("unavailable");
    expect(res.json().quote.lines[0]).toMatchObject({ productId: 99, problem: "unavailable" });
  });

  it("renvoie le nouveau total (409) si le prix a changé", async () => {
    const { gateway } = fakeGateway();
    const res = await post(appWith(gateway), validOrder({ expectedTotal: 300_000 }));
    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({ reason: "price_changed", quote: { total: 320_000, valid: true } });
  });

  it("limite le nombre de commandes par client (429)", async () => {
    const { gateway } = fakeGateway();
    const app = appWith(gateway, 2);
    const codes = ["AAAAAAA2", "AAAAAAA3", "AAAAAAA4"];
    const statuses = [];
    for (const code of codes) statuses.push((await post(app, validOrder({ code }))).statusCode);
    expect(statuses).toEqual([201, 201, 429]);
    // Un autre client n'est pas bloqué.
    expect((await post(app, validOrder({ code: "AAAAAAA5" }), "41.82.0.2")).statusCode).toBe(201);
  });
});

describe("POST /api/cart/quote", () => {
  it("recalcule le panier avec le catalogue et signale les problèmes", async () => {
    const { gateway } = fakeGateway();
    const res = await appWith(gateway).inject({
      method: "POST",
      url: "/api/cart/quote",
      payload: { items: [{ productId: 6, quantity: 1 }, { productId: 6, quantity: 1 }, { productId: 999, quantity: 1 }] },
    });
    expect(res.statusCode).toBe(200);
    const quote = res.json();
    expect(quote.lines).toHaveLength(2);
    expect(quote.lines[0]).toMatchObject({ productId: 6, quantity: 2, lineTotal: 320_000, problem: null });
    expect(quote.lines[1]).toMatchObject({ productId: 999, problem: "unavailable" });
    expect(quote).toMatchObject({ total: 320_000, valid: false });
  });
});
