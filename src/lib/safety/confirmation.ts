import crypto from "node:crypto";

export const CONFIRMATION_TTL_MS = 10 * 60 * 1000; // 10 minutes

export function generateConfirmationToken(): string {
  return `cnf_${crypto.randomBytes(24).toString("base64url")}`;
}

export interface CartHashInput {
  userId: string;
  restaurantId: string;
  subtotalPaise: number;
  deliveryFeePaise: number;
  taxPaise: number;
  totalPaise: number;
  items: Array<{
    dish_id: string;
    quantity: number;
    unit_price_paise: number;
  }>;
}

/**
 * Produces a deterministic cryptographic hash binding the user, restaurant,
 * exact items, quantities, unit prices, and computed total.
 */
export function computeCartHash(input: CartHashInput): string {
  const sortedItems = [...input.items]
    .sort((a, b) => a.dish_id.localeCompare(b.dish_id))
    .map((item) => `${item.dish_id}:${item.quantity}:${item.unit_price_paise}`);

  const canonical = JSON.stringify({
    userId: input.userId,
    restaurantId: input.restaurantId,
    subtotalPaise: input.subtotalPaise,
    deliveryFeePaise: input.deliveryFeePaise,
    taxPaise: input.taxPaise,
    totalPaise: input.totalPaise,
    items: sortedItems,
  });

  return crypto.createHash("sha256").update(canonical).digest("hex");
}
