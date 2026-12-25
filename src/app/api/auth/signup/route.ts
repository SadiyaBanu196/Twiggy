import {
  AppError,
} from "@/lib/auth/session";
import {
  createSupabaseServerClient,
  getSupabaseAdmin,
} from "@/lib/database/supabase";
import { resolveUserCoordinates } from "@/lib/commerce/eta-service";
import { normalizeAllergenList } from "@/lib/safety/allergen-check";
import { handleApiError, jsonOk } from "@/lib/utils/http";
import { signupSchema } from "@/lib/validation/schemas";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = signupSchema.parse(body);
    const admin = getSupabaseAdmin();

    const { data: created, error: createErr } = await admin.auth.admin.createUser({
      email: parsed.email.toLowerCase(),
      password: parsed.password,
      email_confirm: true,
      user_metadata: { name: parsed.name },
    });

    if (createErr || !created.user) {
      const status = createErr?.message?.toLowerCase().includes("already") ? 409 : 400;
      throw new AppError("SIGNUP_FAILED", createErr?.message ?? "Failed to create account.", status);
    }

    const userId = created.user.id;
    const coords = resolveUserCoordinates(parsed.city);
    const { error: profileErr } = await admin.from("profiles").insert({
      id: userId,
      name: parsed.name,
      email: parsed.email.toLowerCase(),
      address: parsed.address || `Central ${parsed.city}`,
      city: parsed.city,
      lat: coords.lat,
      lng: coords.lng,
      diet: parsed.diet,
      allergens: normalizeAllergenList(parsed.allergens),
      default_budget_paise: Math.round(parsed.default_budget_rupees * 100),
      is_eval_user: false,
    });

    if (profileErr) {
      await admin.auth.admin.deleteUser(userId);
      throw new AppError("PROFILE_CREATE_FAILED", profileErr.message, 500);
    }

    // Sign in via SSR client so session cookies are set immediately
    const supabase = await createSupabaseServerClient();
    const { error: signInErr } = await supabase.auth.signInWithPassword({
      email: parsed.email.toLowerCase(),
      password: parsed.password,
    });

    if (signInErr) {
      throw new AppError("SESSION_FAILED", signInErr.message, 500);
    }

    const { data: profile } = await admin
      .from("profiles")
      .select("*")
      .eq("id", userId)
      .single();

    return jsonOk({ user: profile }, 201);
  } catch (err) {
    return handleApiError(err);
  }
}
