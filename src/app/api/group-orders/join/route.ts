import { z } from "zod";
import { requireAuth } from "@/lib/auth/session";
import { joinGroupOrderByInvite } from "@/lib/group-orders/group-order-service";
import { handleApiError, jsonOk } from "@/lib/utils/http";

const joinSchema = z.object({
  invite_code: z.string().trim().min(1),
});

export async function POST(req: Request) {
  try {
    const ctx = await requireAuth(req);
    const body = await req.json();
    const parsed = joinSchema.parse(body);
    const group = await joinGroupOrderByInvite(ctx.profile, parsed.invite_code);
    return jsonOk({ group_order: group });
  } catch (err) {
    return handleApiError(err);
  }
}
