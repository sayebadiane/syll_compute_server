import { describe, expect, it } from "vitest";
import { discountPercent, formatPrice, imageUrl, parsePositiveInt, parseSort, ratingSummary, safeColor, tagLabel } from "../src/lib/format";
import { formatPhone, SITE } from "../src/lib/site";
import { whatsappLink } from "../src/lib/whatsapp";

describe("formatPrice", () => {
  it("formate en FCFA avec séparateurs de milliers insécables", () => {
    expect(formatPrice(160000).replace(/\s/g, " ")).toBe("160 000 FCFA");
    expect(formatPrice(160000)).not.toMatch(/ /); // aucune espace sécable
  });
});

describe("imageUrl", () => {
  it("inclut la version du produit pour le cache", () => {
    expect(imageUrl({ id: 7, updatedAt: "2026-11-25 19:07:39" }, 400)).toBe("/img/7/400.webp?v=2026-11-25%2019%3A07%3A39");
  });
});

describe("paramètres d'URL", () => {
  it("ignore les valeurs invalides", () => {
    expect(parsePositiveInt("12")).toBe(12);
    expect(parsePositiveInt("-3")).toBeUndefined();
    expect(parsePositiveInt("abc")).toBeUndefined();
    expect(parsePositiveInt("0")).toBeUndefined();
    expect(parseSort("price_desc")).toBe("price_desc");
    expect(parseSort("<script>")).toBe("name");
  });
});

describe("whatsappLink", () => {
  it("construit un lien wa.me encodé, ou rien sans numéro", () => {
    expect(whatsappLink("Bonjour & merci", "221771234567")).toBe("https://wa.me/221771234567?text=Bonjour%20%26%20merci");
    expect(whatsappLink("Bonjour", "")).toBeNull();
  });
});

describe("formatPhone", () => {
  it("affiche un numéro sénégalais lisiblement", () => {
    expect(formatPhone("221776511545")).toBe("+221 77 651 15 45");
  });
});

describe("coordonnées", () => {
  it("formate tous les numéros de la boutique", () => {
    expect(SITE.phones.map(formatPhone)).toEqual(["+221 78 364 40 35", "+221 77 651 15 45"]);
  });
});

describe("étiquettes", () => {
  it("met une majuscule au nom saisi dans Odoo", () => {
    expect(tagLabel("venant")).toBe("Venant");
    expect(tagLabel("état neuf")).toBe("État neuf");
  });

  it("n'accepte que des couleurs hexadécimales", () => {
    expect(safeColor("#3C3C3C")).toBe("#3C3C3C");
    expect(safeColor("red; background:url(x)")).toBeNull();
    expect(safeColor(null)).toBeNull();
  });
});

describe("discountPercent", () => {
  it("calcule la remise affichée sur les produits en promotion", () => {
    expect(discountPercent(189_000, 210_000)).toBe(10);
    expect(discountPercent(210_000, null)).toBeNull();
    expect(discountPercent(210_000, 200_000)).toBeNull();
  });
});

describe("ratingSummary", () => {
  it("calcule la moyenne à une décimale", () => {
    expect(ratingSummary([{ rating: 5 }, { rating: 4 }, { rating: 4 }])).toEqual({ average: 4.3, count: 3 });
    expect(ratingSummary([])).toBeNull();
  });
});
