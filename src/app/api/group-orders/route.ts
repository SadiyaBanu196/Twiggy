import { requireAuth, requireAuthUserId } from "@/lib/auth/session";
import {
  createGroupOrder,
  listUserGroupOrders,
} from "@/lib/group-orders/group-order-service";
import { handleApiError, jsonOk } from "@/lib/utils/http";
import { groupOrderCreateSchema } from "@/lib/validation/schemas";

export async function GET(req: Request) {
  try {
    const ctx = await requireAuthUserId(req);
    const groups = await listUserGroupOrders(ctx.userId);
    return jsonOk({ group_orders: groups });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: Request) {
  try {
    const ctx = await requireAuth(req);
    const body = await req.json().catch(() => ({}));
    const parsed = groupOrderCreateSchema.parse(body);
    const group = await createGroupOrder(ctx.profile, parsed);
    return jsonOk({ group_order: group }, 201);
  } catch (err) {
    return handleApiError(err);
  }
}
