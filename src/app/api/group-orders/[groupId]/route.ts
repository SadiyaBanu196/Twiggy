import { requireAuth } from "@/lib/auth/session";
import {
  addGroupOrderItem,
  getGroupOrderView,
} from "@/lib/group-orders/group-order-service";
import { handleApiError, jsonOk } from "@/lib/utils/http";
import { groupOrderAddItemSchema } from "@/lib/validation/schemas";

export async function GET(
  req: Request,
  context: { params: Promise<{ groupId: string }> }
) {
  try {
    const ctx = await requireAuth(req);
    const { groupId } = await context.params;
    const group = await getGroupOrderView(groupId, ctx.userId);
    return jsonOk({ group_order: group });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(
  req: Request,
  context: { params: Promise<{ groupId: string }> }
) {
  try {
    const ctx = await requireAuth(req);
    const { groupId } = await context.params;
    const body = await req.json();
    const parsed = groupOrderAddItemSchema.parse(body);
    const group = await addGroupOrderItem(groupId, ctx.profile, parsed);
    return jsonOk({ group_order: group });
  } catch (err) {
    return handleApiError(err);
  }
}
