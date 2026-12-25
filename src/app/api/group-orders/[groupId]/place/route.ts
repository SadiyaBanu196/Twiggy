import { requireAuth } from "@/lib/auth/session";
import { placeGroupOrder } from "@/lib/group-orders/group-order-service";
import { handleApiError, jsonOk } from "@/lib/utils/http";
import { placeOrderSchema } from "@/lib/validation/schemas";

export async function POST(
  req: Request,
  context: { params: Promise<{ groupId: string }> }
) {
  try {
    const ctx = await requireAuth(req);
    const { groupId } = await context.params;
    const body = await req.json();
    const parsed = placeOrderSchema.parse(body);
    const result = await placeGroupOrder(groupId, ctx.profile, parsed);
    return jsonOk({ order: result }, 201);
  } catch (err) {
    return handleApiError(err);
  }
}
