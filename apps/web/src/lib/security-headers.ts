/**
 * En-têtes de sécurité de toutes les pages, quel que soit le reverse proxy.
 * La politique de contenu (CSP) est produite par Astro : voir security.csp dans astro.config.mjs.
 */
export function setSecurityHeaders(headers: Headers, isHttps: boolean): void {
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("X-Frame-Options", "DENY");
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=()");
  // Un an en HTTPS obligatoire ; sans includeSubDomains, qui engagerait les autres sous-domaines.
  if (isHttps) headers.set("Strict-Transport-Security", "max-age=31536000");
}
