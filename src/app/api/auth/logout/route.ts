import { createSupabaseServerClient } from "@/lib/database/supabase";
import { handleApiError, jsonOk } from "@/lib/utils/http";

export async function POST() {
  try {
    const supabase = await createSupabaseServerClient();
    await supabase.auth.signOut();
    return jsonOk({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
