export interface RestaurantFilters {
  city: string;
  cuisine: string;
  query: string;
  maxPrice: string;
  maxEta: string;
  jainOnly: boolean;
}

export const RESTAURANT_FILTERS_STORAGE_KEY = "twiggy:restaurant-filters:v1";

export interface RestaurantFilterStorage {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
}

export function createDefaultRestaurantFilters(
  fallbackCity = "Bengaluru"
): RestaurantFilters {
  return {
    city: fallbackCity.trim() || "Bengaluru",
    cuisine: "",
    query: "",
    maxPrice: "",
    maxEta: "",
    jainOnly: false,
  };
}

function readString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

export function sanitizeRestaurantFilters(
  raw: unknown,
  fallbackCity = "Bengaluru"
): RestaurantFilters {
  const defaults = createDefaultRestaurantFilters(fallbackCity);
  if (!raw || typeof raw !== "object") return defaults;

  const value = raw as Record<string, unknown>;
  const city = readString(value.city).trim();
  return {
    city: city || defaults.city,
    cuisine: readString(value.cuisine),
    query: readString(value.query),
    maxPrice: readString(value.maxPrice),
    maxEta: readString(value.maxEta),
    jainOnly: value.jainOnly === true,
  };
}

export function parseRestaurantFilters(
  json: string | null | undefined,
  fallbackCity = "Bengaluru"
): RestaurantFilters {
  if (!json) return createDefaultRestaurantFilters(fallbackCity);
  try {
    return sanitizeRestaurantFilters(JSON.parse(json), fallbackCity);
  } catch {
    return createDefaultRestaurantFilters(fallbackCity);
  }
}

export function readRestaurantFilters(
  storage: Pick<RestaurantFilterStorage, "getItem"> | null | undefined,
  fallbackCity = "Bengaluru"
): RestaurantFilters {
  if (!storage) return createDefaultRestaurantFilters(fallbackCity);
  try {
    return parseRestaurantFilters(
      storage.getItem(RESTAURANT_FILTERS_STORAGE_KEY),
      fallbackCity
    );
  } catch {
    return createDefaultRestaurantFilters(fallbackCity);
  }
}

export function saveRestaurantFilters(
  storage: Pick<RestaurantFilterStorage, "setItem"> | null | undefined,
  filters: RestaurantFilters
): void {
  if (!storage) return;
  try {
    storage.setItem(RESTAURANT_FILTERS_STORAGE_KEY, JSON.stringify(filters));
  } catch {
    // Storage can be unavailable in restricted/private browsing contexts.
  }
}

export function readStoredRestaurantFilters(
  fallbackCity = "Bengaluru"
): RestaurantFilters {
  if (typeof window === "undefined") {
    return createDefaultRestaurantFilters(fallbackCity);
  }
  try {
    return readRestaurantFilters(window.sessionStorage, fallbackCity);
  } catch {
    return createDefaultRestaurantFilters(fallbackCity);
  }
}

export function persistRestaurantFilters(filters: RestaurantFilters): void {
  if (typeof window === "undefined") return;
  try {
    saveRestaurantFilters(window.sessionStorage, filters);
  } catch {
    // Storage can be unavailable in restricted/private browsing contexts.
  }
}

export function buildRestaurantSearchParams(
  filters: RestaurantFilters,
  limit = 12
): URLSearchParams {
  const sp = new URLSearchParams();
  sp.set("city", filters.city);
  if (filters.cuisine) sp.set("cuisine", filters.cuisine);
  if (filters.query.trim()) sp.set("query", filters.query.trim());
  if (filters.maxPrice) sp.set("max_price_rupees", filters.maxPrice);
  if (filters.maxEta) sp.set("max_eta_minutes", filters.maxEta);
  if (filters.jainOnly) sp.set("jain_only", "true");
  sp.set("limit", String(limit));
  return sp;
}
