# Syll Électronique — boutique en ligne connectée à Odoo

Monorepo pnpm :

- `apps/api` : backend Fastify, seul composant qui parle à Odoo (API JSON-2).
- `apps/web` : site public Astro (rendu serveur, zéro JavaScript sur le catalogue).
- `packages/shared` : types communs (produit, catégorie…).

## Configuration

```bash
cp .env.example .env   # puis remplir ODOO_API_KEY
```

Le fichier `.env` n'est jamais commité.

## Commandes

Node 22.23.4 ou plus et pnpm (via `corepack enable`) sont nécessaires. Sans Node installé, préfixer avec Docker :

```bash
docker run --rm -it --user "$(id -u):$(id -g)" -e HOME=/tmp -v "$PWD":/app -w /app node:22-alpine sh
```

| Commande | Effet |
|---|---|
| `pnpm install` | installe les dépendances |
| `pnpm test` | tests unitaires |
| `pnpm lint` | analyse du code (ESLint) |
| `pnpm typecheck` | vérification TypeScript |
| `pnpm check-odoo` | vérifie la connexion à Odoo (lecture seule) |
| `pnpm --filter @syll/api dev` | lance l'API sur http://localhost:3000 (`/health`) |
| `pnpm --filter @syll/web dev` | lance le site sur http://localhost:4321 (l'API doit tourner) |
| `pnpm --filter @syll/web build` | compile le site pour la production |

## API

| Route | Rôle |
|---|---|
| `GET /api/products?q=&category=&minPrice=&maxPrice=&sort=&page=&limit=` | produits en stock (recherche, filtres, tri, pagination) |
| `GET /api/products/:slug` | fiche produit (`hp-840-6` ou `6`) |
| `GET /api/categories` | catégories ayant au moins un produit en stock |
| `POST /api/cart/quote` | recalcule un panier (prix et stock du serveur) |
| `POST /api/orders` | crée la commande : client retrouvé par téléphone ou créé, facture brouillon (limité à `ORDER_RATE_LIMIT` / 10 min / IP) |
| `GET /img/:id/{200,400,800}.webp?v=` | photo produit redimensionnée en WebP |
| `GET /img/:id/gallery/:attachmentId/{200,400,800}.webp` | photo supplémentaire (pièce jointe de la fiche produit) |

En production, seul `/img` est exposé au public par le reverse proxy : `/api` n'est appelé que par
le serveur du site, qui transmet l'IP du client dans `X-Client-IP`.

Le reverse proxy **doit** écrire lui-même `X-Client-IP` vers le site, en remplaçant toute valeur reçue
(modèle : `infra/Caddyfile.demo`) : les limites de commandes et d'avis en dépendent.

Règle d'affichage : produit vendable, stockable, avec stock disponible > 0. Catalogue en cache
`CATALOG_CACHE_TTL` secondes ; si Odoo tarde plus d'une seconde ou ne répond plus, la dernière version
connue reste servie (tant que l'API n'est pas redémarrée).

## Odoo (offre gratuite : Point de Vente + Facturation)

L'application Ventes n'est pas installée : une commande du site est enregistrée comme
**facture client en brouillon** (`account.move`) dans Facturation. Le stock n'est pas
décrémenté automatiquement.

Une commande du site = facture brouillon dont la **Référence** est `SCS-XXXXXXXX` ; zone de livraison,
adresse, mode de paiement et remarque sont dans les **Conditions générales** (notes) de la facture.
Le code est généré à l'affichage du formulaire : un double envoi, même simultané, ne crée pas deux
factures. Ce verrou est en mémoire : ne lancer **qu'une seule instance** de l'API.
Si le prix a changé depuis l'affichage, le client doit confirmer le nouveau total.

## Lien de démonstration (temporaire)

Site de production + Caddy (`infra/Caddyfile.demo`) + tunnel Cloudflare, sans nom de domaine :

```bash
# compilation (autorise les adresses *.trycloudflare.com derrière le relais)
PUBLIC_HOSTS="*.trycloudflare.com" pnpm --filter @syll/web build
# conteneurs : syll-api (API), syll-web-demo (site), syll-proxy (Caddy), syll-tunnel (cloudflared)
docker logs syll-tunnel 2>&1 | grep trycloudflare.com   # adresse publique
docker rm -f syll-tunnel                                 # couper le lien
```

L'adresse change à chaque redémarrage du tunnel. Les commandes passées via ce lien créent de
vraies factures brouillon dans Odoo. Les pages sont servies avec `X-Robots-Tag: noindex`.
