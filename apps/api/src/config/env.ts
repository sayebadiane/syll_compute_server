import { z } from "zod";

const envSchema = z.object({
  ODOO_URL: z
    .string()
    .url()
    .transform((url) => url.replace(/\/+$/, "")),
  ODOO_DB: z.string().min(1),
  ODOO_API_KEY: z.string().min(20, "ODOO_API_KEY manquante ou trop courte"),
  PORT: z.coerce.number().int().positive().default(3000),
  HOST: z.string().default("0.0.0.0"),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
  CATALOG_CACHE_TTL: z.coerce.number().int().nonnegative().default(120),
  /** Commandes autorisées par client (adresse IP) et par fenêtre de 10 minutes. */
  ORDER_RATE_LIMIT: z.coerce.number().int().positive().default(5),
  /** Listes de prix Odoo dont le nom contient ce texte = promotions affichées sur le site. */
  PROMO_PRICELIST: z.string().min(1).default("Promo"),
});

export type Config = z.infer<typeof envSchema>;

/** Lit et valide la configuration ; lève une erreur lisible si une variable manque. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `  - ${issue.path.join(".")}: ${issue.message}`)
      .join("\n");
    throw new Error(`Configuration invalide :\n${details}`);
  }
  return parsed.data;
}
