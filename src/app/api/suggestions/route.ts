import { authenticateRequest } from "@/lib/auth/session";
import { getWeatherAndTimeSuggestions } from "@/lib/weather/weather-service";
import { handleApiError, jsonOk } from "@/lib/utils/http";
import type { UserProfile } from "@/types";

export async function GET(req: Request) {
  try {
    const authCtx = await authenticateRequest(req);
    const sp = new URL(req.url).searchParams;
    const city = sp.get("city")?.trim() || authCtx?.profile.city || "Bengaluru";

    const effectiveProfile: UserProfile = authCtx?.profile
      ? { ...authCtx.profile, city }
      : {
          id: "guest",
          name: "Guest",
          email: "guest@twiggy.local",
          address: `Central ${city}`,
          city,
          lat: null,
          lng: null,
          diet: "veg",
          allergens: [],
          default_budget_paise: 50000,
          is_eval_user: false,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };

    const suggestions = await getWeatherAndTimeSuggestions(effectiveProfile);
    return jsonOk(suggestions);
  } catch (err) {
    return handleApiError(err);
  }
}
