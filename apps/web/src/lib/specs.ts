export interface ParsedDescription {
  /** Paragraphes de texte libre. */
  paragraphs: string[];
  /** Lignes « Libellé : valeur », affichées en tableau de caractéristiques. */
  specs: [label: string, value: string][];
}

const SPEC_LINE = /^\s*[-•*]?\s*([^:\n]{2,40}?)\s*:\s*(.+?)\s*$/;

interface Options {
  /**
   * Une ligne sans « : » juste après une caractéristique la complète
   * (« CPU : Intel Core i5 » puis « 10ème génération »). Sinon elle devient un paragraphe.
   */
  continuation?: boolean;
}

/**
 * Découpe un texte produit Odoo : chaque ligne « Processeur : Intel Core i5 »
 * devient une caractéristique, le reste du texte reste en paragraphes.
 */
export function parseDescription(text: string | null, { continuation = false }: Options = {}): ParsedDescription {
  const result: ParsedDescription = { paragraphs: [], specs: [] };
  if (!text) return result;

  let paragraph: string[] = [];
  let lastLineWasSpec = false;
  const flush = () => {
    if (paragraph.length) result.paragraphs.push(paragraph.join(" "));
    paragraph = [];
  };

  for (const line of text.split(/\r?\n/)) {
    const spec = SPEC_LINE.exec(line);
    // Une URL (« https://… ») n'est pas une caractéristique.
    if (spec && !/^https?$/i.test(spec[1]!)) {
      flush();
      result.specs.push([spec[1]!, spec[2]!]);
      lastLineWasSpec = true;
    } else if (line.trim() && continuation && lastLineWasSpec) {
      const last = result.specs[result.specs.length - 1]!;
      last[1] = `${last[1]}, ${line.trim()}`;
    } else if (line.trim()) {
      paragraph.push(line.trim());
      lastLineWasSpec = false;
    } else {
      flush();
      lastLineWasSpec = false;
    }
  }
  flush();
  return result;
}

/** Description de vente + Informations produit, fusionnées pour la fiche produit. */
export function productDetails(description: string | null, details: string | null): ParsedDescription {
  const fromDescription = parseDescription(description);
  const fromDetails = parseDescription(details, { continuation: true });
  return {
    paragraphs: [...fromDescription.paragraphs, ...fromDetails.paragraphs],
    specs: [...fromDescription.specs, ...fromDetails.specs],
  };
}
