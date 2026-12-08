const NAMED_ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, entity: string) => {
    if (entity[0] === "#") {
      const code = entity[1]?.toLowerCase() === "x" ? parseInt(entity.slice(2), 16) : parseInt(entity.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : match;
    }
    return NAMED_ENTITIES[entity.toLowerCase()] ?? match;
  });
}

/**
 * Champ HTML Odoo (déjà assaini par Odoo) -> texte brut, une ligne par paragraphe / bloc / retour
 * à la ligne. Renvoie null s'il ne reste aucun texte.
 */
export function htmlToLines(html: string | false | null): string | null {
  if (!html) return null;
  const lines = decodeEntities(
    html
      .replace(/<br\s*\/?>|<\/(p|div|li|h\d|tr)>/gi, "\n")
      .replace(/<[^>]*>/g, ""),
  )
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  return lines.length ? lines.join("\n") : null;
}

/** Comme htmlToLines, mais sur une seule ligne. */
export function htmlToText(html: string | false | null): string | null {
  return htmlToLines(html)?.replace(/\n/g, " ") ?? null;
}
