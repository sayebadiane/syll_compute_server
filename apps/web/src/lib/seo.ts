import type { Product, Review, Tag } from "@syll/shared";
import { formatPrice, imageUrl, tagLabel } from "./format";
import { POLICY, SITE } from "./site";
import { WHATSAPP_NUMBER } from "./whatsapp";

/** Adresse publique du site (ex. https://syllcomputer.sn), utilisée pour les URL absolues. */
export const SITE_URL = (process.env.SITE_URL ?? "http://localhost:4321").replace(/\/+$/, "");

export const absoluteUrl = (path: string) => new URL(path, `${SITE_URL}/`).href;

type Condition = "NewCondition" | "UsedCondition" | "RefurbishedCondition";

/**
 * État du produit pour Google, déduit de ses étiquettes et de sa description :
 * « Neuf » -> neuf ; « reconditionné / remis à neuf » -> reconditionné ; « venant / occasion » -> occasion.
 */
export function productCondition(product: Pick<Product, "description" | "name">, tags: Pick<Tag, "name">[]): Condition | null {
  const text = `${tags.map((t) => t.name).join(" ")} ${product.name} ${product.description ?? ""}`.toLowerCase();
  if (/reconditionn|remis à neuf|refurbish/.test(text)) return "RefurbishedCondition";
  if (/venant|occasion|deuxi[eè]me main|seconde main/.test(text)) return "UsedCondition";
  if (tags.some((t) => /^neuf$/i.test(t.name.trim()))) return "NewCondition";
  return null;
}

/** Données structurées « magasin » : nom, contact, zone servie (fiche Google). */
export function storeJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "ElectronicsStore",
    name: SITE.name,
    url: absoluteUrl("/"),
    logo: absoluteUrl("/logo.png"),
    image: absoluteUrl("/logo.png"),
    telephone: `+${WHATSAPP_NUMBER}`,
    email: SITE.emails[0],
    address: { "@type": "PostalAddress", addressLocality: "Dakar", addressCountry: "SN" },
    areaServed: { "@type": "Country", name: "Sénégal" },
    currenciesAccepted: "XOF",
    paymentAccepted: "Espèces, Wave, Orange Money",
  };
}

/** Données structurées « produit » : prix, disponibilité, état (affichés dans les résultats Google). */
export function productJsonLd(product: Product, tags: Tag[], categoryName?: string, reviews: Review[] = []) {
  const condition = productCondition(product, tags);
  const url = absoluteUrl(`/produit/${product.slug}`);
  return {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    url,
    ...(product.description && { description: product.description }),
    ...(product.reference && { sku: product.reference }),
    ...(product.hasImage && { image: [absoluteUrl(imageUrl(product, 800))] }),
    ...(categoryName && { category: categoryName }),
    ...(product.rating && {
      aggregateRating: {
        "@type": "AggregateRating",
        ratingValue: product.rating.average,
        reviewCount: product.rating.count,
        bestRating: 5,
        worstRating: 1,
      },
      review: reviews.slice(0, 5).map((r) => ({
        "@type": "Review",
        author: { "@type": "Person", name: r.author },
        datePublished: r.date.slice(0, 10),
        reviewBody: r.comment,
        reviewRating: { "@type": "Rating", ratingValue: r.rating, bestRating: 5, worstRating: 1 },
      })),
    }),
    offers: {
      "@type": "Offer",
      url,
      price: product.price,
      priceCurrency: "XOF",
      availability: "https://schema.org/InStock",
      ...(condition && { itemCondition: `https://schema.org/${condition}` }),
      seller: { "@type": "Organization", name: SITE.name },
      shippingDetails: {
        "@type": "OfferShippingDetails",
        shippingRate: { "@type": "MonetaryAmount", value: 0, currency: "XOF" },
        shippingDestination: { "@type": "DefinedRegion", addressCountry: "SN" },
        deliveryTime: {
          "@type": "ShippingDeliveryTime",
          handlingTime: { "@type": "QuantitativeValue", minValue: 0, maxValue: 1, unitCode: "DAY" },
          transitTime: {
            "@type": "QuantitativeValue",
            minValue: POLICY.deliveryDays.dakar,
            maxValue: POLICY.deliveryDays.regionsMax,
            unitCode: "DAY",
          },
        },
      },
      hasMerchantReturnPolicy: {
        "@type": "MerchantReturnPolicy",
        applicableCountry: "SN",
        returnPolicyCategory: "https://schema.org/MerchantReturnFiniteReturnWindow",
        merchantReturnDays: POLICY.exchangeDays,
        returnFees: "https://schema.org/FreeReturn",
      },
      warranty: {
        "@type": "WarrantyPromise",
        durationOfWarranty: { "@type": "QuantitativeValue", value: POLICY.warrantyMonths, unitCode: "MON" },
      },
    },
  };
}

export function breadcrumbJsonLd(items: { name: string; path: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: item.name,
      item: absoluteUrl(item.path),
    })),
  };
}

/**
 * Description Google d'un produit (≈ 155 caractères) : nom, état, prix, arguments de vente.
 * Ex. « HP Zbook 14 (Venant) à 210 000 FCFA à Dakar. Livraison gratuite, paiement à la livraison… »
 */
export function productMetaDescription(product: Product, tags: Tag[]): string {
  const state = tags.length ? ` (${tags.map((t) => tagLabel(t.name)).join(", ")})` : "";
  const base = `${product.name}${state} à ${formatPrice(product.price)} à Dakar. Livraison gratuite, paiement à la livraison, Wave ou Orange Money.`;
  const extra = product.description ? ` ${product.description}` : "";
  const text = (base + extra).replace(/\s+/g, " ");
  return text.length > 160 ? `${text.slice(0, 157).replace(/\s+\S*$/, "")}…` : text;
}

/** Sérialise des données structurées sans permettre de sortir de la balise <script>. */
export function jsonLdString(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
