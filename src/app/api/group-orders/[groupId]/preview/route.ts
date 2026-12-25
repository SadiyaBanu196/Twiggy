import { requireAuth } from "@/lib/auth/session";
import { previewGroupOrder } from "@/lib/group-orders/group-order-service";
import { handleApiError, jsonOk } from "@/lib/utils/http";

export async function POST(
  req: Request,
  context: { params: Promise<{ groupId: string }> }
) {
  try {
    const ctx = await requireAuth(req);
    const { groupId } = await context.params;
    const preview = await previewGroupOrder(groupId, ctx.profile);
    return jsonOk(preview);
  } catch (err) {
    return handleApiError(err);
  }
}
