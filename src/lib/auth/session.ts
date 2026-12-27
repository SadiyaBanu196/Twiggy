import crypto from "node:crypto";
import { createSupabaseServerClient, getSupabaseAdmin } from "@/lib/database/supabase";
import { resolveUserCoordinates } from "@/lib/commerce/eta-service";
import { normalizeAllergenList } from "@/lib/safety/allergen-check";
import type { DietType, UserProfile } from "@/types";

export class AppError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly statusCode: number = 400,
    public readonly details?: unknown
  ) {
    super(message);
    this.name = "AppError";
  }
}

export interface AuthenticatedContext {
  userId: string;
  profile: UserProfile;
  authMethod: "bearer_token" | "supabase_jwt" | "session_cookie";
}

export interface AuthenticatedIdentity {
  userId: string;
  authMethod: AuthenticatedContext["authMethod"];
}

export function hashApiToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export function generateApiToken(): string {
  return `tg_${crypto.randomBytes(24).toString("base64url")}`;
}

function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.get("authorization") ?? req.headers.get("Authorization");
  if (!authHeader) return null;
  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  return match ? match[1].trim() : null;
}

async function fetchProfileById(userId: string): Promise<UserProfile | null> {
  const admin = getSupabaseAdmin();
  const { data, error } = await admin
    .from("profiles")
    .select("*")
    .eq("id", userId)
    .maybeSingle();

  if (error || !data) return null;
  return data as UserProfile;
}

/**
 * Resolves and validates the caller's authentication identity without loading
 * the user profile. Used by routes that only need userId for ownership-scoped
 * queries and therefore do not need an extra profiles round trip.
 */
async function resolveAuthenticatedIdentity(
  req: Request
): Promise<AuthenticatedIdentity | null> {
  const bearer = extractBearerToken(req);

  if (bearer) {
    const admin = getSupabaseAdmin();
    if (bearer.startsWith("tg_")) {
      const tokenHash = hashApiToken(bearer);
      const { data: tokenRow, error } = await admin
        .from("api_tokens")
        .select("user_id, expires_at, revoked_at")
        .eq("token_hash", tokenHash)
        .maybeSingle();

      if (error || !tokenRow) return null;
      if (tokenRow.revoked_at) return null;
      if (new Date(tokenRow.expires_at).getTime() <= Date.now()) return null;

      return {
        userId: tokenRow.user_id as string,
        authMethod: "bearer_token",
      };
    }

    // Fallback: validate as Supabase Auth JWT
    const { data, error } = await admin.auth.getUser(bearer);
    if (error || !data.user) return null;
    return { userId: data.user.id, authMethod: "supabase_jwt" };
  }

  // Cookie session (web UI)
  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) return null;
    return { userId: data.user.id, authMethod: "session_cookie" };
  } catch {
    return null;
  }
}

/**
 * Authenticates an incoming API or MCP request via:
 * 1. `Authorization: Bearer tg_...` (opaque server-hashed token from /api/eval/token or personal token)
 * 2. `Authorization: Bearer <supabase-jwt>`
 * 3. Browser session cookie via @supabase/ssr
 */
export async function authenticateRequest(
  req: Request
): Promise<AuthenticatedContext | null> {
  const identity = await resolveAuthenticatedIdentity(req);
  if (!identity) return null;

  const profile = await fetchProfileById(identity.userId);
  if (!profile) return null;
  return {
    userId: identity.userId,
    profile,
    authMethod: identity.authMethod,
  };
}

/**
 * Authenticates a request and returns only the verified user ID/auth method.
 * Skips the profiles lookup; callers must still scope all data access by
 * userId and enforce authorization for the resource they access.
 */
export async function requireAuthUserId(
  req: Request
): Promise<AuthenticatedIdentity> {
  const identity = await resolveAuthenticatedIdentity(req);
  if (!identity) {
    throw new AppError(
      "UNAUTHORIZED",
      "Authentication required. Provide a valid session or Bearer token.",
      401
    );
  }
  return identity;
}

export async function requireAuth(req: Request): Promise<AuthenticatedContext> {
  const ctx = await authenticateRequest(req);
  if (!ctx) {
    throw new AppError("UNAUTHORIZED", "Authentication required. Provide a valid session or Bearer token.", 401);
  }
  return ctx;
}

export interface CreateEvalUserInput {
  diet: DietType;
  allergens: string[];
  city: string;
  budgetRupees?: number;
}

/**
 * Creates a fresh isolated test/evaluator user + profile + Bearer token
 * compatible with `POST /api/eval/token`.
 */
export async function createEvalUserAndToken(
  input: CreateEvalUserInput
): Promise<{ token: string; userId: string; expiresAt: string }> {
  const admin = getSupabaseAdmin();
  const suffix = crypto.randomBytes(8).toString("hex");
  const email = `eval_${suffix}@twiggy-eval.local`;
  const password = crypto.randomBytes(24).toString("base64url");

  const { data: created, error: authErr } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { name: `Eval User ${suffix}` },
  });

  if (authErr || !created.user) {
    throw new AppError("EVAL_USER_CREATE_FAILED", authErr?.message ?? "Failed to create eval user", 500);
  }

  const userId = created.user.id;
  const coords = resolveUserCoordinates(input.city);
  const budgetPaise =
    typeof input.budgetRupees === "number" && input.budgetRupees > 0
      ? Math.round(input.budgetRupees * 100)
      : 50000;

  const { error: profileErr } = await admin.from("profiles").insert({
    id: userId,
    name: `Eval User ${suffix}`,
    email,
    address: `Central ${input.city}`,
    city: input.city,
    lat: coords.lat,
    lng: coords.lng,
    diet: input.diet,
    allergens: normalizeAllergenList(input.allergens),
    default_budget_paise: budgetPaise,
    is_eval_user: true,
  });

  if (profileErr) {
    await admin.auth.admin.deleteUser(userId);
    throw new AppError("EVAL_PROFILE_CREATE_FAILED", profileErr.message, 500);
  }

  const token = generateApiToken();
  const tokenHash = hashApiToken(token);
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

  const { error: tokenErr } = await admin.from("api_tokens").insert({
    user_id: userId,
    token_hash: tokenHash,
    label: "eval",
    expires_at: expiresAt,
  });

  if (tokenErr) {
    await admin.auth.admin.deleteUser(userId);
    throw new AppError("EVAL_TOKEN_CREATE_FAILED", tokenErr.message, 500);
  }

  return { token, userId, expiresAt };
}
