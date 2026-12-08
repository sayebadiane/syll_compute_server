import { describe, expect, it } from "vitest";
import { loadConfig } from "../src/config/env.js";

const valid = {
  ODOO_URL: "https://exemple.odoo.com/",
  ODOO_DB: "exemple",
  ODOO_API_KEY: "0123456789abcdef0123456789abcdef01234567",
};

describe("loadConfig", () => {
  it("accepte une configuration complète et applique les valeurs par défaut", () => {
    const config = loadConfig(valid);
    expect(config.ODOO_URL).toBe("https://exemple.odoo.com");
    expect(config.PORT).toBe(3000);
    expect(config.CATALOG_CACHE_TTL).toBe(120);
  });

  it("refuse de démarrer sans clé API", () => {
    expect(() => loadConfig({ ...valid, ODOO_API_KEY: "" })).toThrow(/ODOO_API_KEY/);
  });

  it("refuse une URL invalide", () => {
    expect(() => loadConfig({ ...valid, ODOO_URL: "pas-une-url" })).toThrow(/ODOO_URL/);
  });
});
