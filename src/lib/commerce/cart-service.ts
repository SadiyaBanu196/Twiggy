import { getSupabaseAdmin } from "@/lib/database/supabase";
import { AppError } from "@/lib/auth/session";
import {
  calculateDeliveryEta,
  resolveUserCoordinates,
} from "@/lib/commerce/eta-service";
import { getDishById } from "@/lib/commerce/menu-service";
import { checkDishAllergens } from "@/lib/safety/allergen-check";
import { checkDishDiet, getEffectiveDiet } from "@/lib/safety/diet-check";
import {
  checkOrderBudget,
  resolveApplicableBudgetPaise,
} from "@/lib/safety/budget-check";
import {
  calculateDeliveryFeePaise,
  calculateTaxPaise,
} from "@/lib/utils/money";
import type {
  CartItemWithDish,
  CartView,
  DietType,
  Dish,
  Restaurant,
  UserProfile,
} from "@/types";

async function ensureCartRecord(userId: string): Promise<{
  id: string;
  user_id: string;
  restaurant_id: string | null;
  version: number;
}> {
  const admin = getSupabaseAdmin();
  const { data: existing, error } = await admin
    .from("carts")
    .select("id, user_id, restaurant_id, version")
    .eq("user_id", userId)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed reading cart: ${error.message}`);
  }
  if (existing) {
    return existing;
  }

  const { data: created, error: insertErr } = await admin
    .from("carts")
    .insert({ user_id: userId, restaurant_id: null, version: 1 })
    .select("id, user_id, restaurant_id, version")
    .single();

  if (insertErr || !created) {
    throw new Error(`Failed creating cart: ${insertErr?.message ?? "unknown"}`);
  }
  return created;
}

async function invalidatePendingConfirmations(cartId: string): Promise<void> {
  const admin = getSupabaseAdmin();
  await admin
    .from("order_confirmations")
    .update({ invalidated_at: new Date().toISOString() })
    .eq("cart_id", cartId)
    .is("used_at", null)
    .is("invalidated_at", null);
}

export async function viewCart(profile: UserProfile): Promise<CartView> {
  const admin = getSupabaseAdmin();
  const cart = await ensureCartRecord(profile.id);

  const { data: rawItems, error: itemsErr } = await admin
    .from("cart_items")
    .select("id, dish_id, quantity, unit_price_paise")
    .eq("cart_id", cart.id)
    .order("created_at", { ascending: true });

  if (itemsErr) {
    throw new Error(`Failed loading cart items: ${itemsErr.message}`);
  }

  if (!rawItems || rawItems.length === 0 || !cart.restaurant_id) {
    return {
      id: cart.id,
      user_id: profile.id,
      restaurant: null,
      version: cart.version,
      items: [],
      subtotal_paise: 0,
      delivery_fee_paise: 0,
      tax_paise: 0,
      total_paise: 0,
      eta_minutes: null,
      distance_km: null,
    };
  }

  const dishIds = rawItems.map((i) => i.dish_id);
  const [restaurantResult, dishesResult] = await Promise.all([
    admin
      .from("restaurants")
      .select("*")
      .eq("id", cart.restaurant_id)
      .maybeSingle(),
    admin.from("dishes").select("*").in("id", dishIds),
  ]);

  const { data: restRow, error: restErr } = restaurantResult;
  if (restErr || !restRow) {
    throw new AppError("RESTAURANT_NOT_FOUND", "Cart restaurant no longer exists.", 404);
  }
  const restaurant = restRow as Restaurant;

  const { data: dishRows, error: dishErr } = dishesResult;
  if (dishErr) {
    throw new Error(`Failed loading dishes for cart: ${dishErr.message}`);
  }

  const dishMap = new Map<string, Dish>();
  for (const d of (dishRows ?? []) as Dish[]) {
    dishMap.set(d.id, d);
  }

  const items: CartItemWithDish[] = [];
  let subtotalPaise = 0;
  let maxPrepMinutes = 10;

  for (const row of rawItems) {
    const dish = dishMap.get(row.dish_id);
    if (!dish) continue;
    // Always compute pricing from authoritative dish price
    const unitPricePaise = dish.price_paise;
    const lineTotalPaise = unitPricePaise * row.quantity;
    subtotalPaise += lineTotalPaise;
    if (dish.prep_minutes > maxPrepMinutes) {
      maxPrepMinutes = dish.prep_minutes;
    }

    items.push({
      id: row.id,
      dish_id: dish.id,
      dish_name: dish.name,
      veg_type: dish.veg_type,
      jain_friendly: dish.jain_friendly,
      spice_level: dish.spice_level,
      allergens: dish.allergens,
      quantity: row.quantity,
      unit_price_paise: unitPricePaise,
      line_total_paise: lineTotalPaise,
      prep_minutes: dish.prep_minutes,
    });
  }

  const userCoords = resolveUserCoordinates(profile.city, profile.lat, profile.lng);
  const eta = calculateDeliveryEta(
    { lat: restaurant.lat, lng: restaurant.lng },
    userCoords,
    maxPrepMinutes
  );

  const deliveryFeePaise = items.length > 0 ? calculateDeliveryFeePaise(eta.distanceKm) : 0;
  const taxPaise = items.length > 0 ? calculateTaxPaise(subtotalPaise) : 0;
  const totalPaise = subtotalPaise + deliveryFeePaise + taxPaise;

  return {
    id: cart.id,
    user_id: profile.id,
    restaurant,
    version: cart.version,
    items,
    subtotal_paise: subtotalPaise,
    delivery_fee_paise: deliveryFeePaise,
    tax_paise: taxPaise,
    total_paise: totalPaise,
    eta_minutes: eta.etaMinutes,
    distance_km: eta.distanceKm,
  };
}

export async function addToCart(
  profile: UserProfile,
  input: {
    dish_id: string;
    quantity: number;
    replace_different_restaurant?: boolean;
    requested_diet?: DietType;
    max_budget_rupees?: number;
  }
): Promise<CartView> {
  if (!Number.isInteger(input.quantity) || input.quantity < 1 || input.quantity > 50) {
    throw new AppError("INVALID_QUANTITY", "Quantity must be an integer between 1 and 50.", 400);
  }

  const admin = getSupabaseAdmin();
  const dish = await getDishById(input.dish_id);

  if (!dish.is_available) {
    throw new AppError("DISH_UNAVAILABLE", `Dish "${dish.name}" is currently unavailable.`, 400);
  }

  const { data: restRow, error: restErr } = await admin
    .from("restaurants")
    .select("*")
    .eq("id", dish.restaurant_id)
    .maybeSingle();

  if (restErr || !restRow) {
    throw new AppError("RESTAURANT_NOT_FOUND", "Dish restaurant was not found.", 404);
  }
  const restaurant = restRow as Restaurant;

  if (!restaurant.is_open) {
    throw new AppError(
      "RESTAURANT_CLOSED",
      `Restaurant "${restaurant.name}" (${restaurant.id}) is currently closed and cannot accept orders.`,
      400
    );
  }

  // Deterministic diet check
  const effectiveDiet = getEffectiveDiet(profile.diet, input.requested_diet);
  const dietRes = checkDishDiet(dish, effectiveDiet);
  if (!dietRes.safe) {
    throw new AppError("DIET_VIOLATION", dietRes.reason ?? "Dish violates dietary restriction.", 400);
  }

  // Deterministic allergen check
  const allergenRes = checkDishAllergens(dish, profile.allergens);
  if (!allergenRes.safe) {
    throw new AppError("ALLERGEN_VIOLATION", allergenRes.reason ?? "Dish contains a restricted allergen.", 400);
  }

  const cart = await ensureCartRecord(profile.id);
  const switchingRestaurant = Boolean(
    cart.restaurant_id && cart.restaurant_id !== restaurant.id
  );

  if (switchingRestaurant && !input.replace_different_restaurant) {
    throw new AppError(
      "DIFFERENT_RESTAURANT_IN_CART",
      `Your cart currently has items from restaurant ${cart.restaurant_id}. Clear the cart or set replace_different_restaurant=true to switch to ${restaurant.name}.`,
      409
    );
  }

  const { data: existingItem } = switchingRestaurant
    ? { data: null }
    : await admin
        .from("cart_items")
        .select("id, quantity")
        .eq("cart_id", cart.id)
        .eq("dish_id", dish.id)
        .maybeSingle();

  const newQuantity = (existingItem?.quantity ?? 0) + input.quantity;
  if (newQuantity > 50) {
    throw new AppError("INVALID_QUANTITY", "Total quantity for a single dish cannot exceed 50.", 400);
  }

  // Validate prospective item cost before mutating/clearing existing cart items
  if (typeof input.max_budget_rupees === "number") {
    const prospectiveItemCost = dish.price_paise * newQuantity;
    const applicableBudget = resolveApplicableBudgetPaise(
      profile.default_budget_paise,
      Math.round(input.max_budget_rupees * 100)
    );
    const budgetCheck = checkOrderBudget(prospectiveItemCost, applicableBudget, true);
    if (!budgetCheck.withinBudget) {
      throw new AppError("BUDGET_EXCEEDED", budgetCheck.reason ?? "Item exceeds budget.", 400);
    }
  }

  if (switchingRestaurant) {
    await admin.from("cart_items").delete().eq("cart_id", cart.id);
  }

  if (existingItem) {
    const { error: updErr } = await admin
      .from("cart_items")
      .update({ quantity: newQuantity, unit_price_paise: dish.price_paise })
      .eq("id", existingItem.id);
    if (updErr) throw new Error(`Failed updating cart item: ${updErr.message}`);
  } else {
    const { error: insErr } = await admin.from("cart_items").insert({
      cart_id: cart.id,
      dish_id: dish.id,
      quantity: newQuantity,
      unit_price_paise: dish.price_paise,
    });
    if (insErr) throw new Error(`Failed adding cart item: ${insErr.message}`);
  }

  await admin
    .from("carts")
    .update({ restaurant_id: restaurant.id, version: cart.version + 1 })
    .eq("id", cart.id);

  await invalidatePendingConfirmations(cart.id);

  return viewCart(profile);
}

export async function updateCartItemQuantity(
  profile: UserProfile,
  dishId: string,
  quantity: number
): Promise<CartView> {
  if (!Number.isInteger(quantity) || quantity < 0 || quantity > 50) {
    throw new AppError("INVALID_QUANTITY", "Quantity must be between 0 and 50.", 400);
  }

  const admin = getSupabaseAdmin();
  const cart = await ensureCartRecord(profile.id);

  const { data: existingItem } = await admin
    .from("cart_items")
    .select("id")
    .eq("cart_id", cart.id)
    .eq("dish_id", dishId)
    .maybeSingle();

  if (!existingItem) {
    throw new AppError("CART_ITEM_NOT_FOUND", `Dish ${dishId} is not in your cart.`, 404);
  }

  if (quantity === 0) {
    await admin.from("cart_items").delete().eq("id", existingItem.id);
  } else {
    const dish = await getDishById(dishId);
    if (!dish.is_available) {
      throw new AppError("DISH_UNAVAILABLE", `Dish "${dish.name}" is unavailable.`, 400);
    }
    const { data: restRow } = await admin
      .from("restaurants")
      .select("id, name, is_open")
      .eq("id", dish.restaurant_id)
      .maybeSingle();
    if (!restRow || !restRow.is_open) {
      throw new AppError(
        "RESTAURANT_CLOSED",
        `Restaurant "${restRow?.name ?? dish.restaurant_id}" is currently closed and cannot accept orders.`,
        400
      );
    }
    const dietRes = checkDishDiet(dish, profile.diet);
    if (!dietRes.safe) {
      throw new AppError("DIET_VIOLATION", dietRes.reason ?? "Dish violates dietary restriction.", 400);
    }
    const allergenRes = checkDishAllergens(dish, profile.allergens);
    if (!allergenRes.safe) {
      throw new AppError("ALLERGEN_VIOLATION", allergenRes.reason ?? "Dish contains a restricted allergen.", 400);
    }
    await admin
      .from("cart_items")
      .update({ quantity, unit_price_paise: dish.price_paise })
      .eq("id", existingItem.id);
  }

  const { count } = await admin
    .from("cart_items")
    .select("*", { count: "exact", head: true })
    .eq("cart_id", cart.id);

  await admin
    .from("carts")
    .update({
      restaurant_id: count && count > 0 ? cart.restaurant_id : null,
      version: cart.version + 1,
    })
    .eq("id", cart.id);

  await invalidatePendingConfirmations(cart.id);

  return viewCart(profile);
}

export async function clearCart(profile: UserProfile): Promise<CartView> {
  const admin = getSupabaseAdmin();
  const cart = await ensureCartRecord(profile.id);

  await admin.from("cart_items").delete().eq("cart_id", cart.id);
  await admin
    .from("carts")
    .update({ restaurant_id: null, version: cart.version + 1 })
    .eq("id", cart.id);

  await invalidatePendingConfirmations(cart.id);
  return viewCart(profile);
}
