/**
 * Normalise un numéro sénégalais au format E.164 (« +221771234567 »), ou null s'il est invalide.
 * Accepte espaces, points, tirets et les préfixes +221, 00221 ou 221.
 * Mobiles : 7X XXX XX XX ; fixes : 33 / 30 XXX XX XX.
 */
export function normalizeSenegalPhone(input: string): string | null {
  let digits = input.replace(/[\s.\-()]/g, "");
  if (digits.startsWith("+")) digits = digits.slice(1);
  else if (digits.startsWith("00")) digits = digits.slice(2);
  if (!/^\d+$/.test(digits)) return null;
  if (digits.length === 12 && digits.startsWith("221")) digits = digits.slice(3);
  return /^(7\d|3[03])\d{7}$/.test(digits) ? `+221${digits}` : null;
}

/** "+221771234567" -> "+221 77 123 45 67" (format lisible enregistré dans Odoo). */
export function formatSenegalPhone(e164: string): string {
  const m = /^\+221(\d{2})(\d{3})(\d{2})(\d{2})$/.exec(e164);
  return m ? `+221 ${m.slice(1).join(" ")}` : e164;
}
