import { ORDER_CODE_PATTERN } from "@syll/shared";
import { describe, expect, it } from "vitest";
import { addToCart, cartCount, newOrderCode, parseCart, serializeCart, setQuantity } from "../src/lib/cart";

describe("cookie panier", () => {
  it("lit et réécrit le panier", () => {
    const items = parseCart("6:1,7:2");
    expect(items).toEqual([
      { productId: 6, quantity: 1 },
      { productId: 7, quantity: 2 },
    ]);
    expect(serializeCart(items)).toBe("6:1,7:2");
  });

  it("ignore les valeurs invalides et borne les quantités", () => {
    expect(parseCart("6:1,abc,7:-2,8:999,0:1,6:2")).toEqual([
      { productId: 6, quantity: 3 },
      { productId: 8, quantity: 10 },
    ]);
    expect(parseCart(undefined)).toEqual([]);
  });
});

describe("modifications", () => {
  it("ajoute, cumule, modifie et supprime", () => {
    let items = addToCart([], 6);
    items = addToCart(items, 6, 2);
    items = addToCart(items, 7);
    expect(items).toEqual([
      { productId: 6, quantity: 3 },
      { productId: 7, quantity: 1 },
    ]);
    expect(cartCount(items)).toBe(4);
    expect(setQuantity(items, 6, 0)).toEqual([{ productId: 7, quantity: 1 }]);
    expect(setQuantity(items, 7, 50)).toContainEqual({ productId: 7, quantity: 10 });
  });
});

describe("newOrderCode", () => {
  it("génère des codes valides et différents", () => {
    const codes = new Set(Array.from({ length: 200 }, newOrderCode));
    expect(codes.size).toBe(200);
    for (const code of codes) expect(code).toMatch(ORDER_CODE_PATTERN);
  });
});
