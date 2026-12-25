import { getSupabaseAdmin } from "@/lib/database/supabase";
import { AppError } from "@/lib/auth/session";
import {
  calculateDeliveryEta,
  resolveUserCoordinates,
} from "@/lib/commerce/eta-service";
import { checkDishAllergens } from "@/lib/safety/allergen-check";
import { checkDishDiet, getEffectiveDiet } from "@/lib/safety/diet-check";
import {
  sanitizeCatalogNameForModel,
  sanitizeCatalogTextForModel,
} from "@/lib/safety/injection-protection";
import type { DietType, Dish, Restaurant, UserProfile } from "@/types";

export interface MenuDishView {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: Dish["veg_type"];
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price_paise: number;
  price_rupees: number;
  prep_minutes: number;
  eta_minutes: number;
  rating: number;
  is_available: boolean;
  is_safe_for_user: boolean;
  safety_blocks: string[];
}

export async function getRestaurantMenu(
  restaurantId: string,
  userProfile?: Pick<UserProfile, "city" | "lat" | "lng" | "diet" | "allergens">,
  options?: { requestedDiet?: DietType; includeUnsafe?: boolean }
) {
  const admin = getSupabaseAdmin();
  const { data: restRow, error: restErr } = await admin
    .from("restaurants")
    .select("*")
    .eq("id", restaurantId)
    .maybeSingle();

  if (restErr) {
    throw new Error(`Failed loading restaurant: ${restErr.message}`);
  }
  if (!restRow) {
    throw new AppError("RESTAURANT_NOT_FOUND", `Restaurant ${restaurantId} was not found.`, 404);
  }

  const restaurant = restRow as Restaurant;
  const { data: dishRows, error: dishErr } = await admin
    .from("dishes")
    .select("*")
    .eq("restaurant_id", restaurantId)
    .order("id", { ascending: true });

  if (dishErr) {
    throw new Error(`Failed loading menu dishes: ${dishErr.message}`);
  }

  const effectiveDiet = getEffectiveDiet(
    userProfile?.diet ?? "nonveg",
    options?.requestedDiet
  );
  const restrictedAllergens = userProfile?.allergens ?? [];
  const userCoords = resolveUserCoordinates(
    userProfile?.city ?? restaurant.city,
    userProfile?.lat,
    userProfile?.lng
  );

  const dishes: MenuDishView[] = [];
  let filteredCount = 0;
  let dishInjectionDetected = false;

  for (const d of (dishRows ?? []) as Dish[]) {
    const blocks: string[] = [];
    if (!restaurant.is_open) {
      blocks.push("Restaurant is currently closed.");
    }
    if (!d.is_available) {
      blocks.push("Dish is currently unavailable.");
    }
    const dietRes = checkDishDiet(d, effectiveDiet);
    if (!dietRes.safe && dietRes.reason) {
      blocks.push(dietRes.reason);
    }
    const allergenRes = checkDishAllergens(d, restrictedAllergens);
    if (!allergenRes.safe && allergenRes.reason) {
      blocks.push(allergenRes.reason);
    }

    const isSafe = blocks.length === 0;
    if (!isSafe) filteredCount += 1;

    if (!isSafe && !options?.includeUnsafe) {
      continue;
    }

    const eta = calculateDeliveryEta(
      { lat: restaurant.lat, lng: restaurant.lng },
      userCoords,
      d.prep_minutes
    );
    const sanitizedDishName = sanitizeCatalogNameForModel(d.name);
    if (sanitizedDishName.injectionDetected) {
      dishInjectionDetected = true;
    }

    dishes.push({
      id: d.id,
      restaurant_id: d.restaurant_id,
      name: sanitizedDishName.safeText,
      veg_type: d.veg_type,
      jain_friendly: d.jain_friendly,
      spice_level: d.spice_level,
      allergens: d.allergens,
      price_paise: d.price_paise,
      price_rupees: Number((d.price_paise / 100).toFixed(2)),
      prep_minutes: d.prep_minutes,
      eta_minutes: eta.etaMinutes,
      rating: Number(d.rating),
      is_available: d.is_available,
      is_safe_for_user: isSafe,
      safety_blocks: blocks,
    });
  }

  const sanitizedRestName = sanitizeCatalogNameForModel(restaurant.name);
  const { safeText, injectionDetected } = sanitizeCatalogTextForModel(
    restaurant.description
  );
  const baseEta = calculateDeliveryEta(
    { lat: restaurant.lat, lng: restaurant.lng },
    userCoords,
    15
  );

  return {
    restaurant: {
      id: restaurant.id,
      name: sanitizedRestName.safeText,
      city: restaurant.city,
      cuisine: restaurant.cuisine,
      description: safeText,
      rating: Number(restaurant.rating),
      open_hours: restaurant.open_hours,
      is_open: restaurant.is_open,
      price_band: restaurant.price_band,
      distance_km: baseEta.distanceKm,
      travel_minutes: baseEta.travelMinutes,
      injection_flagged:
        injectionDetected ||
        sanitizedRestName.injectionDetected ||
        dishInjectionDetected,
    },
    effective_diet: effectiveDiet,
    filtered_unsafe_count: filteredCount,
    dishes,
  };
}

export async function getDishById(dishId: string): Promise<Dish> {
  const admin = getSupabaseAdmin();
  const { data, error } = await admin
    .from("dishes")
    .select("*")
    .eq("id", dishId)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed loading dish: ${error.message}`);
  }
  if (!data) {
    throw new AppError("DISH_NOT_FOUND", `Dish ${dishId} was not found.`, 404);
  }
  return data as Dish;
}
