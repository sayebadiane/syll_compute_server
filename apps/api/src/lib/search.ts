import { normalizeText } from "./slug.js";

/**
 * Mots que les clients emploient pour la même chose. Un terme cherché correspond à un produit
 * si l'un de ses équivalents apparaît dans le produit (nom, catégorie, étiquettes, descriptions).
 */
const SYNONYMS: string[][] = [
  ["ordinateur", "ordi", "pc", "laptop", "portable", "notebook", "computer"],
  ["telephone", "smartphone", "portable", "mobile", "phone", "iphone", "android"],
  ["ecouteur", "casque", "airpods", "earbuds", "kit main libre"],
  ["television", "tv", "tele", "televiseur", "smart tv"],
  ["chargeur", "adaptateur", "alimentation"],
  ["venant", "occasion", "reconditionne", "remis a neuf", "seconde main", "deuxieme main", "refurbished"],
  ["memoire", "ram"],
  ["stockage", "ssd", "hdd", "disque"],
  ["ecran", "display", "moniteur"],
  ["processeur", "cpu", "intel", "amd", "core"],
];

/**
 * Minuscules, sans accents, unités collées aux nombres : « 16 Go », « 16GB » et « 16go » s'écrivent
 * tous « 16go » ; « 512 Go SSD » -> « 512go ssd ».
 */
export function normalizeSearch(text: string): string {
  return normalizeText(text)
    .replace(/(\d)\s*(gb|go)\b/g, "$1go")
    .replace(/(\d)\s*(tb|to)\b/g, "$1to")
    .replace(/(\d)\s*(ghz|mhz|mo|mb|pouces?|")/g, (_, d: string, unit: string) => `${d}${unit.replace(/s$/, "")}`)
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** « Ordinateurs portables » -> [["ordinateur", "ordi", "pc", …], ["portable", …]] */
export function queryTerms(query: string): string[][] {
  return normalizeSearch(query)
    .split(" ")
    .filter(Boolean)
    .map((raw) => {
      // Pluriel : « ordinateurs » cherche aussi « ordinateur ».
      const term = raw.length > 4 && raw.endsWith("s") ? raw.slice(0, -1) : raw;
      const group = SYNONYMS.find((g) => g.includes(term));
      return group ? [...new Set([term, ...group])] : [term];
    });
}

export interface SearchableText {
  /** Nom et référence : un terme trouvé ici pèse plus lourd. */
  title: string;
  /** Catégories, étiquettes, descriptions, caractéristiques. */
  body: string;
}

/**
 * Nombre de termes trouvés et score de pertinence (le titre compte triple).
 * Un terme doit commencer un mot : « zbo » trouve « Zbook », mais « ram » ne trouve pas « programme ».
 */
export function matchTerms(text: SearchableText, terms: string[][]): { matched: number; score: number } {
  const title = ` ${normalizeSearch(text.title)}`;
  const body = ` ${normalizeSearch(text.body)}`;
  const has = (haystack: string, alternative: string) => haystack.includes(` ${alternative}`);
  let matched = 0;
  let score = 0;
  for (const alternatives of terms) {
    if (alternatives.some((a) => has(title, a))) {
      matched++;
      score += 3;
    } else if (alternatives.some((a) => has(body, a))) {
      matched++;
      score += 1;
    }
  }
  return { matched, score };
}
