import { describe, expect, it } from "vitest";
import { productPhotos } from "../src/lib/format";
import { parseDescription, productDetails } from "../src/lib/specs";

describe("parseDescription", () => {
  it("sépare le texte libre des caractéristiques « Libellé : valeur »", () => {
    const parsed = parseDescription(
      "HP EliteBook reconditionné, idéal pour le bureau.\nGarantie incluse.\n\nProcesseur : Intel Core i5\n- Mémoire vive : 16 Go\n• Stockage : SSD 512 Go\nSite : https://hp.com",
    );
    expect(parsed.paragraphs).toEqual(["HP EliteBook reconditionné, idéal pour le bureau. Garantie incluse."]);
    expect(parsed.specs).toEqual([
      ["Processeur", "Intel Core i5"],
      ["Mémoire vive", "16 Go"],
      ["Stockage", "SSD 512 Go"],
      ["Site", "https://hp.com"],
    ]);
  });

  it("garde une description sans « : » telle quelle", () => {
    expect(parseDescription("HP Zbook Firefly 14 G7 Core i5 I 16Go")).toEqual({
      paragraphs: ["HP Zbook Firefly 14 G7 Core i5 I 16Go"],
      specs: [],
    });
    expect(parseDescription(null)).toEqual({ paragraphs: [], specs: [] });
  });
});

describe("productPhotos", () => {
  it("liste la photo principale puis la galerie", () => {
    const photos = productPhotos({ id: 6, updatedAt: "v1", hasImage: true, gallery: [152] });
    expect(photos).toEqual([
      { small: "/img/6/400.webp?v=v1", large: "/img/6/800.webp?v=v1" },
      { small: "/img/6/gallery/152/400.webp", large: "/img/6/gallery/152/800.webp" },
    ]);
  });
});

describe("productDetails", () => {
  it("lit les Informations produit et rattache les lignes de suite à la caractéristique précédente", () => {
    const details = productDetails(
      "HP Zbook Firefly 14 G7 Tactile [Remis à Neuf]",
      "CPU : Intel Core i5-10310U Max Turbo Speed 4.40GHz\n10 ème génération\nRAM : 16Go DDR4\nOS : Windows 11 Pro 64Bits",
    );
    expect(details).toEqual({
      paragraphs: ["HP Zbook Firefly 14 G7 Tactile [Remis à Neuf]"],
      specs: [
        ["CPU", "Intel Core i5-10310U Max Turbo Speed 4.40GHz, 10 ème génération"],
        ["RAM", "16Go DDR4"],
        ["OS", "Windows 11 Pro 64Bits"],
      ],
    });
  });

  it("garde en paragraphe un texte d'introduction placé avant les caractéristiques", () => {
    expect(productDetails(null, "Ordinateur idéal pour les études.\nRAM : 8 Go")).toEqual({
      paragraphs: ["Ordinateur idéal pour les études."],
      specs: [["RAM", "8 Go"]],
    });
  });
});
