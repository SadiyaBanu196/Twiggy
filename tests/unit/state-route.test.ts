import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CartView, UserProfile } from "@/types";

const mocks = vi.hoisted(() => ({
  authenticateRequest: vi.fn(),
  viewCart: vi.fn(),
}));

vi.mock("@/lib/auth/session", () => {
  class AppError extends Error {
    code: string;
    statusCode: number;
    constructor(code: string, message: string, statusCode = 400) {
      super(message);
      this.name = "AppError";
      this.code = code;
      this.statusCode = statusCode;
    }
  }

  return {
    AppError,
    authenticateRequest: mocks.authenticateRequest,
  };
});

vi.mock("@/lib/commerce/cart-service", () => ({
  viewCart: mocks.viewCart,
}));

import { GET } from "@/app/api/state/route";

const PROFILE: UserProfile = {
  id: "user-1",
  name: "Asha",
  email: "asha@example.com",
  address: "1 Main St",
  city: "Bengaluru",
  lat: 12.96801,
  lng: 77.5871,
  diet: "veg",
  allergens: [],
  default_budget_paise: 50000,
  is_eval_user: false,
  created_at: "2026-01-01T00:00:00.000Z",
  updated_at: "2026-01-01T00:00:00.000Z",
};

function makeCart(): CartView {
  return {
    id: "cart-1",
    user_id: "user-1",
    restaurant: null,
    version: 1,
    items: [],
    subtotal_paise: 0,
    delivery_fee_paise: 0,
    tax_paise: 0,
    total_paise: 0,
    eta_minutes: null,
    distance_km: null,
  };
}

function makeRequest() {
  return new Request("http://localhost/api/state");
}

describe("GET /api/state", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("keeps the existing successful response shape unchanged", async () => {
    const cart = makeCart();
    mocks.authenticateRequest.mockResolvedValue({
      userId: PROFILE.id,
      profile: PROFILE,
      authMethod: "session_cookie",
    });
    mocks.viewCart.mockResolvedValue(cart);

    const response = await GET(makeRequest());

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ profile: PROFILE, cart });
    expect(mocks.viewCart).toHaveBeenCalledWith(PROFILE);
  });

  it("returns the authenticated profile with a cart error when viewCart fails", async () => {
    mocks.authenticateRequest.mockResolvedValue({
      userId: PROFILE.id,
      profile: PROFILE,
      authMethod: "session_cookie",
    });
    mocks.viewCart.mockRejectedValue(
      new Error("Cart restaurant no longer exists.")
    );

    const response = await GET(makeRequest());

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      profile: PROFILE,
      cart: null,
      cartError: "Cart restaurant no longer exists.",
    });
    expect(mocks.authenticateRequest).toHaveBeenCalledTimes(1);
  });

  it("returns 401 for authentication failures without loading a cart", async () => {
    mocks.authenticateRequest.mockResolvedValue(null);

    const response = await GET(makeRequest());

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ profile: null, cart: null });
    expect(mocks.viewCart).not.toHaveBeenCalled();
  });

  it("does not misclassify authentication backend errors as cart errors", async () => {
    mocks.authenticateRequest.mockRejectedValue(
      new Error("Profile lookup unavailable")
    );

    const response = await GET(makeRequest());

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({
      error: "INTERNAL_ERROR",
      message: "Profile lookup unavailable",
    });
    expect(mocks.viewCart).not.toHaveBeenCalled();
  });
});
