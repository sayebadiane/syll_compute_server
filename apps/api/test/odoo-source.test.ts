import { describe, expect, it, vi } from "vitest";
import { createOdooCatalogSource } from "../src/modules/catalog/odoo-source.js";
import type { OdooClient } from "../src/odoo/client.js";

function fakeOdoo(
  products: unknown[],
  categories: unknown[],
  imageFields: unknown[] = [],
  gallery: unknown[] = [],
  tags: unknown[] = [],
) {
  const searchRead = vi.fn(async (model: string, domain: unknown[]) => {
    if (model === "product.product") return products;
    if (model === "pos.category") return categories;
    if (model === "product.tag") return tags;
    if (["product.pricelist", "product.pricelist.item", "product.template.attribute.line", "mail.message"].includes(model)) return [];
    // Deux lectures d'ir.attachment : champs image (res_field renseigné) et galerie (res_field = false).
    return JSON.stringify(domain).includes('["res_field","=",false]') ? gallery : imageFields;
  });
  // Ventes (formatted_read_group) : aucune dans ce test.
  const call = vi.fn(async () => []);
  return { odoo: { searchRead, call } as unknown as OdooClient, searchRead };
}

describe("createOdooCatalogSource", () => {
  it("publie les produits suivis en inventaire, même à quantité 0, et convertit les champs Odoo", async () => {
    const { odoo, searchRead } = fakeOdoo(
      [
        {
          id: 6,
          product_tmpl_id: [6, "hp 840"],
          display_name: "hp 840",
          lst_price: 160000.0,
          free_qty: 7.0,
          pos_categ_ids: [1],
          all_product_tag_ids: [1, 5],
          default_code: false,
          description_sale: false,
          public_description:
            '<div data-oe-version="2.0">CPU :<strong>&nbsp;Intel Core i5</strong></div><div><strong>10 ème génération</strong></div><div>Écran : <strong>14&#8243; Full HD</strong></div>',
          // Optionnels : le modèle 8 (publié), le modèle 99 (non publié) et lui-même.
          pos_optional_product_ids: [8, 99, 6],
          write_date: "2026-11-25 19:06:56",
        },
        {
          id: 8,
          product_tmpl_id: [8, "Ancien modèle"],
          display_name: "Ancien modèle",
          lst_price: 50000.0,
          free_qty: 0,
          pos_categ_ids: [1],
          all_product_tag_ids: [],
          default_code: "OLD",
          description_sale: "x",
          public_description: false,
          pos_optional_product_ids: [],
          write_date: "2026-11-01 00:00:00",
        },
      ],
      [{ id: 1, name: "HP", parent_id: false, sequence: 1 }],
      [{ res_model: "product.template", res_id: 6 }],
      [
        { id: 152, res_id: 6 },
        { id: 153, res_id: 6 },
        { id: 154, res_id: 99 },
      ],
      // L'étiquette 5 existe mais n'est pas « visible par les clients » : Odoo ne la renvoie pas.
      [
        {
          id: 1,
          name: "venant",
          color: "#3C3C3C",
          pos_description: '<div data-oe-version="2.0">Venant des États-Unis.<br>Garantie&nbsp;12 mois.</div>',
        },
      ],
    );

    const catalog = await createOdooCatalogSource(odoo).fetchCatalog();

    expect(catalog.products.map((p) => p.id)).toEqual([6, 8]);
    expect(catalog.products.slice(0, 1)).toEqual([
      {
        id: 6,
        templateId: 6,
        rating: null,
        slug: "hp-840-6",
        name: "hp 840",
        price: 160000,
        compareAtPrice: null,
        popularity: 0,
        stock: 7,
        categoryIds: [1],
        brand: "HP",
        tagIds: [1],
        hasImage: true,
        gallery: [152, 153],
        reference: null,
        description: null,
        details: "CPU : Intel Core i5\n10 ème génération\nÉcran : 14″ Full HD",
        optionalIds: [8],
        updatedAt: "2026-11-25 19:06:56",
      },
    ]);
    expect(catalog.categories).toEqual([{ id: 1, slug: "hp-1", name: "HP", parentId: null, productCount: 2 }]);
    expect(catalog.tags).toEqual([
      {
        id: 1,
        slug: "venant-1",
        name: "venant",
        color: "#3C3C3C",
        description: "Venant des États-Unis. Garantie 12 mois.",
        productCount: 1,
      },
    ]);
    expect(searchRead).toHaveBeenCalledWith(
      "product.product",
      [["sale_ok", "=", true], ["is_storable", "=", true]],
      expect.any(Array),
      expect.any(Object),
    );
  });
});
