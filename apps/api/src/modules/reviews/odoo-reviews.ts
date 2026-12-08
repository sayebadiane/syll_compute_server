import type { Review } from "@syll/shared";
import { htmlToLines } from "../../lib/html.js";
import type { OdooClient } from "../../odoo/client.js";

/**
 * Les avis sont des notes internes dans la discussion (chatter) de la fiche produit Odoo :
 *   objet  « Avis client — 4/5 — Awa D. — achat vérifié »
 *   corps  le commentaire, puis « Téléphone : … (non publié) » pour le vendeur.
 * Le vendeur publie un avis en y réagissant (👍) et le refuse en supprimant le message.
 */
export const REVIEW_SUBJECT_PREFIX = "Avis client";
const SUBJECT_PATTERN = /^Avis client — ([1-5])\/5 — (.+?)( — achat vérifié)?$/;
const PHONE_LINE = /^Téléphone :/;

export function reviewSubject(rating: number, author: string, verified: boolean): string {
  return `${REVIEW_SUBJECT_PREFIX} — ${rating}/5 — ${author}${verified ? " — achat vérifié" : ""}`;
}

/** « Awa Diop » -> « Awa D. » ; « awa » -> « Awa ». */
export function publicAuthorName(fullName: string): string {
  const words = fullName.trim().split(/\s+/).filter(Boolean);
  const cap = (w: string) => w.charAt(0).toLocaleUpperCase("fr") + w.slice(1);
  if (words.length === 0) return "Client";
  const first = cap(words[0]!).slice(0, 30);
  return words.length > 1 ? `${first} ${words[words.length - 1]!.charAt(0).toLocaleUpperCase("fr")}.` : first;
}

interface OdooMessage {
  id: number;
  res_id: number;
  subject: string | false;
  body: string | false;
  date: string;
  reaction_ids: number[];
}

/** Message Odoo -> avis publié, ou null si le format n'est pas reconnu. */
export function parseReviewMessage(message: OdooMessage): (Review & { templateId: number }) | null {
  const match = SUBJECT_PATTERN.exec(message.subject || "");
  if (!match) return null;
  const comment = (htmlToLines(message.body) ?? "")
    .split("\n")
    .filter((line) => !PHONE_LINE.test(line))
    .join("\n")
    .trim();
  return {
    id: message.id,
    templateId: message.res_id,
    rating: Number(match[1]),
    author: match[2]!,
    verified: Boolean(match[3]),
    comment,
    date: `${message.date.replace(" ", "T")}Z`,
  };
}

export interface ReviewGateway {
  /** Avis validés (au moins une réaction), par modèle de produit, du plus récent au plus ancien. */
  fetchPublishedReviews(): Promise<Map<number, Review[]>>;
  /** Le client (retrouvé par téléphone) a-t-il acheté ce modèle de produit ? */
  hasPurchased(phoneE164: string, templateId: number): Promise<boolean>;
  /** Dépose l'avis en note interne sur la fiche produit, en attente de validation. */
  postReview(templateId: number, subject: string, body: string): Promise<number>;
}

export function createOdooReviewGateway(odoo: OdooClient): ReviewGateway {
  return {
    async fetchPublishedReviews() {
      const messages = await odoo.searchRead<OdooMessage>(
        "mail.message",
        [
          ["model", "=", "product.template"],
          ["subject", "=like", `${REVIEW_SUBJECT_PREFIX} — %`],
          ["reaction_ids", "!=", false],
        ],
        ["res_id", "subject", "body", "date", "reaction_ids"],
        { order: "date desc" },
      );
      const byTemplate = new Map<number, Review[]>();
      for (const message of messages) {
        const review = parseReviewMessage(message);
        if (!review) continue;
        const { templateId, ...publicReview } = review;
        byTemplate.set(templateId, [...(byTemplate.get(templateId) ?? []), publicReview]);
      }
      return byTemplate;
    },

    async hasPurchased(phoneE164, templateId) {
      const partners = await odoo.searchRead<{ id: number }>("res.partner", [["phone_sanitized", "=", phoneE164]], ["id"]);
      if (partners.length === 0) return false;
      const partnerIds = partners.map((p) => p.id);
      const [invoiced, posSold] = await Promise.all([
        odoo.searchCount("account.move.line", [
          ["move_id.move_type", "=", "out_invoice"],
          ["parent_state", "=", "posted"],
          ["move_id.partner_id", "in", partnerIds],
          ["product_id.product_tmpl_id", "=", templateId],
        ]),
        odoo.searchCount("pos.order.line", [
          ["order_id.partner_id", "in", partnerIds],
          ["order_id.state", "in", ["paid", "done"]],
          ["product_id.product_tmpl_id", "=", templateId],
        ]),
      ]);
      return invoiced + posSold > 0;
    },

    async postReview(templateId, subject, body) {
      // Corps en texte brut : Odoo l'échappe, aucun HTML saisi par le client n'est interprété.
      return odoo.call<number>("product.template", "message_post", {
        ids: [templateId],
        subject,
        body,
        message_type: "comment",
        subtype_xmlid: "mail.mt_note",
      });
    },
  };
}
