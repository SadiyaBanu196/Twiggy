import { requireAuth } from "@/lib/auth/session";
import {
  getUsualOrderSummary,
  resetUserPreferences,
  updateUserPreferences,
} from "@/lib/preferences/preference-service";
import { handleApiError, jsonOk } from "@/lib/utils/http";
import { preferenceUpdateSchema } from "@/lib/validation/schemas";

export async function GET(req: Request) {
  try {
    const ctx = await requireAuth(req);
    const summary = await getUsualOrderSummary(ctx.userId);
    return jsonOk(summary);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: Request) {
  try {
    const ctx = await requireAuth(req);
    const body = await req.json();
    const parsed = preferenceUpdateSchema.parse(body);
    const preferences = await updateUserPreferences(ctx.userId, parsed);
    return jsonOk({ preferences });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(req: Request) {
  try {
    const ctx = await requireAuth(req);
    await resetUserPreferences(ctx.userId);
    const summary = await getUsualOrderSummary(ctx.userId);
    return jsonOk({ ok: true, ...summary });
  } catch (err) {
    return handleApiError(err);
  }
}
