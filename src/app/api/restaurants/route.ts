import { authenticateRequest } from "@/lib/auth/session";
import { searchRestaurants } from "@/lib/commerce/restaurant-service";
import { normalizeDiet } from "@/lib/safety/diet-check";
import { handleApiError, jsonOk } from "@/lib/utils/http";
import { searchRestaurantsSchema } from "@/lib/validation/schemas";

export async function GET(req: Request) {
  try {
    const authCtx = await authenticateRequest(req);
    const url = new URL(req.url);
    const sp = url.searchParams;

    const rawParams = {
      query: sp.get("query") ?? undefined,
      city: sp.get("city") ?? undefined,
      cuisine: sp.get("cuisine") ?? undefined,
      diet: normalizeDiet(sp.get("diet")) ?? undefined,
      jain_only: sp.get("jain_only") === "true" ? true : undefined,
      max_price_rupees: sp.get("max_price_rupees")
        ? Number(sp.get("max_price_rupees"))
        : undefined,
      min_rating: sp.get("min_rating")
        ? Number(sp.get("min_rating"))
        : undefined,
      max_spice_level: sp.get("max_spice_level")
        ? Number(sp.get("max_spice_level"))
        : undefined,
      min_spice_level: sp.get("min_spice_level")
        ? Number(sp.get("min_spice_level"))
        : undefined,
      max_eta_minutes: sp.get("max_eta_minutes")
        ? Number(sp.get("max_eta_minutes"))
        : undefined,
      open_only: sp.get("open_only") === "false" ? false : true,
      limit: sp.get("limit") ? Number(sp.get("limit")) : 10,
    };

    const parsed = searchRestaurantsSchema.parse(rawParams);
    const result = await searchRestaurants(parsed, authCtx?.profile);

    return jsonOk(result);
  } catch (err) {
    return handleApiError(err);
  }
}
