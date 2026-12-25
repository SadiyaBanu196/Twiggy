import { getSupabaseAdmin } from "@/lib/database/supabase";
import type { UserPreferenceMemory } from "@/types";

export async function getUserPreferences(
  userId: string
): Promise<UserPreferenceMemory> {
  const admin = getSupabaseAdmin();
  const { data, error } = await admin
    .from("user_preferences")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed loading preferences: ${error.message}`);
  }

  if (data) {
    return data as UserPreferenceMemory;
  }

  const { data: created, error: insErr } = await admin
    .from("user_preferences")
    .insert({ user_id: userId })
    .select("*")
    .single();

  if (insErr || !created) {
    throw new Error(`Failed initializing preferences: ${insErr?.message ?? "unknown"}`);
  }
  return created as UserPreferenceMemory;
}

export async function updateUserPreferences(
  userId: string,
  patch: {
    favorite_cuisines?: string[];
    favorite_restaurant_ids?: string[];
    frequent_dish_ids?: string[];
    preferred_spice_level?: number | null;
    notes?: string;
  }
): Promise<UserPreferenceMemory> {
  await getUserPreferences(userId);
  const admin = getSupabaseAdmin();

  const { data, error } = await admin
    .from("user_preferences")
    .update(patch)
    .eq("user_id", userId)
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(`Failed updating preferences: ${error?.message ?? "unknown"}`);
  }
  return data as UserPreferenceMemory;
}

export async function resetUserPreferences(userId: string): Promise<void> {
  const admin = getSupabaseAdmin();
  await admin.from("user_preferences").delete().eq("user_id", userId);
}

/**
 * Updates preference memory from actual placed orders in the database.
 * Never fabricates preferences that do not exist in order history.
 */
export async function recordOrderInPreferences(
  userId: string,
  orderInfo: {
    restaurantId: string;
    cuisine: string;
    items: Array<{ dishId: string; spiceLevel: number; quantity: number }>;
  }
): Promise<void> {
  const current = await getUserPreferences(userId);
  const admin = getSupabaseAdmin();

  const patterns = (current.order_patterns ?? {}) as {
    restaurant_counts?: Record<string, number>;
    cuisine_counts?: Record<string, number>;
    dish_counts?: Record<string, number>;
    spice_samples?: number[];
  };

  const restCounts = { ...(patterns.restaurant_counts ?? {}) };
  restCounts[orderInfo.restaurantId] = (restCounts[orderInfo.restaurantId] ?? 0) + 1;

  const cuisineCounts = { ...(patterns.cuisine_counts ?? {}) };
  cuisineCounts[orderInfo.cuisine] = (cuisineCounts[orderInfo.cuisine] ?? 0) + 1;

  const dishCounts = { ...(patterns.dish_counts ?? {}) };
  const spiceSamples = [...(patterns.spice_samples ?? [])];

  for (const item of orderInfo.items) {
    dishCounts[item.dishId] = (dishCounts[item.dishId] ?? 0) + item.quantity;
    spiceSamples.push(item.spiceLevel);
  }

  const trimmedSpice = spiceSamples.slice(-20);
  const avgSpice =
    trimmedSpice.length > 0
      ? Math.round(trimmedSpice.reduce((a, b) => a + b, 0) / trimmedSpice.length)
      : current.preferred_spice_level;

  const topRestaurants = Object.entries(restCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([id]) => id);

  const topCuisines = Object.entries(cuisineCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([c]) => c);

  const topDishes = Object.entries(dishCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([id]) => id);

  await admin
    .from("user_preferences")
    .update({
      favorite_restaurant_ids: topRestaurants,
      favorite_cuisines: topCuisines,
      frequent_dish_ids: topDishes,
      preferred_spice_level: avgSpice,
      order_patterns: {
        restaurant_counts: restCounts,
        cuisine_counts: cuisineCounts,
        dish_counts: dishCounts,
        spice_samples: trimmedSpice,
      },
    })
    .eq("user_id", userId);
}

/**
 * Resolves a user's "usual" order from actual past order history + preference memory.
 * Returns null if no real history exists (never fabricates history).
 */
export async function getUsualOrderSummary(userId: string) {
  const admin = getSupabaseAdmin();
  const prefs = await getUserPreferences(userId);

  const { data: recentOrders } = await admin
    .from("orders")
    .select("id, restaurant_id, status, placed_at, restaurants(name, cuisine)")
    .eq("user_id", userId)
    .neq("status", "CANCELLED")
    .order("placed_at", { ascending: false })
    .limit(5);

  if (!recentOrders || recentOrders.length === 0) {
    return {
      has_history: false,
      preferences: prefs,
      recent_orders: [],
    };
  }

  return {
    has_history: true,
    preferences: prefs,
    recent_orders: recentOrders,
  };
}
