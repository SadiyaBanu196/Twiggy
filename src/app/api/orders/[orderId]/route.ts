import { requireAuth } from "@/lib/auth/session";
import { cancelOrder, getOrderById } from "@/lib/commerce/order-service";
import { handleApiError, jsonOk } from "@/lib/utils/http";

export async function GET(
  req: Request,
  context: { params: Promise<{ orderId: string }> }
) {
  try {
    const ctx = await requireAuth(req);
    const { orderId } = await context.params;
    const order = await getOrderById(ctx.userId, orderId);
    return jsonOk({ order });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ orderId: string }> }
) {
  try {
    const ctx = await requireAuth(req);
    const { orderId } = await context.params;
    const body = await req.json().catch(() => ({}));
    const reason =
      typeof body?.reason === "string" ? body.reason : undefined;
    const order = await cancelOrder(ctx.userId, orderId, reason);
    return jsonOk({ order });
  } catch (err) {
    return handleApiError(err);
  }
}
