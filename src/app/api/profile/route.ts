import {
  generateApiToken,
  hashApiToken,
  requireAuth,
} from "@/lib/auth/session";
import { getSupabaseAdmin } from "@/lib/database/supabase";
import { resolveUserCoordinates } from "@/lib/commerce/eta-service";
import { normalizeAllergenList } from "@/lib/safety/allergen-check";
import { handleApiError, jsonOk } from "@/lib/utils/http";
import { profileUpdateSchema } from "@/lib/validation/schemas";

export async function GET(req: Request) {
  try {
    const ctx = await requireAuth(req);
    return jsonOk({ profile: ctx.profile });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: Request) {
  try {
    const ctx = await requireAuth(req);
    const body = await req.json();
    const parsed = profileUpdateSchema.parse(body);

    const updates: Record<string, unknown> = {};
    if (parsed.name !== undefined) updates.name = parsed.name;
    if (parsed.address !== undefined) updates.address = parsed.address;
    if (parsed.city !== undefined) {
      updates.city = parsed.city;
      const coords = resolveUserCoordinates(parsed.city);
      updates.lat = coords.lat;
      updates.lng = coords.lng;
    }
    if (parsed.diet !== undefined) updates.diet = parsed.diet;
    if (parsed.allergens !== undefined) {
      updates.allergens = normalizeAllergenList(parsed.allergens);
    }
    if (parsed.default_budget_rupees !== undefined) {
      updates.default_budget_paise = Math.round(parsed.default_budget_rupees * 100);
    }

    const admin = getSupabaseAdmin();
    const { data: profile, error } = await admin
      .from("profiles")
      .update(updates)
      .eq("id", ctx.userId)
      .select("*")
      .single();

    if (error) throw new Error(`Failed updating profile: ${error.message}`);
    return jsonOk({ profile });
  } catch (err) {
    return handleApiError(err);
  }
}

/**
 * Generates a personal MCP Bearer token for the authenticated user
 * (useful for Claude Desktop, Cursor, or MCP Inspector).
 */
export async function POST(req: Request) {
  try {
    const ctx = await requireAuth(req);
    const admin = getSupabaseAdmin();
    const token = generateApiToken();
    const tokenHash = hashApiToken(token);
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

    const { error } = await admin.from("api_tokens").insert({
      user_id: ctx.userId,
      token_hash: tokenHash,
      label: "mcp-personal",
      expires_at: expiresAt,
    });

    if (error) throw new Error(`Failed generating token: ${error.message}`);
    return jsonOk({ token, expires_at: expiresAt }, 201);
  } catch (err) {
    return handleApiError(err);
  }
}
