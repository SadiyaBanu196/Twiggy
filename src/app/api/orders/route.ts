import { requireAuthUserId } from "@/lib/auth/session";
import { listUserOrders } from "@/lib/commerce/order-service";
import { handleApiError, jsonOk } from "@/lib/utils/http";

export async function GET(req: Request) {
  try {
    const ctx = await requireAuthUserId(req);
    const orders = await listUserOrders(ctx.userId);
    return jsonOk({ orders });
  } catch (err) {
    return handleApiError(err);
  }
}
