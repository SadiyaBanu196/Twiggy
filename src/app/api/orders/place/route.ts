import { requireAuth } from "@/lib/auth/session";
import { placeOrder } from "@/lib/commerce/order-service";
import { handleApiError, jsonOk } from "@/lib/utils/http";
import { placeOrderSchema } from "@/lib/validation/schemas";

export async function POST(req: Request) {
  try {
    const ctx = await requireAuth(req);
    const body = await req.json();
    const parsed = placeOrderSchema.parse(body);
    const order = await placeOrder(ctx.profile, parsed);
    return jsonOk({ order }, 201);
  } catch (err) {
    return handleApiError(err);
  }
}
