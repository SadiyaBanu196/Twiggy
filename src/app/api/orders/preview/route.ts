import { requireAuth } from "@/lib/auth/session";
import { previewOrder } from "@/lib/commerce/order-service";
import { handleApiError, jsonOk } from "@/lib/utils/http";
import { previewOrderSchema } from "@/lib/validation/schemas";

export async function POST(req: Request) {
  try {
    const ctx = await requireAuth(req);
    const body = await req.json().catch(() => ({}));
    const parsed = previewOrderSchema.parse(body);
    const preview = await previewOrder(ctx.profile, parsed);
    return jsonOk(preview);
  } catch (err) {
    return handleApiError(err);
  }
}
