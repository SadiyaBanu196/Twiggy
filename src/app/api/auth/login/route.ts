import { AppError } from "@/lib/auth/session";
import {
  createSupabaseServerClient,
  getSupabaseAdmin,
} from "@/lib/database/supabase";
import { handleApiError, jsonOk } from "@/lib/utils/http";
import { loginSchema } from "@/lib/validation/schemas";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = loginSchema.parse(body);

    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.auth.signInWithPassword({
      email: parsed.email.toLowerCase(),
      password: parsed.password,
    });

    if (error || !data.user) {
      throw new AppError("INVALID_CREDENTIALS", "Invalid email or password.", 401);
    }

    const admin = getSupabaseAdmin();
    const { data: profile } = await admin
      .from("profiles")
      .select("*")
      .eq("id", data.user.id)
      .maybeSingle();

    return jsonOk({ user: profile });
  } catch (err) {
    return handleApiError(err);
  }
}
