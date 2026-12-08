import type { OdooClient } from "../../odoo/client.js";

/** Période prise en compte pour « Les plus vendus ». */
export const POPULARITY_DAYS = 180;

type Group = { product_id: [number, string] | false } & Record<string, unknown>;

/**
 * Unités vendues par produit sur les derniers jours : ventes de caisse payées + factures clients
 * validées. Une vente de caisse facturée n'est comptée qu'une fois (factures du PdV exclues).
 */
export async function fetchUnitsSold(odoo: OdooClient, now = new Date()): Promise<Map<number, number>> {
  const since = new Date(now.getTime() - POPULARITY_DAYS * 86_400_000);
  const sinceDateTime = since.toISOString().slice(0, 19).replace("T", " ");

  const [pos, invoices] = await Promise.all([
    odoo.call<Group[]>("pos.order.line", "formatted_read_group", {
      domain: [
        ["order_id.state", "in", ["paid", "done"]],
        ["create_date", ">=", sinceDateTime],
      ],
      groupby: ["product_id"],
      aggregates: ["qty:sum"],
    }),
    odoo.call<Group[]>("account.move.line", "formatted_read_group", {
      domain: [
        ["move_id.move_type", "=", "out_invoice"],
        ["parent_state", "=", "posted"],
        ["move_id.pos_order_ids", "=", false],
        ["display_type", "=", "product"],
        ["date", ">=", sinceDateTime.slice(0, 10)],
      ],
      groupby: ["product_id"],
      aggregates: ["quantity:sum"],
    }),
  ]);

  const sold = new Map<number, number>();
  const add = (groups: Group[], field: string) => {
    for (const g of groups) {
      if (!g.product_id) continue;
      sold.set(g.product_id[0], (sold.get(g.product_id[0]) ?? 0) + Number(g[field] ?? 0));
    }
  };
  add(pos, "qty:sum");
  add(invoices, "quantity:sum");
  return sold;
}
