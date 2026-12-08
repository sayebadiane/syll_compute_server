/** "hp-zbook-14-7" ou "7" -> 7 ; null si aucun id. */
export function idFromSlug(slug: string): number | null {
  const match = /(?:^|-)(\d+)$/.exec(slug);
  return match ? Number(match[1]) : null;
}
