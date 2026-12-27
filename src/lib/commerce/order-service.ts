import { getSupabaseAdmin } from "@/lib/database/supabase";
import { AppError } from "@/lib/auth/session";
import { viewCart } from "@/lib/commerce/cart-service";
import { checkDishAllergens } from "@/lib/safety/allergen-check";
import { checkDishDiet, getEffectiveDiet } from "@/lib/safety/diet-check";
import {
  checkOrderBudget,
  HIGH_VALUE_THRESHOLD_PAISE,
  resolveApplicableBudgetPaise,
} from "@/lib/safety/budget-check";
import {
  computeCartHash,
  CONFIRMATION_TTL_MS,
  generateConfirmationToken,
} from "@/lib/safety/confirmation";
import { recordOrderInPreferences } from "@/lib/preferences/preference-service";
import type {
  DietType,
  OrderPreviewResult,
  OrderRecord,
  OrderStatus,
  SafetyValidationResult,
  UserProfile,
} from "@/types";

export function validateCartSafety(
  cart: Awaited<ReturnType<typeof viewCart>>,
  profile: UserProfile,
  options?: { requestedDiet?: DietType; explicitBudgetPaise?: number | null }
): SafetyValidationResult {
  const effectiveDiet = getEffectiveDiet(profile.diet, options?.requestedDiet);
  const violations: string[] = [];

  if (!cart.restaurant || cart.items.length === 0) {
    violations.push("Cart is empty.");
  } else if (!cart.restaurant.is_open) {
    violations.push(`Restaurant "${cart.restaurant.name}" is closed.`);
  }

  for (const item of cart.items) {
    const dietRes = checkDishDiet(
      {
        id: item.dish_id,
        name: item.dish_name,
        veg_type: item.veg_type,
        jain_friendly: item.jain_friendly,
      },
      effectiveDiet
    );
    if (!dietRes.safe && dietRes.reason) {
      violations.push(dietRes.reason);
    }

    const allergenRes = checkDishAllergens(
      {
        id: item.dish_id,
        name: item.dish_name,
        allergens: item.allergens,
        veg_type: item.veg_type,
      },
      profile.allergens
    );
    if (!allergenRes.safe && allergenRes.reason) {
      violations.push(allergenRes.reason);
    }
  }

  const applicableBudgetPaise = resolveApplicableBudgetPaise(
    profile.default_budget_paise,
    options?.explicitBudgetPaise
  );

  const budgetRes = checkOrderBudget(cart.total_paise, applicableBudgetPaise, false);
  if (!budgetRes.withinBudget && budgetRes.reason) {
    violations.push(budgetRes.reason);
  }

  return {
    passed: violations.length === 0,
    diet_checked: effectiveDiet,
    allergens_checked: profile.allergens,
    budget_checked_paise: applicableBudgetPaise,
    requires_high_value_ack: cart.total_paise > HIGH_VALUE_THRESHOLD_PAISE,
    violations,
  };
}

export async function previewOrder(
  profile: UserProfile,
  options?: { max_budget_rupees?: number; requested_diet?: DietType }
): Promise<OrderPreviewResult> {
  const admin = getSupabaseAdmin();
  const cart = await viewCart(profile);

  if (!cart.restaurant || cart.items.length === 0) {
    throw new AppError("EMPTY_CART", "Cannot preview order because your cart is empty.", 400);
  }

  const explicitBudgetPaise =
    typeof options?.max_budget_rupees === "number"
      ? Math.round(options.max_budget_rupees * 100)
      : null;

  const safety = validateCartSafety(cart, profile, {
    requestedDiet: options?.requested_diet,
    explicitBudgetPaise,
  });

  if (!safety.passed) {
    throw new AppError(
      "SAFETY_VALIDATION_FAILED",
      `Order preview blocked by safety guardrails: ${safety.violations.join(" ")}`,
      400,
      { safety, cart }
    );
  }

  // Invalidate previous un-used confirmations for this cart
  await admin
    .from("order_confirmations")
    .update({ invalidated_at: new Date().toISOString() })
    .eq("cart_id", cart.id)
    .is("used_at", null)
    .is("invalidated_at", null);

  const confirmationToken = generateConfirmationToken();
  const expiresAt = new Date(Date.now() + CONFIRMATION_TTL_MS).toISOString();
  const cartHash = computeCartHash({
    userId: profile.id,
    restaurantId: cart.restaurant.id,
    subtotalPaise: cart.subtotal_paise,
    deliveryFeePaise: cart.delivery_fee_paise,
    taxPaise: cart.tax_paise,
    totalPaise: cart.total_paise,
    items: cart.items.map((i) => ({
      dish_id: i.dish_id,
      quantity: i.quantity,
      unit_price_paise: i.unit_price_paise,
    })),
  });

  const { error: insertErr } = await admin.from("order_confirmations").insert({
    confirmation_token: confirmationToken,
    user_id: profile.id,
    cart_id: cart.id,
    restaurant_id: cart.restaurant.id,
    cart_version: cart.version,
    cart_hash: cartHash,
    subtotal_paise: cart.subtotal_paise,
    delivery_fee_paise: cart.delivery_fee_paise,
    tax_paise: cart.tax_paise,
    total_paise: cart.total_paise,
    eta_minutes: cart.eta_minutes ?? 30,
    requires_high_value_ack: safety.requires_high_value_ack,
    expires_at: expiresAt,
  });

  if (insertErr) {
    throw new Error(`Failed creating order confirmation: ${insertErr.message}`);
  }

  return {
    confirmation_id: confirmationToken,
    expires_at: expiresAt,
    cart,
    safety,
    requires_high_value_ack: safety.requires_high_value_ack,
  };
}

export async function placeOrder(
  profile: UserProfile,
  input: { confirmation_id: string; high_value_confirmed?: boolean }
): Promise<OrderRecord> {
  const admin = getSupabaseAdmin();
  const cart = await viewCart(profile);

  if (!cart.restaurant || cart.items.length === 0) {
    throw new AppError("EMPTY_CART", "Your cart is empty. Preview an order before placing.", 400);
  }

  // Re-run deterministic safety checks right before placing the order
  const safety = validateCartSafety(cart, profile);
  if (!safety.passed) {
    throw new AppError(
      "SAFETY_VALIDATION_FAILED",
      `Order placement blocked: ${safety.violations.join(" ")}`,
      400,
      { safety }
    );
  }

  const cartHash = computeCartHash({
    userId: profile.id,
    restaurantId: cart.restaurant.id,
    subtotalPaise: cart.subtotal_paise,
    deliveryFeePaise: cart.delivery_fee_paise,
    taxPaise: cart.tax_paise,
    totalPaise: cart.total_paise,
    items: cart.items.map((i) => ({
      dish_id: i.dish_id,
      quantity: i.quantity,
      unit_price_paise: i.unit_price_paise,
    })),
  });

  const deliveryAddress = profile.address?.trim() || `Central ${profile.city}`;

  const { data, error } = await admin.rpc("place_order_atomic", {
    p_user_id: profile.id,
    p_confirmation_token: input.confirmation_id,
    p_cart_hash: cartHash,
    p_delivery_address: deliveryAddress,
    p_delivery_city: profile.city,
    p_high_value_confirmed: Boolean(input.high_value_confirmed),
  });

  if (error) {
    const msg = error.message || "";
    if (msg.includes("CONFIRMATION_NOT_FOUND")) {
      throw new AppError("INVALID_CONFIRMATION", "Confirmation ID is invalid or forged.", 400);
    }
    if (msg.includes("CONFIRMATION_USER_MISMATCH")) {
      throw new AppError("CONFIRMATION_FORBIDDEN", "Confirmation ID does not belong to this user.", 403);
    }
    if (msg.includes("CONFIRMATION_ALREADY_USED")) {
      throw new AppError("CONFIRMATION_REUSED", "Confirmation ID has already been used.", 409);
    }
    if (msg.includes("CONFIRMATION_INVALIDATED") || msg.includes("CART_MODIFIED_AFTER_PREVIEW")) {
      throw new AppError(
        "CONFIRMATION_STALE",
        "Cart was modified after preview. Please run preview_order again.",
        409
      );
    }
    if (msg.includes("CONFIRMATION_EXPIRED")) {
      throw new AppError("CONFIRMATION_EXPIRED", "Confirmation ID has expired. Please preview again.", 410);
    }
    if (msg.includes("HIGH_VALUE_CONFIRMATION_REQUIRED")) {
      throw new AppError(
        "HIGH_VALUE_CONFIRMATION_REQUIRED",
        "Order total exceeds ₹2,000 and requires explicit high_value_confirmed=true.",
        400
      );
    }
    if (msg.includes("RESTAURANT_CLOSED")) {
      throw new AppError("RESTAURANT_CLOSED", "Restaurant is currently closed.", 400);
    }
    throw new AppError("ORDER_PLACEMENT_FAILED", msg, 500);
  }

  const row = Array.isArray(data) ? data[0] : data;
  if (!row?.order_id) {
    throw new Error("Order placement RPC returned no order_id.");
  }

  // Update preference memory based on actual placed order
  await recordOrderInPreferences(profile.id, {
    restaurantId: cart.restaurant.id,
    cuisine: cart.restaurant.cuisine,
    items: cart.items.map((i) => ({
      dishId: i.dish_id,
      spiceLevel: i.spice_level,
      quantity: i.quantity,
    })),
  }).catch(() => {
    // Preference memory update should not fail a placed order
  });

  return getOrderById(profile.id, row.order_id);
}

const LIFECYCLE_MILESTONES: Array<{ status: OrderStatus; minSeconds: number; note: string }> = [
  { status: "ACCEPTED", minSeconds: 15, note: "Restaurant accepted your order" },
  { status: "PREPARING", minSeconds: 35, note: "Kitchen started preparing your dishes" },
  { status: "OUT_FOR_DELIVERY", minSeconds: 70, note: "Delivery partner picked up your order" },
  { status: "DELIVERED", minSeconds: 120, note: "Order delivered. Enjoy your meal!" },
];

const ORDER_STATUS_RANK: Record<OrderStatus, number> = {
  PLACED: 0,
  ACCEPTED: 1,
  PREPARING: 2,
  OUT_FOR_DELIVERY: 3,
  DELIVERED: 4,
  CANCELLED: 99,
};

interface OrderProgressionPlan {
  statusChanged: boolean;
  targetStatus: OrderStatus;
  deliveredAt: string | null;
  historyToInsert: Array<{ status: OrderStatus; note: string }>;
}

function planOrderProgression(
  order: { status: OrderStatus; placed_at: string },
  recordedStatuses: Set<string>
): OrderProgressionPlan {
  if (order.status === "CANCELLED" || order.status === "DELIVERED") {
    return {
      statusChanged: false,
      targetStatus: order.status,
      deliveredAt: null,
      historyToInsert: [],
    };
  }

  const elapsedSeconds = (Date.now() - new Date(order.placed_at).getTime()) / 1000;
  let currentRank = ORDER_STATUS_RANK[order.status] ?? 0;
  let targetStatus: OrderStatus = order.status;
  const historyToInsert: OrderProgressionPlan["historyToInsert"] = [];

  for (const milestone of LIFECYCLE_MILESTONES) {
    const milestoneRank = ORDER_STATUS_RANK[milestone.status];
    if (elapsedSeconds >= milestone.minSeconds && milestoneRank > currentRank) {
      targetStatus = milestone.status;
      currentRank = milestoneRank;
      if (!recordedStatuses.has(milestone.status)) {
        historyToInsert.push({ status: milestone.status, note: milestone.note });
      }
    }
  }

  return {
    statusChanged: targetStatus !== order.status,
    targetStatus,
    deliveredAt: targetStatus === "DELIVERED" ? new Date().toISOString() : null,
    historyToInsert,
  };
}

async function applyOrderProgression(
  orderId: string,
  plan: OrderProgressionPlan
): Promise<{ statusUpdated: boolean; historyInserted: boolean }> {
  const admin = getSupabaseAdmin();
  let historyInserted = false;

  for (const entry of plan.historyToInsert) {
    const { error } = await admin.from("order_status_history").insert({
      order_id: orderId,
      status: entry.status,
      note: entry.note,
    });
    if (!error) historyInserted = true;
  }

  let statusUpdated = false;
  if (plan.statusChanged) {
    const { error } = await admin
      .from("orders")
      .update({
        status: plan.targetStatus,
        delivered_at: plan.deliveredAt,
      })
      .eq("id", orderId);
    if (!error) statusUpdated = true;
  }

  return { statusUpdated, historyInserted };
}

/**
 * Deterministic time-elapsed order status simulator.
 * Persists transitions idempotently even if the user closes the app and returns later.
 */
export async function syncOrderProgression(orderId: string): Promise<void> {
  const admin = getSupabaseAdmin();
  const { data: order, error } = await admin
    .from("orders")
    .select("id, status, placed_at")
    .eq("id", orderId)
    .maybeSingle();

  if (error || !order) return;
  const status = order.status as OrderStatus;
  if (status === "CANCELLED" || status === "DELIVERED") return;

  const { data: existingHistory } = await admin
    .from("order_status_history")
    .select("status")
    .eq("order_id", orderId);

  const recordedStatuses = new Set(
    (existingHistory ?? []).map((h) => h.status as string)
  );
  const plan = planOrderProgression(
    { status, placed_at: order.placed_at as string },
    recordedStatuses
  );
  await applyOrderProgression(orderId, plan);
}

function buildOrderRecord(
  o: Record<string, unknown>,
  items: OrderRecord["items"],
  history: OrderRecord["history"]
): OrderRecord {
  return {
    id: o.id as string,
    user_id: o.user_id as string,
    restaurant_id: o.restaurant_id as string,
    restaurant_name: (o.restaurants as { name?: string } | null)?.name,
    group_order_id: o.group_order_id as string | null,
    status: o.status as OrderStatus,
    subtotal_paise: o.subtotal_paise as number,
    delivery_fee_paise: o.delivery_fee_paise as number,
    tax_paise: o.tax_paise as number,
    total_paise: o.total_paise as number,
    eta_minutes: o.eta_minutes as number,
    delivery_address: o.delivery_address as string,
    delivery_city: o.delivery_city as string,
    placed_at: o.placed_at as string,
    cancelled_at: o.cancelled_at as string | null,
    delivered_at: o.delivered_at as string | null,
    items: items ?? [],
    history: history ?? [],
  };
}

export async function getOrderById(
  userId: string,
  orderId: string
): Promise<OrderRecord> {
  const admin = getSupabaseAdmin();
  const { data: orderRow, error } = await admin
    .from("orders")
    .select("*, restaurants(name)")
    .eq("id", orderId)
    .maybeSingle();

  if (error) throw new Error(`Failed loading order: ${error.message}`);
  if (!orderRow) {
    throw new AppError("ORDER_NOT_FOUND", `Order ${orderId} was not found.`, 404);
  }
  if (orderRow.user_id !== userId) {
    throw new AppError("FORBIDDEN", "You do not have access to this order.", 403);
  }

  await syncOrderProgression(orderId);

  const { data: refreshed } = await admin
    .from("orders")
    .select("*, restaurants(name)")
    .eq("id", orderId)
    .single();

  const { data: items } = await admin
    .from("order_items")
    .select("*")
    .eq("order_id", orderId);

  const { data: history } = await admin
    .from("order_status_history")
    .select("*")
    .eq("order_id", orderId)
    .order("created_at", { ascending: true });

  const o = (refreshed ?? orderRow) as Record<string, unknown>;
  return buildOrderRecord(o, items ?? [], history ?? []);
}

export async function listUserOrders(userId: string): Promise<OrderRecord[]> {
  const admin = getSupabaseAdmin();
  const { data: rows, error } = await admin
    .from("orders")
    .select("*, restaurants(name)")
    .eq("user_id", userId)
    .order("placed_at", { ascending: false })
    .limit(30);

  if (error) throw new Error(`Failed listing orders: ${error.message}`);

  const orderRows = (rows ?? []) as Array<Record<string, unknown>>;
  if (orderRows.length === 0) return [];

  const orderIds = orderRows.map((row) => row.id as string);

  // Batch-load all items and history instead of one set of queries per order.
  const [itemsResult, historyResult] = await Promise.all([
    admin.from("order_items").select("*").in("order_id", orderIds),
    admin
      .from("order_status_history")
      .select("*")
      .in("order_id", orderIds)
      .order("created_at", { ascending: true }),
  ]);

  const itemsByOrder = new Map<string, Array<Record<string, unknown>>>();
  for (const item of (itemsResult.data ?? []) as Array<Record<string, unknown>>) {
    const orderId = item.order_id as string;
    const list = itemsByOrder.get(orderId) ?? [];
    list.push(item);
    itemsByOrder.set(orderId, list);
  }

  const historyByOrder = new Map<string, Array<Record<string, unknown>>>();
  for (const h of (historyResult.data ?? []) as Array<Record<string, unknown>>) {
    const orderId = h.order_id as string;
    const list = historyByOrder.get(orderId) ?? [];
    list.push(h);
    historyByOrder.set(orderId, list);
  }

  // Apply progression in the same order as the previous per-order listing,
  // persisting the same status transitions and history milestones.
  const ordersWithInsertedHistory: string[] = [];
  for (const row of orderRows) {
    const orderId = row.id as string;
    const existingHistory = historyByOrder.get(orderId) ?? [];
    const plan = planOrderProgression(
      {
        status: row.status as OrderStatus,
        placed_at: row.placed_at as string,
      },
      new Set(existingHistory.map((h) => h.status as string))
    );

    if (plan.statusChanged || plan.historyToInsert.length > 0) {
      const applied = await applyOrderProgression(orderId, plan);
      if (applied.statusUpdated) {
        row.status = plan.targetStatus;
        row.delivered_at = plan.deliveredAt;
      }
      if (applied.historyInserted) {
        ordersWithInsertedHistory.push(orderId);
      }
    }
  }

  // Refresh history only for orders that gained new milestone rows.
  if (ordersWithInsertedHistory.length > 0) {
    const { data: refreshedHistory } = await admin
      .from("order_status_history")
      .select("*")
      .in("order_id", ordersWithInsertedHistory)
      .order("created_at", { ascending: true });

    const refreshedByOrder = new Map<string, Array<Record<string, unknown>>>();
    for (const h of (refreshedHistory ?? []) as Array<Record<string, unknown>>) {
      const orderId = h.order_id as string;
      const list = refreshedByOrder.get(orderId) ?? [];
      list.push(h);
      refreshedByOrder.set(orderId, list);
    }
    for (const orderId of ordersWithInsertedHistory) {
      historyByOrder.set(
        orderId,
        refreshedByOrder.get(orderId) ?? historyByOrder.get(orderId) ?? []
      );
    }
  }

  return orderRows.map((row) => {
    const orderId = row.id as string;
    return buildOrderRecord(
      row,
      (itemsByOrder.get(orderId) ?? []) as OrderRecord["items"],
      (historyByOrder.get(orderId) ?? []) as OrderRecord["history"]
    );
  });
}

export async function cancelOrder(
  userId: string,
  orderId: string,
  reason?: string
): Promise<OrderRecord> {
  const order = await getOrderById(userId, orderId);

  if (order.status === "CANCELLED") {
    throw new AppError("ALREADY_CANCELLED", "This order is already cancelled.", 409);
  }
  if (order.status === "DELIVERED" || order.status === "OUT_FOR_DELIVERY") {
    throw new AppError(
      "CANNOT_CANCEL",
      `Cannot cancel order because it is already ${order.status}.`,
      400
    );
  }

  const admin = getSupabaseAdmin();
  const nowIso = new Date().toISOString();

  await admin
    .from("orders")
    .update({ status: "CANCELLED", cancelled_at: nowIso })
    .eq("id", orderId)
    .eq("user_id", userId);

  await admin.from("order_status_history").insert({
    order_id: orderId,
    status: "CANCELLED",
    note: reason?.trim() || "Cancelled by user",
  });

  return getOrderById(userId, orderId);
}
