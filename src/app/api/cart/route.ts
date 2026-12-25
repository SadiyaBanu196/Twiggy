import { requireAuth } from "@/lib/auth/session";
import {
  addToCart,
  clearCart,
  updateCartItemQuantity,
  viewCart,
} from "@/lib/commerce/cart-service";
import { handleApiError, jsonOk } from "@/lib/utils/http";
import { addToCartSchema, updateCartItemSchema } from "@/lib/validation/schemas";

export async function GET(req: Request) {
  try {
    const ctx = await requireAuth(req);
    const cart = await viewCart(ctx.profile);
    return jsonOk({ cart });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: Request) {
  try {
    const ctx = await requireAuth(req);
    const body = await req.json();
    const parsed = addToCartSchema.parse(body);
    const cart = await addToCart(ctx.profile, parsed);
    return jsonOk({ cart });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: Request) {
  try {
    const ctx = await requireAuth(req);
    const body = await req.json();
    const parsed = updateCartItemSchema.parse(body);
    const cart = await updateCartItemQuantity(
      ctx.profile,
      parsed.dish_id,
      parsed.quantity
    );
    return jsonOk({ cart });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(req: Request) {
  try {
    const ctx = await requireAuth(req);
    const cart = await clearCart(ctx.profile);
    return jsonOk({ cart });
  } catch (err) {
    return handleApiError(err);
  }
}
