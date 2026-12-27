import { authenticateRequest } from "@/lib/auth/session";
import { viewCart } from "@/lib/commerce/cart-service";
import { handleApiError, jsonOk } from "@/lib/utils/http";

export const dynamic = "force-dynamic";

/**
 * Single bootstrap endpoint for browser navigation state.
 * Avoids every page/Navbar independently calling /api/profile and /api/cart.
 */
export async function GET(req: Request) {
  try {
    const ctx = await authenticateRequest(req);
    if (!ctx) {
      return jsonOk({ profile: null, cart: null }, 401);
    }

    try {
      const cart = await viewCart(ctx.profile);
      return jsonOk({ profile: ctx.profile, cart });
    } catch (err) {
      // The profile is still valid even if the cart read failed. Return the
      // authenticated profile with a cart error so clients do not sign out.
      const cartError =
        err instanceof Error && err.message ? err.message : "Failed loading cart";
      return jsonOk({ profile: ctx.profile, cart: null, cartError });
    }
  } catch (err) {
    return handleApiError(err);
  }
}
