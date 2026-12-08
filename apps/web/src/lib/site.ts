/** Coordonnées publiques de la boutique. Numéros au format international sans « + ». */
export const SITE = {
  name: "Syll Électronique",
  /** Numéros d'appel affichés en plus du WhatsApp. */
  phones: ["221783644035", "221776511545"],
  emails: ["djmakhtarsyll@gmail.com"],
};

/** Engagements de la boutique, affichés sur l'accueil, les fiches produit et le panier. */
export const PROMISES = {
  delivery: {
    title: "Livraison",
    text: "Livraison en 24 h à Dakar, 48 à 72 h dans les autres régions. Vous payez à la réception si vous le souhaitez.",
  },
  warranty: {
    title: "Garantie et retours",
    text: "Chaque appareil est garanti 12 mois. Un problème dans les 7 jours ? On l'échange.",
  },
} as const;

/** Mêmes engagements, en chiffres pour Google (données structurées). */
export const POLICY = { warrantyMonths: 12, exchangeDays: 7, deliveryDays: { dakar: 1, regionsMin: 2, regionsMax: 3 } } as const;

/** "221776511545" -> "+221 77 651 15 45" */
export function formatPhone(international: string): string {
  const m = /^221(\d{2})(\d{3})(\d{2})(\d{2})$/.exec(international);
  return m ? `+221 ${m.slice(1).join(" ")}` : `+${international}`;
}
