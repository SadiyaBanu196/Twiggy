import { resolveUserCoordinates } from "@/lib/commerce/eta-service";
import { searchRestaurants } from "@/lib/commerce/restaurant-service";
import type { UserProfile } from "@/types";

export interface WeatherContext {
  source: "open-meteo" | "time-fallback";
  city: string;
  time_of_day: "breakfast" | "lunch" | "evening_snack" | "dinner" | "late_night";
  temperature_c: number | null;
  precipitation_mm: number | null;
  condition: "rainy" | "hot" | "cool" | "pleasant";
  headline: string;
}

export function resolveTimeOfDay(date = new Date()): WeatherContext["time_of_day"] {
  // Compute IST hour (UTC+5:30)
  const istMinutes = (date.getUTCHours() * 60 + date.getUTCMinutes() + 330) % (24 * 60);
  const hour = Math.floor(istMinutes / 60);
  if (hour >= 6 && hour < 11) return "breakfast";
  if (hour >= 11 && hour < 16) return "lunch";
  if (hour >= 16 && hour < 19) return "evening_snack";
  if (hour >= 19 && hour < 23) return "dinner";
  return "late_night";
}

function classifyWeather(tempC: number | null, precipMm: number | null, code: number | null): WeatherContext["condition"] {
  if ((precipMm !== null && precipMm > 0.2) || (code !== null && code >= 51)) {
    return "rainy";
  }
  if (tempC !== null && tempC >= 32) return "hot";
  if (tempC !== null && tempC <= 20) return "cool";
  return "pleasant";
}

/**
 * Fetches live weather from Open-Meteo (zero-cost, no API key required)
 * with strict timeout and graceful fallback to time-of-day recommendations.
 */
export async function getWeatherAndTimeSuggestions(profile: UserProfile) {
  const coords = resolveUserCoordinates(profile.city, profile.lat, profile.lng);
  const timeOfDay = resolveTimeOfDay();

  let source: WeatherContext["source"] = "time-fallback";
  let tempC: number | null = null;
  let precipMm: number | null = null;
  let weatherCode: number | null = null;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${coords.lat}&longitude=${coords.lng}&current=temperature_2m,precipitation,weather_code`;
    const res = await fetch(url, { signal: controller.signal, next: { revalidate: 900 } });
    clearTimeout(timer);

    if (res.ok) {
      const json = (await res.json()) as {
        current?: { temperature_2m?: number; precipitation?: number; weather_code?: number };
      };
      if (json.current) {
        tempC = typeof json.current.temperature_2m === "number" ? json.current.temperature_2m : null;
        precipMm = typeof json.current.precipitation === "number" ? json.current.precipitation : null;
        weatherCode = typeof json.current.weather_code === "number" ? json.current.weather_code : null;
        source = "open-meteo";
      }
    }
  } catch {
    // Graceful fallback when Open-Meteo is unreachable or timed out
  }

  const condition = classifyWeather(tempC, precipMm, weatherCode);

  let suggestedCuisine: string | undefined;
  let minSpice: number | undefined;
  let headline = "";

  if (condition === "rainy") {
    suggestedCuisine = "Street Food";
    minSpice = 2;
    headline = `Rainy weather in ${profile.city}${tempC !== null ? ` (${tempC}°C)` : ""}? Warm, comforting dishes filtered safely for your profile.`;
  } else if (condition === "hot") {
    suggestedCuisine = "Healthy";
    headline = `Warm ${tempC !== null ? `${tempC}°C ` : ""}day in ${profile.city} — light & refreshing picks safe for your diet.`;
  } else if (timeOfDay === "breakfast") {
    suggestedCuisine = "South Indian";
    headline = `Good morning in ${profile.city}! Fresh breakfast favourites under your safety preferences.`;
  } else if (timeOfDay === "evening_snack") {
    suggestedCuisine = "Street Food";
    headline = `Evening snack cravings in ${profile.city}? Here are safe, quick-delivery picks.`;
  } else {
    headline = `Top ${timeOfDay.replace("_", " ")} picks in ${profile.city} matched to your diet & allergy rules.`;
  }

  // Always pass through deterministic searchRestaurants so diet, allergens, budget & open_only are enforced!
  const searchRes = await searchRestaurants(
    {
      city: profile.city,
      cuisine: suggestedCuisine,
      min_spice_level: minSpice,
      max_price_rupees:
        profile.default_budget_paise > 0
          ? Math.floor(profile.default_budget_paise / 100)
          : undefined,
      open_only: true,
      limit: 4,
    },
    profile
  );

  // If specific cuisine yielded 0 safe results, fall back to general safe search in city
  const finalRestaurants =
    searchRes.restaurants.length > 0
      ? searchRes.restaurants
      : (
          await searchRestaurants(
            {
              city: profile.city,
              open_only: true,
              limit: 4,
            },
            profile
          )
        ).restaurants;

  return {
    context: {
      source,
      city: profile.city,
      time_of_day: timeOfDay,
      temperature_c: tempC,
      precipitation_mm: precipMm,
      condition,
      headline,
    } satisfies WeatherContext,
    restaurants: finalRestaurants,
  };
}
