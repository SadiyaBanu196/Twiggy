import { getSupabaseAdmin } from "@/lib/database/supabase";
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

export interface SearchRestaurantsParams {
  query?: string;
  city?: string;
  cuisine?: string;
  diet?: DietType;
  jain_only?: boolean;
  max_price_rupees?: number;
  min_rating?: number;
  max_spice_level?: number;
  min_spice_level?: number;
  max_eta_minutes?: number;
  open_only?: boolean;
  limit?: number;
}

export interface SearchDishMatch {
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
}

export interface SearchRestaurantResult {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
  distance_km: number;
  travel_minutes: number;
  eta_minutes: number;
  matching_dishes: SearchDishMatch[];
  injection_flagged: boolean;
}

export interface SearchRestaurantsResponse {
  restaurants: SearchRestaurantResult[];
  effective_diet: DietType;
  excluded_allergens: string[];
  city_searched: string;
  search_status: "ok" | "no_restaurants_in_city" | "no_open_restaurants" | "no_safe_dishes";
}

export async function searchRestaurants(
  params: SearchRestaurantsParams,
  userProfile?: Pick<UserProfile, "city" | "lat" | "lng" | "diet" | "allergens">
): Promise<SearchRestaurantsResponse> {
  const admin = getSupabaseAdmin();
  const citySearched = params.city?.trim() || userProfile?.city || "Bengaluru";
  const effectiveDiet = getEffectiveDiet(
    userProfile?.diet ?? "veg",
    params.jain_only ? "jain" : params.diet
  );
  const excludedAllergens = userProfile?.allergens ?? [];
  const userCoords = resolveUserCoordinates(
    citySearched,
    userProfile?.lat,
    userProfile?.lng
  );

  // Query all restaurants in the city (without is_open filter) so we can
  // distinguish between no restaurants at all vs no open restaurants.
  let restQuery = admin
    .from("restaurants")
    .select("*")
    .ilike("city", citySearched);

  if (params.cuisine) {
    restQuery = restQuery.ilike("cuisine", `%${params.cuisine.trim()}%`);
  }
  if (typeof params.min_rating === "number") {
    restQuery = restQuery.gte("rating", params.min_rating);
  }

  const { data: restRows, error: restErr } = await restQuery.order("rating", {
    ascending: false,
  });

  if (restErr) {
    throw new Error(`Failed searching restaurants: ${restErr.message}`);
  }

  const allRestaurants = (restRows ?? []) as Restaurant[];

  // Distinguish: no restaurants in the requested city at all.
  if (allRestaurants.length === 0) {
    return {
      restaurants: [],
      effective_diet: effectiveDiet,
      excluded_allergens: excludedAllergens,
      city_searched: citySearched,
      search_status: "no_restaurants_in_city",
    };
  }

  // Apply open_only filter in code so we can distinguish from no-restaurants.
  const openRestaurants =
    params.open_only !== false
      ? allRestaurants.filter((r) => r.is_open)
      : allRestaurants;

  // Distinguish: restaurants exist but none are currently open.
  if (openRestaurants.length === 0) {
    return {
      restaurants: [],
      effective_diet: effectiveDiet,
      excluded_allergens: excludedAllergens,
      city_searched: citySearched,
      search_status: "no_open_restaurants",
    };
  }

  const restIds = openRestaurants.map((r) => r.id);
  const { data: dishRows, error: dishErr } = await admin
    .from("dishes")
    .select("*")
    .in("restaurant_id", restIds)
    .eq("is_available", true)
    .order("rating", { ascending: false });

  if (dishErr) {
    throw new Error(`Failed loading dishes for search: ${dishErr.message}`);
  }

  const dishesByRest = new Map<string, Dish[]>();
  for (const d of (dishRows ?? []) as Dish[]) {
    const arr = dishesByRest.get(d.restaurant_id) ?? [];
    arr.push(d);
    dishesByRest.set(d.restaurant_id, arr);
  }

  const queryTerm = params.query?.trim().toLowerCase() ?? "";
  const queryTokens = queryTerm
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !["food", "dish", "something", "good", "nice", "me", "the", "with", "under", "for"].includes(t));

  const maxPricePaise =
    typeof params.max_price_rupees === "number"
      ? Math.round(params.max_price_rupees * 100)
      : null;

  const results: SearchRestaurantResult[] = [];

  for (const rest of openRestaurants) {
    const baseEta = calculateDeliveryEta(
      { lat: rest.lat, lng: rest.lng },
      userCoords,
      15
    );
    const restDishes = dishesByRest.get(rest.id) ?? [];

    const restMatchesQuery =
      queryTokens.length === 0 ||
      queryTokens.some(
        (tok) =>
          rest.name.toLowerCase().includes(tok) ||
          rest.cuisine.toLowerCase().includes(tok)
      );

    // Filter dishes strictly through deterministic safety checks first
    const safeDishes: SearchDishMatch[] = [];
    let dishInjectionDetected = false;
    for (const dish of restDishes) {
      if (!checkDishDiet(dish, effectiveDiet).safe) continue;
      if (!checkDishAllergens(dish, excludedAllergens).safe) continue;

      if (maxPricePaise !== null && dish.price_paise > maxPricePaise) continue;
      if (
        typeof params.min_spice_level === "number" &&
        dish.spice_level < params.min_spice_level
      ) {
        continue;
      }
      if (
        typeof params.max_spice_level === "number" &&
        dish.spice_level > params.max_spice_level
      ) {
        continue;
      }

      const dishEta = calculateDeliveryEta(
        { lat: rest.lat, lng: rest.lng },
        userCoords,
        dish.prep_minutes
      );
      if (
        typeof params.max_eta_minutes === "number" &&
        dishEta.etaMinutes > params.max_eta_minutes
      ) {
        continue;
      }

      if (
        queryTokens.length > 0 &&
        !restMatchesQuery &&
        !queryTokens.some((tok) => dish.name.toLowerCase().includes(tok))
      ) {
        continue;
      }

      const sanitizedDishName = sanitizeCatalogNameForModel(dish.name);
      if (sanitizedDishName.injectionDetected) {
        dishInjectionDetected = true;
      }

      safeDishes.push({
        id: dish.id,
        restaurant_id: dish.restaurant_id,
        name: sanitizedDishName.safeText,
        veg_type: dish.veg_type,
        jain_friendly: dish.jain_friendly,
        spice_level: dish.spice_level,
        allergens: dish.allergens,
        price_paise: dish.price_paise,
        price_rupees: Number((dish.price_paise / 100).toFixed(2)),
        prep_minutes: dish.prep_minutes,
        eta_minutes: dishEta.etaMinutes,
        rating: Number(dish.rating),
      });
    }

    if (safeDishes.length === 0) continue;

    const minEta = Math.min(...safeDishes.map((d) => d.eta_minutes));
    const sanitizedRestName = sanitizeCatalogNameForModel(rest.name);
    const { safeText, injectionDetected } = sanitizeCatalogTextForModel(
      rest.description
    );

    results.push({
      id: rest.id,
      name: sanitizedRestName.safeText,
      city: rest.city,
      cuisine: rest.cuisine,
      description: safeText,
      rating: Number(rest.rating),
      open_hours: rest.open_hours,
      is_open: rest.is_open,
      price_band: rest.price_band,
      distance_km: baseEta.distanceKm,
      travel_minutes: baseEta.travelMinutes,
      eta_minutes: minEta,
      matching_dishes: safeDishes.slice(0, 6),
      injection_flagged:
        injectionDetected ||
        sanitizedRestName.injectionDetected ||
        dishInjectionDetected,
    });
  }

  // Distinguish: restaurants exist and are open, but no dishes pass safety filters.
  if (results.length === 0) {
    return {
      restaurants: [],
      effective_diet: effectiveDiet,
      excluded_allergens: excludedAllergens,
      city_searched: citySearched,
      search_status: "no_safe_dishes",
    };
  }

  // Sort by number of matching dishes & rating & ETA
  results.sort((a, b) => {
    if (b.rating !== a.rating) return b.rating - a.rating;
    return a.eta_minutes - b.eta_minutes;
  });

  const limit = params.limit ?? 10;
  return {
    restaurants: results.slice(0, limit),
    effective_diet: effectiveDiet,
    excluded_allergens: excludedAllergens,
    city_searched: citySearched,
    search_status: "ok",
  };
}
