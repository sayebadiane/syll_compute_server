/** Numéro de la boutique au format international sans « + ». Vide = boutons WhatsApp masqués. */
export const WHATSAPP_NUMBER = (process.env.WHATSAPP_NUMBER ?? "221777312566").replace(/\D/g, "");

/** Lien qui ouvre WhatsApp avec un message pré-rempli vers la boutique. */
export function whatsappLink(message: string, number = WHATSAPP_NUMBER): string | null {
  if (!number) return null;
  return `https://wa.me/${number}?text=${encodeURIComponent(message)}`;
}
