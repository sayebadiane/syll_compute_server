import type { Product, Tag } from "@syll/shared";
import { describe, expect, it } from "vitest";
import { jsonLdString, productCondition, productJsonLd, productMetaDescription } from "../src/lib/seo";

const zbook: Product = {
  id: 7,
  templateId: 7,
  rating: null,
  slug: "hp-zbook-14-7",
  name: "HP Zbook 14",
  price: 210_000,
  compareAtPrice: null,
  popularity: 0,
  stock: 8,
  categoryIds: [3],
  brand: "HP",
  tagIds: [1],
  hasImage: true,
  gallery: [],
  reference: null,
  description: "HP Zbook Firefly 14 G7 Tactile Core i5-10310U I 16Go I 512Go SSD",
  details: null,
  optionalIds: [],
  updatedAt: "2026-11-25 19:07:39",
};
const venant: Tag = { id: 1, slug: "venant-1", name: "venant", color: null, description: null, productCount: 1 };
const neuf: Tag = { id: 2, slug: "neuf-2", name: "Neuf", color: null, description: null, productCount: 1 };

describe("productCondition", () => {
  it("déduit l'état des étiquettes et de la description", () => {
    expect(productCondition({ name: "HP 840", description: null }, [neuf])).toBe("NewCondition");
    expect(productCondition({ name: "HP 840", description: null }, [venant])).toBe("UsedCondition");
    expect(productCondition({ name: "Zbook", description: "[Remis à Neuf]" }, [venant])).toBe("RefurbishedCondition");
    expect(productCondition({ name: "Câble", description: null }, [])).toBeNull();
  });
});

describe("productJsonLd", () => {
  it("décrit le produit pour Google : prix en XOF, en stock, état, livraison gratuite", () => {
    const data = productJsonLd(zbook, [venant], "Ordinateurs");
    expect(data).toMatchObject({
      "@type": "Product",
      name: "HP Zbook 14",
      category: "Ordinateurs",
      offers: {
        price: 210_000,
        priceCurrency: "XOF",
        availability: "https://schema.org/InStock",
        shippingDetails: { shippingRate: { value: 0, currency: "XOF" }, deliveryTime: { transitTime: { minValue: 1, maxValue: 3 } } },
        hasMerchantReturnPolicy: { merchantReturnDays: 7 },
        warranty: { durationOfWarranty: { value: 12, unitCode: "MON" } },
      },
    });
    expect(data.image?.[0]).toMatch(/\/img\/7\/800\.webp/);
  });
});

describe("productMetaDescription", () => {
  it("résume nom, état, prix et arguments en 160 caractères maximum", () => {
    const text = productMetaDescription(zbook, [venant]);
    expect(text.replace(/\s/g, " ")).toMatch(/^HP Zbook 14 \(Venant\) à 210 000 FCFA à Dakar\. Livraison gratuite/);
    expect(text.length).toBeLessThanOrEqual(160);
  });
});

describe("jsonLdString", () => {
  it("empêche de fermer la balise script avec un texte saisi dans Odoo", () => {
    expect(jsonLdString({ name: "</script><script>alert(1)</script>" })).not.toContain("</script>");
  });
});

describe("avis dans les données Google", () => {
  it("ajoute la note moyenne et les avis quand il y en a", () => {
    const rated = { ...zbook, rating: { average: 4.5, count: 2 } };
    const reviews = [
      { id: 1, author: "Awa D.", rating: 5, comment: "Excellent", date: "2026-11-26T10:00:00Z", verified: true },
      { id: 2, author: "Moussa", rating: 4, comment: "Bien", date: "2026-11-25T10:00:00Z", verified: false },
    ];
    const data = productJsonLd(rated, [], undefined, reviews);
    expect(data).toMatchObject({ aggregateRating: { ratingValue: 4.5, reviewCount: 2 } });
    expect((data as { review: unknown[] }).review).toHaveLength(2);
    expect(productJsonLd(zbook, [])).not.toHaveProperty("aggregateRating");
  });
});
