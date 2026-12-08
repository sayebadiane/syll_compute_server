import { MAX_CART_LINES, MAX_QUANTITY_PER_LINE } from "@syll/shared";
import { z } from "zod";

export const cartItemsSchema = z
  .array(
    z.object({
      productId: z.number().int().positive(),
      quantity: z.number().int().min(1).max(MAX_QUANTITY_PER_LINE),
    }),
  )
  .min(1, "Le panier est vide")
  .max(MAX_CART_LINES);
