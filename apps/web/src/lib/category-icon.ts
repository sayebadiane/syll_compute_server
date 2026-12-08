export type CategoryIcon = "laptop" | "phone" | "audio" | "tv" | "accessory" | "grid";

const RULES: [RegExp, CategoryIcon][] = [
  [/ordinateur|laptop|portable|\bpc\b|informatique/, "laptop"],
  [/telephone|smartphone|mobile|tablette/, "phone"],
  [/audio|ecouteur|casque|enceinte|son/, "audio"],
  [/tv|tele|ecran|moniteur/, "tv"],
  [/accessoire|chargeur|cable|souris|clavier/, "accessory"],
];

/** Icône d'une catégorie Odoo, devinée d'après son nom. */
export function categoryIcon(name: string): CategoryIcon {
  const text = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  return RULES.find(([pattern]) => pattern.test(text))?.[1] ?? "grid";
}
