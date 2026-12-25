import { authenticateRequest } from "@/lib/auth/session";
import { getRestaurantMenu } from "@/lib/commerce/menu-service";
import { normalizeDiet } from "@/lib/safety/diet-check";
import { handleApiError, jsonOk } from "@/lib/utils/http";

export async function GET(
  req: Request,
  context: { params: Promise<{ restaurantId: string }> }
) {
  try {
    const authCtx = await authenticateRequest(req);
    const { restaurantId } = await context.params;
    const sp = new URL(req.url).searchParams;
    const includeUnsafe = sp.get("include_unsafe") === "true";
    const requestedDiet = normalizeDiet(sp.get("diet")) ?? undefined;

    const menu = await getRestaurantMenu(restaurantId, authCtx?.profile, {
      requestedDiet,
      includeUnsafe,
    });
    return jsonOk(menu);
  } catch (err) {
    return handleApiError(err);
  }
}
