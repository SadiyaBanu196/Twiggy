import { beforeEach, describe, expect, it, vi } from "vitest";
import type { UserProfile } from "@/types";

const authMock = vi.hoisted(() => {
  const state = {
    profileQueries: 0,
    apiTokenQueries: 0,
    sessionUser: null as { id: string } | null,
    jwtUser: null as { id: string } | null,
    tokenRow: null as Record<string, unknown> | null,
    profiles: new Map<string, Record<string, unknown>>(),
  };

  const admin = {
    from(table: string) {
      const chain = {
        select() {
          return chain;
        },
        eq() {
          return chain;
        },
        async maybeSingle() {
          if (table === "profiles") {
            state.profileQueries += 1;
            const profile = state.profiles.get("user-1") ?? null;
            return { data: profile, error: null };
          }
          if (table === "api_tokens") {
            state.apiTokenQueries += 1;
            return { data: state.tokenRow, error: null };
          }
          return { data: null, error: null };
        },
      };
      return chain;
    },
    auth: {
      async getUser() {
        if (!state.jwtUser) {
          return { data: { user: null }, error: { message: "invalid jwt" } };
        }
        return { data: { user: state.jwtUser }, error: null };
      },
    },
  };

  return { state, admin };
});

vi.mock("@/lib/database/supabase", () => ({
  getSupabaseAdmin: () => authMock.admin,
  createSupabaseServerClient: async () => ({
    auth: {
      async getUser() {
        if (!authMock.state.sessionUser) {
          return { data: { user: null }, error: { message: "no session" } };
        }
        return { data: { user: authMock.state.sessionUser }, error: null };
      },
    },
  }),
}));

import {
  authenticateRequest,
  requireAuthUserId,
} from "@/lib/auth/session";

function makeProfile(id: string): UserProfile {
  return {
    id,
    name: "Asha",
    email: "asha@example.com",
    address: "Central Bengaluru",
    city: "Bengaluru",
    lat: 12.97,
    lng: 77.59,
    diet: "veg",
    allergens: [],
    default_budget_paise: 50000,
    is_eval_user: false,
    created_at: new Date(0).toISOString(),
    updated_at: new Date(0).toISOString(),
  };
}

describe("requireAuthUserId", () => {
  beforeEach(() => {
    authMock.state.profileQueries = 0;
    authMock.state.apiTokenQueries = 0;
    authMock.state.sessionUser = null;
    authMock.state.jwtUser = null;
    authMock.state.tokenRow = null;
    authMock.state.profiles = new Map([
      ["user-1", makeProfile("user-1") as unknown as Record<string, unknown>],
    ]);
  });

  it("resolves a cookie session without querying profiles", async () => {
    authMock.state.sessionUser = { id: "user-1" };
    const req = new Request("http://localhost/api/group-orders");

    const identity = await requireAuthUserId(req);

    expect(identity).toEqual({
      userId: "user-1",
      authMethod: "session_cookie",
    });
    expect(authMock.state.profileQueries).toBe(0);
  });

  it("preserves profile loading for authenticateRequest", async () => {
    authMock.state.sessionUser = { id: "user-1" };
    const req = new Request("http://localhost/api/group-orders");

    const ctx = await authenticateRequest(req);

    expect(ctx?.userId).toBe("user-1");
    expect(ctx?.profile.id).toBe("user-1");
    expect(ctx?.authMethod).toBe("session_cookie");
    expect(authMock.state.profileQueries).toBe(1);
  });

  it("validates opaque bearer tokens without querying profiles", async () => {
    authMock.state.tokenRow = {
      user_id: "token-user",
      expires_at: new Date(Date.now() + 60_000).toISOString(),
      revoked_at: null,
    };
    const req = new Request("http://localhost/api/group-orders", {
      headers: { Authorization: "Bearer tg_test-token" },
    });

    const identity = await requireAuthUserId(req);

    expect(identity).toEqual({
      userId: "token-user",
      authMethod: "bearer_token",
    });
    expect(authMock.state.apiTokenQueries).toBe(1);
    expect(authMock.state.profileQueries).toBe(0);
  });

  it("rejects revoked or expired bearer tokens like authenticateRequest", async () => {
    authMock.state.tokenRow = {
      user_id: "token-user",
      expires_at: new Date(Date.now() - 60_000).toISOString(),
      revoked_at: null,
    };
    const req = new Request("http://localhost/api/group-orders", {
      headers: { Authorization: "Bearer tg_expired" },
    });

    await expect(requireAuthUserId(req)).rejects.toMatchObject({
      code: "UNAUTHORIZED",
      statusCode: 401,
    });
    expect(await authenticateRequest(req)).toBeNull();
    expect(authMock.state.profileQueries).toBe(0);
  });

  it("rejects unauthenticated requests with 401", async () => {
    const req = new Request("http://localhost/api/group-orders");

    await expect(requireAuthUserId(req)).rejects.toMatchObject({
      code: "UNAUTHORIZED",
      statusCode: 401,
    });
    expect(await authenticateRequest(req)).toBeNull();
    expect(authMock.state.profileQueries).toBe(0);
  });
});
