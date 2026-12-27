import crypto from "node:crypto";
import { getSupabaseAdmin } from "@/lib/database/supabase";
import { AppError } from "@/lib/auth/session";
import {
  calculateDeliveryEta,
  resolveUserCoordinates,
} from "@/lib/commerce/eta-service";
import { getDishById } from "@/lib/commerce/menu-service";
import { checkDishAllergens, normalizeAllergenList } from "@/lib/safety/allergen-check";
import { checkDishDiet, getEffectiveDiet } from "@/lib/safety/diet-check";
import { checkOrderBudget } from "@/lib/safety/budget-check";
import {
  computeCartHash,
  CONFIRMATION_TTL_MS,
  generateConfirmationToken,
} from "@/lib/safety/confirmation";
import {
  calculateDeliveryFeePaise,
  calculateTaxPaise,
} from "@/lib/utils/money";
import type { DietType, Dish, Restaurant, UserProfile } from "@/types";

export interface GroupOrderView {
  id: string;
  invite_code: string;
  title: string;
  city: string;
  status: "OPEN" | "LOCKED" | "PLACED" | "CANCELLED";
  organizer_id: string;
  budget_paise: number | null;
  version: number;
  placed_order_id: string | null;
  restaurant: Restaurant | null;
  members: Array<{
    user_id: string;
    name: string;
    role: "ORGANIZER" | "MEMBER";
    diet: DietType;
    allergens: string[];
  }>;
  items: Array<{
    id: string;
    member_user_id: string;
    member_name: string;
    dish_id: string;
    dish_name: string;
    veg_type: Dish["veg_type"];
    allergens: string[];
    quantity: number;
    unit_price_paise: number;
    line_total_paise: number;
  }>;
  combined_allergens: string[];
  strictest_member_diet: DietType;
  subtotal_paise: number;
  delivery_fee_paise: number;
  tax_paise: number;
  total_paise: number;
  eta_minutes: number | null;
}

async function assertGroupMembership(
  groupOrderId: string,
  userId: string
): Promise<{ group: Record<string, unknown>; role: "ORGANIZER" | "MEMBER" }> {
  const admin = getSupabaseAdmin();
  const { data: group, error } = await admin
    .from("group_orders")
    .select("*")
    .eq("id", groupOrderId)
    .maybeSingle();

  if (error) throw new Error(`Failed loading group order: ${error.message}`);
  if (!group) {
    throw new AppError("GROUP_NOT_FOUND", "Group order not found.", 404);
  }

  const { data: member } = await admin
    .from("group_order_members")
    .select("role")
    .eq("group_order_id", groupOrderId)
    .eq("user_id", userId)
    .maybeSingle();

  if (!member && group.organizer_id !== userId) {
    throw new AppError("FORBIDDEN", "You are not a member of this group order.", 403);
  }

  const role = group.organizer_id === userId ? "ORGANIZER" : "MEMBER";
  return { group, role };
}

export async function createGroupOrder(
  organizer: UserProfile,
  input: { title?: string; city?: string; budget_rupees?: number }
): Promise<GroupOrderView> {
  const admin = getSupabaseAdmin();
  const inviteCode = `grp_${crypto.randomBytes(6).toString("base64url")}`;
  const city = input.city?.trim() || organizer.city;
  const budgetPaise =
    typeof input.budget_rupees === "number"
      ? Math.round(input.budget_rupees * 100)
      : null;

  const { data: group, error } = await admin
    .from("group_orders")
    .insert({
      invite_code: inviteCode,
      organizer_id: organizer.id,
      title: input.title?.trim() || "Group Feast",
      city,
      status: "OPEN",
      budget_paise: budgetPaise,
    })
    .select("*")
    .single();

  if (error || !group) {
    throw new Error(`Failed creating group order: ${error?.message ?? "unknown"}`);
  }

  const { error: memberErr } = await admin.from("group_order_members").insert({
    group_order_id: group.id,
    user_id: organizer.id,
    role: "ORGANIZER",
    diet: organizer.diet,
    allergens: organizer.allergens,
  });

  if (memberErr) {
    throw new Error(`Failed adding organizer as member: ${memberErr.message}`);
  }

  return getGroupOrderView(group.id, organizer.id);
}

export async function joinGroupOrderByInvite(
  user: UserProfile,
  inviteCode: string
): Promise<GroupOrderView> {
  const admin = getSupabaseAdmin();
  const { data: group, error } = await admin
    .from("group_orders")
    .select("*")
    .eq("invite_code", inviteCode.trim())
    .maybeSingle();

  if (error) throw new Error(`Failed finding group order: ${error.message}`);
  if (!group) {
    throw new AppError("GROUP_NOT_FOUND", "Invalid group order invite link.", 404);
  }
  if (group.status !== "OPEN") {
    throw new AppError("GROUP_CLOSED", "This group order is no longer accepting members.", 400);
  }

  const { data: existing } = await admin
    .from("group_order_members")
    .select("id")
    .eq("group_order_id", group.id)
    .eq("user_id", user.id)
    .maybeSingle();

  if (!existing) {
    const { error: joinErr } = await admin.from("group_order_members").insert({
      group_order_id: group.id,
      user_id: user.id,
      role: "MEMBER",
      diet: user.diet,
      allergens: user.allergens,
    });
    if (joinErr) throw new Error(`Failed joining group order: ${joinErr.message}`);
  }

  return getGroupOrderView(group.id, user.id);
}

type GroupMemberQueryRow = {
  user_id: string;
  role: "ORGANIZER" | "MEMBER";
  diet: DietType;
  allergens: string[] | null;
  profiles?: { name?: string } | null;
};

type GroupItemQueryRow = {
  id: string;
  member_user_id: string;
  dish_id: string;
  quantity: number;
  unit_price_paise: number;
};

function buildGroupOrderView(
  group: Record<string, unknown>,
  memberRows: GroupMemberQueryRow[],
  restaurant: Restaurant | null,
  rawItems: GroupItemQueryRow[],
  dishMap: Map<string, Dish>
): GroupOrderView {
  const members = memberRows.map((m) => ({
    user_id: m.user_id,
    name: ((m.profiles as unknown as { name?: string } | null)?.name) ?? "Member",
    role: m.role,
    diet: m.diet,
    allergens: m.allergens ?? [],
  }));

  const combinedAllergens = normalizeAllergenList(
    members.flatMap((m) => m.allergens)
  );
  let strictestDiet: DietType = "nonveg";
  for (const m of members) {
    strictestDiet = getEffectiveDiet(strictestDiet, m.diet);
  }

  const memberNameMap = new Map(members.map((m) => [m.user_id, m.name]));
  let subtotalPaise = 0;
  let maxPrep = 15;
  const items: GroupOrderView["items"] = [];

  for (const row of rawItems) {
    const dish = dishMap.get(row.dish_id);
    if (!dish) continue;
    const qty = row.quantity;
    const lineTotal = dish.price_paise * qty;
    subtotalPaise += lineTotal;
    if (dish.prep_minutes > maxPrep) maxPrep = dish.prep_minutes;

    items.push({
      id: row.id,
      member_user_id: row.member_user_id,
      member_name: memberNameMap.get(row.member_user_id) ?? "Member",
      dish_id: dish.id,
      dish_name: dish.name,
      veg_type: dish.veg_type,
      allergens: dish.allergens,
      quantity: qty,
      unit_price_paise: dish.price_paise,
      line_total_paise: lineTotal,
    });
  }

  let deliveryFeePaise = 0;
  let taxPaise = 0;
  let etaMinutes: number | null = null;

  if (restaurant && items.length > 0) {
    const coords = resolveUserCoordinates(group.city as string);
    const eta = calculateDeliveryEta(
      { lat: restaurant.lat, lng: restaurant.lng },
      coords,
      maxPrep
    );
    etaMinutes = eta.etaMinutes;
    deliveryFeePaise = calculateDeliveryFeePaise(eta.distanceKm);
    taxPaise = calculateTaxPaise(subtotalPaise);
  }

  return {
    id: group.id as string,
    invite_code: group.invite_code as string,
    title: group.title as string,
    city: group.city as string,
    status: group.status as GroupOrderView["status"],
    organizer_id: group.organizer_id as string,
    budget_paise: (group.budget_paise as number | null) ?? null,
    version: group.version as number,
    placed_order_id: (group.placed_order_id as string | null) ?? null,
    restaurant,
    members,
    items,
    combined_allergens: combinedAllergens,
    strictest_member_diet: strictestDiet,
    subtotal_paise: subtotalPaise,
    delivery_fee_paise: deliveryFeePaise,
    tax_paise: taxPaise,
    total_paise: subtotalPaise + deliveryFeePaise + taxPaise,
    eta_minutes: etaMinutes,
  };
}

export async function getGroupOrderView(
  groupOrderId: string,
  requesterUserId: string
): Promise<GroupOrderView> {
  const { group } = await assertGroupMembership(groupOrderId, requesterUserId);
  const admin = getSupabaseAdmin();

  const { data: memberRows } = await admin
    .from("group_order_members")
    .select("user_id, role, diet, allergens, profiles(name)")
    .eq("group_order_id", groupOrderId);

  let restaurant: Restaurant | null = null;
  if (group.restaurant_id) {
    const { data: rest } = await admin
      .from("restaurants")
      .select("*")
      .eq("id", group.restaurant_id as string)
      .maybeSingle();
    restaurant = (rest as Restaurant | null) ?? null;
  }

  const { data: rawItems } = await admin
    .from("group_order_items")
    .select("id, member_user_id, dish_id, quantity, unit_price_paise")
    .eq("group_order_id", groupOrderId);

  const typedItems = (rawItems ?? []) as unknown as GroupItemQueryRow[];
  const dishIds = typedItems.map((i) => i.dish_id);
  const dishMap = new Map<string, Dish>();

  if (dishIds.length > 0) {
    const { data: dishRows } = await admin
      .from("dishes")
      .select("*")
      .in("id", dishIds);
    for (const d of (dishRows ?? []) as Dish[]) {
      dishMap.set(d.id, d);
    }
  }

  return buildGroupOrderView(
    group,
    (memberRows ?? []) as unknown as GroupMemberQueryRow[],
    restaurant,
    typedItems,
    dishMap
  );
}

export async function listUserGroupOrders(userId: string): Promise<GroupOrderView[]> {
  const admin = getSupabaseAdmin();
  const { data: memberships, error: membershipError } = await admin
    .from("group_order_members")
    .select("group_order_id")
    .eq("user_id", userId);

  if (membershipError) {
    throw new Error(`Failed listing group orders: ${membershipError.message}`);
  }

  const ids = [...new Set((memberships ?? []).map((m) => m.group_order_id as string))];
  if (ids.length === 0) return [];

  // Batch-load all data needed for the caller's groups in a fixed number of
  // queries instead of rebuilding each group view sequentially.
  const [groupsResult, memberRowsResult, itemRowsResult] = await Promise.all([
    admin.from("group_orders").select("*").in("id", ids),
    admin
      .from("group_order_members")
      .select("group_order_id, user_id, role, diet, allergens, profiles(name)")
      .in("group_order_id", ids),
    admin
      .from("group_order_items")
      .select("group_order_id, id, member_user_id, dish_id, quantity, unit_price_paise")
      .in("group_order_id", ids),
  ]);

  if (groupsResult.error) {
    throw new Error(`Failed listing group orders: ${groupsResult.error.message}`);
  }
  if (memberRowsResult.error) {
    throw new Error(`Failed listing group members: ${memberRowsResult.error.message}`);
  }
  if (itemRowsResult.error) {
    throw new Error(`Failed listing group items: ${itemRowsResult.error.message}`);
  }

  const groupMap = new Map(
    ((groupsResult.data ?? []) as Array<Record<string, unknown>>).map((g) => [
      g.id as string,
      g,
    ])
  );

  const orderedGroups: Array<Record<string, unknown>> = [];
  for (const id of ids) {
    const group = groupMap.get(id);
    if (!group) {
      throw new AppError("GROUP_NOT_FOUND", "Group order not found.", 404);
    }
    orderedGroups.push(group);
  }

  const memberRows = (memberRowsResult.data ?? []) as unknown as Array<
    GroupMemberQueryRow & { group_order_id: string }
  >;
  const membersByGroup = new Map<string, GroupMemberQueryRow[]>();
  for (const row of memberRows) {
    const list = membersByGroup.get(row.group_order_id) ?? [];
    list.push(row);
    membersByGroup.set(row.group_order_id, list);
  }

  const itemRows = (itemRowsResult.data ?? []) as unknown as Array<
    GroupItemQueryRow & { group_order_id: string }
  >;
  const itemsByGroup = new Map<string, GroupItemQueryRow[]>();
  for (const row of itemRows) {
    const list = itemsByGroup.get(row.group_order_id) ?? [];
    list.push(row);
    itemsByGroup.set(row.group_order_id, list);
  }

  const restaurantIds = [
    ...new Set(
      orderedGroups
        .map((g) => g.restaurant_id)
        .filter((id): id is string => typeof id === "string" && id.length > 0)
    ),
  ];
  const dishIds = [
    ...new Set(itemRows.map((i) => i.dish_id).filter((id) => Boolean(id))),
  ];

  const [restaurantsResult, dishesResult] = await Promise.all([
    restaurantIds.length > 0
      ? admin.from("restaurants").select("*").in("id", restaurantIds)
      : Promise.resolve({
          data: [] as Restaurant[],
          error: null as { message: string } | null,
        }),
    dishIds.length > 0
      ? admin.from("dishes").select("*").in("id", dishIds)
      : Promise.resolve({
          data: [] as Dish[],
          error: null as { message: string } | null,
        }),
  ]);

  if (restaurantsResult.error) {
    throw new Error(
      `Failed loading group order restaurants: ${restaurantsResult.error.message}`
    );
  }
  if (dishesResult.error) {
    throw new Error(`Failed loading group order dishes: ${dishesResult.error.message}`);
  }

  const restaurantMap = new Map<string, Restaurant>();
  for (const restaurant of (restaurantsResult.data ?? []) as Restaurant[]) {
    restaurantMap.set(restaurant.id, restaurant);
  }

  const dishMap = new Map<string, Dish>();
  for (const dish of (dishesResult.data ?? []) as Dish[]) {
    dishMap.set(dish.id, dish);
  }

  return orderedGroups.map((group) => {
    const groupId = group.id as string;
    const groupMembers = membersByGroup.get(groupId) ?? [];
    if (
      group.organizer_id !== userId &&
      !groupMembers.some((member) => member.user_id === userId)
    ) {
      throw new AppError(
        "FORBIDDEN",
        "You are not a member of this group order.",
        403
      );
    }

    const restaurantId =
      typeof group.restaurant_id === "string" ? group.restaurant_id : null;
    return buildGroupOrderView(
      group,
      groupMembers,
      restaurantId ? restaurantMap.get(restaurantId) ?? null : null,
      itemsByGroup.get(groupId) ?? [],
      dishMap
    );
  });
}

export async function addGroupOrderItem(
  groupOrderId: string,
  member: UserProfile,
  input: { dish_id: string; quantity: number }
): Promise<GroupOrderView> {
  if (!Number.isInteger(input.quantity) || input.quantity < 1 || input.quantity > 50) {
    throw new AppError("INVALID_QUANTITY", "Quantity must be an integer between 1 and 50.", 400);
  }

  const view = await getGroupOrderView(groupOrderId, member.id);
  if (view.status !== "OPEN") {
    throw new AppError("GROUP_CLOSED", "Group order is not open for modifications.", 400);
  }

  const dish = await getDishById(input.dish_id);
  if (!dish.is_available) {
    throw new AppError("DISH_UNAVAILABLE", `Dish "${dish.name}" is unavailable.`, 400);
  }

  const admin = getSupabaseAdmin();
  const { data: rest } = await admin
    .from("restaurants")
    .select("*")
    .eq("id", dish.restaurant_id)
    .maybeSingle();

  if (!rest || !rest.is_open) {
    throw new AppError("RESTAURANT_CLOSED", "Restaurant is closed.", 400);
  }

  if (view.restaurant && view.restaurant.id !== dish.restaurant_id) {
    throw new AppError(
      "DIFFERENT_RESTAURANT_IN_CART",
      `Group order is bound to ${view.restaurant.name}. All group items must come from the same restaurant.`,
      409
    );
  }

  // Enforce BOTH the adding member's diet AND the combined union of allergens across ALL members
  const dietRes = checkDishDiet(dish, member.diet);
  if (!dietRes.safe) {
    throw new AppError("DIET_VIOLATION", dietRes.reason ?? "Violates member diet.", 400);
  }

  const combinedAllergenRes = checkDishAllergens(dish, view.combined_allergens);
  if (!combinedAllergenRes.safe) {
    throw new AppError(
      "GROUP_ALLERGEN_VIOLATION",
      `Blocked by group safety: ${combinedAllergenRes.reason}`,
      400
    );
  }

  const { error: rpcError } = await admin.rpc("add_group_order_item_atomic", {
    p_group_order_id: groupOrderId,
    p_member_user_id: member.id,
    p_dish_id: dish.id,
    p_quantity: input.quantity,
  });

  if (rpcError) {
    const msg = rpcError.message || "";
    if (msg.includes("GROUP_ORDER_NOT_FOUND")) {
      throw new AppError("GROUP_NOT_FOUND", "Group order not found.", 404);
    }
    if (msg.includes("GROUP_CLOSED")) {
      throw new AppError("GROUP_CLOSED", "Group order is not open for modifications.", 400);
    }
    if (msg.includes("FORBIDDEN")) {
      throw new AppError("FORBIDDEN", "You are not a member of this group order.", 403);
    }
    if (msg.includes("DISH_NOT_FOUND")) {
      throw new AppError("DISH_NOT_FOUND", `Dish ${dish.id} was not found.`, 404);
    }
    if (msg.includes("DISH_UNAVAILABLE")) {
      throw new AppError("DISH_UNAVAILABLE", `Dish "${dish.name}" is unavailable.`, 400);
    }
    if (msg.includes("RESTAURANT_CLOSED")) {
      throw new AppError("RESTAURANT_CLOSED", "Restaurant is closed.", 400);
    }
    if (msg.includes("DIFFERENT_RESTAURANT_IN_CART")) {
      throw new AppError(
        "DIFFERENT_RESTAURANT_IN_CART",
        "All group items must come from the same restaurant.",
        409
      );
    }
    if (msg.includes("INVALID_QUANTITY")) {
      throw new AppError("INVALID_QUANTITY", "Quantity cannot exceed 50.", 400);
    }
    throw new AppError("GROUP_ITEM_ADD_FAILED", msg, 500);
  }

  return getGroupOrderView(groupOrderId, member.id);
}

export async function previewGroupOrder(
  groupOrderId: string,
  organizer: UserProfile
) {
  const view = await getGroupOrderView(groupOrderId, organizer.id);
  if (view.organizer_id !== organizer.id) {
    throw new AppError("GROUP_ORGANIZER_ONLY", "Only the group organizer can preview and place the group order.", 403);
  }
  if (!view.restaurant || view.items.length === 0) {
    throw new AppError("EMPTY_CART", "Group cart is empty.", 400);
  }
  if (!view.restaurant.is_open) {
    throw new AppError("RESTAURANT_CLOSED", "Restaurant is currently closed.", 400);
  }

  // Re-validate every item against combined group allergens & member diets
  const admin = getSupabaseAdmin();
  const memberDietMap = new Map(view.members.map((m) => [m.user_id, m.diet]));

  for (const item of view.items) {
    const dish = await getDishById(item.dish_id);
    const memberDiet = memberDietMap.get(item.member_user_id) ?? "veg";
    const dietCheck = checkDishDiet(dish, memberDiet);
    if (!dietCheck.safe) {
      throw new AppError("DIET_VIOLATION", dietCheck.reason ?? "Diet violation in group cart.", 400);
    }
    const allergenCheck = checkDishAllergens(dish, view.combined_allergens);
    if (!allergenCheck.safe) {
      throw new AppError("GROUP_ALLERGEN_VIOLATION", allergenCheck.reason ?? "Allergen violation in group cart.", 400);
    }
  }

  const budgetCheck = checkOrderBudget(view.total_paise, view.budget_paise, false);
  if (!budgetCheck.withinBudget) {
    throw new AppError("BUDGET_EXCEEDED", budgetCheck.reason ?? "Group budget exceeded.", 400);
  }

  const confirmationToken = generateConfirmationToken();
  const expiresAt = new Date(Date.now() + CONFIRMATION_TTL_MS).toISOString();
  const cartHash = computeCartHash({
    userId: organizer.id,
    restaurantId: view.restaurant.id,
    subtotalPaise: view.subtotal_paise,
    deliveryFeePaise: view.delivery_fee_paise,
    taxPaise: view.tax_paise,
    totalPaise: view.total_paise,
    items: view.items.map((i) => ({
      dish_id: `${i.member_user_id}:${i.dish_id}`,
      quantity: i.quantity,
      unit_price_paise: i.unit_price_paise,
    })),
  });

  const { error } = await admin.from("order_confirmations").insert({
    confirmation_token: confirmationToken,
    user_id: organizer.id,
    group_order_id: groupOrderId,
    restaurant_id: view.restaurant.id,
    cart_version: view.version,
    cart_hash: cartHash,
    subtotal_paise: view.subtotal_paise,
    delivery_fee_paise: view.delivery_fee_paise,
    tax_paise: view.tax_paise,
    total_paise: view.total_paise,
    eta_minutes: view.eta_minutes ?? 35,
    requires_high_value_ack: budgetCheck.requiresHighValueAck,
    expires_at: expiresAt,
  });

  if (error) {
    throw new Error(`Failed creating group confirmation: ${error.message}`);
  }

  return {
    confirmation_id: confirmationToken,
    expires_at: expiresAt,
    requires_high_value_ack: budgetCheck.requiresHighValueAck,
    group_order: view,
  };
}

export async function placeGroupOrder(
  groupOrderId: string,
  organizer: UserProfile,
  input: { confirmation_id: string; high_value_confirmed?: boolean }
) {
  const view = await getGroupOrderView(groupOrderId, organizer.id);
  if (view.organizer_id !== organizer.id) {
    throw new AppError("GROUP_ORGANIZER_ONLY", "Only the group organizer can place the group order.", 403);
  }
  if (!view.restaurant || view.items.length === 0) {
    throw new AppError("EMPTY_CART", "Group cart is empty.", 400);
  }

  const cartHash = computeCartHash({
    userId: organizer.id,
    restaurantId: view.restaurant.id,
    subtotalPaise: view.subtotal_paise,
    deliveryFeePaise: view.delivery_fee_paise,
    taxPaise: view.tax_paise,
    totalPaise: view.total_paise,
    items: view.items.map((i) => ({
      dish_id: `${i.member_user_id}:${i.dish_id}`,
      quantity: i.quantity,
      unit_price_paise: i.unit_price_paise,
    })),
  });

  const admin = getSupabaseAdmin();
  const { data, error } = await admin.rpc("place_group_order_atomic", {
    p_organizer_id: organizer.id,
    p_group_order_id: groupOrderId,
    p_confirmation_token: input.confirmation_id,
    p_cart_hash: cartHash,
    p_delivery_address: organizer.address?.trim() || `Central ${view.city}`,
    p_delivery_city: view.city,
    p_high_value_confirmed: Boolean(input.high_value_confirmed),
  });

  if (error) {
    throw new AppError("GROUP_ORDER_PLACE_FAILED", error.message, 400);
  }

  return data;
}
