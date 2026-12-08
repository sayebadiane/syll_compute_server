import { describe, expect, it } from "vitest";
import { productDisplayName } from "../src/lib/slug.js";

describe("productDisplayName", () => {
  it("retire la référence interne qu'Odoo place devant le nom", () => {
    expect(productDisplayName("[TEST-001] Dell Latitude 5420")).toBe("Dell Latitude 5420");
    expect(productDisplayName("HP Zbook 14")).toBe("HP Zbook 14");
    expect(productDisplayName("Écran [24 pouces]")).toBe("Écran [24 pouces]");
  });
});
