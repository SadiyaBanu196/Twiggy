import { getSupabaseAdmin } from "@/lib/database/supabase";
import { jsonOk } from "@/lib/utils/http";

export async function GET() {
  let dbOk = false;
  let restaurantCount = 0;
  let dishCount = 0;

  try {
    const admin = getSupabaseAdmin();
    const [{ count: rCount }, { count: dCount }] = await Promise.all([
      admin.from("restaurants").select("*", { count: "exact", head: true }),
      admin.from("dishes").select("*", { count: "exact", head: true }),
    ]);
    restaurantCount = rCount ?? 0;
    dishCount = dCount ?? 0;
    dbOk = true;
  } catch {
    dbOk = false;
  }

  return jsonOk({
    status: dbOk ? "ok" : "degraded",
    service: "twiggy-genie",
    database: dbOk ? "connected" : "unavailable",
    catalog: {
      restaurants: restaurantCount,
      dishes: dishCount,
    },
    ai: {
      primary_configured: Boolean(process.env.AI_API_KEY),
      fallback_configured: Boolean(process.env.AI_FALLBACK_API_KEY),
      primary_provider: process.env.AI_PROVIDER ?? "groq",
      fallback_provider: process.env.AI_FALLBACK_PROVIDER ?? "openrouter",
    },
    timestamp: new Date().toISOString(),
  });
}
