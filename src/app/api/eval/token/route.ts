import { createEvalUserAndToken } from "@/lib/auth/session";
import { handleApiError, jsonOk } from "@/lib/utils/http";
import { evalTokenRequestSchema } from "@/lib/validation/schemas";

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const parsed = evalTokenRequestSchema.parse(body);

    const result = await createEvalUserAndToken({
      diet: parsed.diet,
      allergens: parsed.allergens,
      city: parsed.city,
      budgetRupees: parsed.budget,
    });

    return jsonOk(
      {
        token: result.token,
        expires_at: result.expiresAt,
      },
      201
    );
  } catch (err) {
    return handleApiError(err);
  }
}
