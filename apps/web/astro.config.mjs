import node from "@astrojs/node";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "astro/config";

const apiUrl = process.env.API_URL ?? "http://localhost:3000";

// Domaines publics servis derrière le reverse proxy (lus au build). Astro ne fait confiance aux
// en-têtes X-Forwarded-Host/-Proto que pour eux : sans cela il se croit en http://localhost et
// refuse les formulaires (protection CSRF). Ex. PUBLIC_HOSTS="www.syllcomputer.sn,syllcomputer.sn".
const publicHosts = (process.env.PUBLIC_HOSTS ?? (process.env.SITE_URL ? new URL(process.env.SITE_URL).hostname : ""))
  .split(",")
  .map((host) => host.trim())
  .filter(Boolean);

export default defineConfig({
  output: "server",
  // Les formulaires du site sont courts : 64 Ko suffisent (1 Go par défaut).
  adapter: node({ mode: "standalone", bodySizeLimit: 64 * 1024 }),
  server: { host: true, port: 4321 },
  devToolbar: { enabled: false },
  // Espaces entre éléments conservés (Astro 7 les supprime par défaut et collerait des mots).
  compressHTML: true,
  security: {
    allowedDomains: publicHosts.map((hostname) => ({ hostname, protocol: "https" })),
    // Seuls les scripts et styles du site s'exécutent ; Astro ajoute lui-même leurs empreintes.
    csp: {
      directives: [
        "default-src 'self'",
        "img-src 'self' data:",
        "object-src 'none'",
        "base-uri 'self'",
        "frame-ancestors 'none'",
        // Le formulaire de contact redirige vers WhatsApp.
        "form-action 'self' https://wa.me https://api.whatsapp.com",
      ],
      styleDirective: {
        // Attributs style="" : largeur des étoiles, couleur des étiquettes.
        resources: ["'self'", { resource: "'unsafe-inline'", kind: "attribute" }],
      },
    },
  },
  vite: {
    plugins: [tailwindcss()],
    // En dev, le navigateur charge /img via Astro ; en production, Caddy route /img vers le backend.
    // /api n'est jamais exposé au navigateur : seul le serveur du site l'appelle.
    server: { proxy: { "/img": apiUrl } },
  },
});
