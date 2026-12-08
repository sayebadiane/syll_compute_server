/** Minuscules sans accents, utile pour les slugs et la recherche. */
export function normalizeText(text: string): string {
  return text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/** "HP Zbook 14", 7 -> "hp-zbook-14-7". L'id final garantit l'unicité. */
export function slugify(text: string, id: number): string {
  const base = normalizeText(text)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return base ? `${base}-${id}` : String(id);
}

/** "hp-zbook-14-7" ou "7" -> 7 ; null si aucun id. */
export function idFromSlug(slug: string): number | null {
  const match = /(?:^|-)(\d+)$/.exec(slug);
  return match ? Number(match[1]) : null;
}

/**
 * Nom d'un produit Odoo sans sa référence interne : Odoo affiche « [TEST-001] Dell Latitude 5420 »,
 * le site montre « Dell Latitude 5420 » (la référence reste visible à part et cherchable).
 */
export function productDisplayName(displayName: string): string {
  return displayName.replace(/^\[[^\]]*\]\s*/, "").trim() || displayName;
}
