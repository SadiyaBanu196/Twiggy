import { describe, expect, it } from "vitest";
import type { CartView, UserProfile } from "@/types";
import {
  applyAppStatePatch,
  applyCartUpdate,
  applyProfileUpdate,
  applyUnauthenticatedState,
  beginCartRefresh,
  beginStateRefresh,
  createInitialAppState,
  finishCartRefreshLoading,
  finishStateRefreshLoading,
  parseCartRefreshResponse,
  parseStateRefreshResponse,
  reconcileCartRefreshOutcome,
  reconcileStateRefreshOutcome,
} from "@/lib/state/state-sync";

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

function makeCart(overrides: Partial<CartView> = {}): CartView {
  return {
    id: "cart-1",
    user_id: "user-1",
    restaurant: {
      id: "r1",
      name: "Spice Route",
      city: "Bengaluru",
      cuisine: "South Indian",
      description: "Test restaurant",
      lat: 12.96801,
      lng: 77.5871,
      rating: 4.5,
      open_hours: "09:00-23:00",
      is_open: true,
      price_band: 2,
    },
    version: 7,
    items: [
      {
        id: "ci-1",
        dish_id: "d1",
        dish_name: "Masala Dosa",
        veg_type: "veg",
        jain_friendly: true,
        spice_level: 2,
        allergens: ["dairy"],
        quantity: 2,
        unit_price_paise: 5000,
        line_total_paise: 10000,
        prep_minutes: 15,
      },
    ],
    subtotal_paise: 10000,
    delivery_fee_paise: 2000,
    tax_paise: 500,
    total_paise: 12500,
    eta_minutes: 25,
    distance_km: 0,
    ...overrides,
  };
}

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("app state synchronization", () => {
  it("applies a successful state load unchanged", async () => {
    const cart = makeCart();
    const outcome = await parseStateRefreshResponse(
      jsonResponse({ profile: PROFILE, cart })
    );

    expect(outcome).toEqual({ kind: "success", profile: PROFILE, cart });

    const patch = reconcileStateRefreshOutcome({
      outcome,
      current: { profile: null, cart: null },
    });
    const next = finishStateRefreshLoading(
      applyAppStatePatch(beginStateRefresh(createInitialAppState()), patch),
      { profile: true, cart: true }
    );

    expect(next).toEqual({
      profile: PROFILE,
      cart,
      authLoading: false,
      cartLoading: false,
      authError: null,
      cartError: null,
    });
  });

  it("keeps a valid authenticated profile when cart loading fails", async () => {
    const existingCart = makeCart();
    const outcome = await parseStateRefreshResponse(
      jsonResponse({
        profile: PROFILE,
        cart: null,
        cartError: "Cart restaurant no longer exists.",
      })
    );

    expect(outcome).toEqual({
      kind: "cart_error",
      profile: PROFILE,
      cartError: "Cart restaurant no longer exists.",
    });

    const patch = reconcileStateRefreshOutcome({
      outcome,
      current: { profile: null, cart: null },
    });
    const next = finishStateRefreshLoading(
      applyAppStatePatch(beginStateRefresh(createInitialAppState()), patch),
      { profile: true, cart: true }
    );

    expect(next.profile).toEqual(PROFILE);
    expect(next.authError).toBeNull();
    expect(next.authLoading).toBe(false);
    expect(next.cart).toBeNull();
    expect(next.cartError).toBe("Cart restaurant no longer exists.");
    expect(next.cartLoading).toBe(false);

    // A later refresh failure keeps the already loaded cart visible while
    // still exposing a recoverable cart error.
    const retainedPatch = reconcileStateRefreshOutcome({
      outcome,
      current: { profile: PROFILE, cart: existingCart },
    });
    const retained = finishStateRefreshLoading(
      applyAppStatePatch(createInitialAppState(), retainedPatch),
      { profile: true, cart: true }
    );
    expect(retained.profile).toEqual(PROFILE);
    expect(retained.cart).toEqual(existingCart);
    expect(retained.authError).toBeNull();
    expect(retained.cartError).toBe("Cart restaurant no longer exists.");
  });

  it("preserves existing authenticated state on a transient /api/state failure", async () => {
    const existingCart = makeCart();
    let state = applyCartUpdate(
      applyProfileUpdate(createInitialAppState(), PROFILE),
      existingCart
    );
    state = beginStateRefresh(state);

    const outcome = await parseStateRefreshResponse(
      jsonResponse({ message: "Account state temporarily unavailable" }, 503)
    );
    expect(outcome).toEqual({
      kind: "error",
      message: "Account state temporarily unavailable",
    });

    const patch = reconcileStateRefreshOutcome({
      outcome,
      current: { profile: state.profile, cart: state.cart },
    });
    state = finishStateRefreshLoading(
      applyAppStatePatch(state, patch, { profile: true, cart: true }),
      { profile: true, cart: true }
    );

    expect(state.profile).toEqual(PROFILE);
    expect(state.cart).toEqual(existingCart);
    expect(state.authError).toBeNull();
    expect(state.cartError).toBe("Account state temporarily unavailable");
    expect(state.authLoading).toBe(false);
    expect(state.cartLoading).toBe(false);
  });

  it("clears profile and cart on authentication failure", async () => {
    const outcome = await parseStateRefreshResponse(
      jsonResponse({ profile: null, cart: null }, 401)
    );
    expect(outcome).toEqual({ kind: "unauthenticated" });

    const cleared = applyUnauthenticatedState({
      profile: PROFILE,
      cart: makeCart(),
      authLoading: true,
      cartLoading: true,
      authError: "stale auth error",
      cartError: "stale cart error",
    });

    expect(cleared).toEqual({
      profile: null,
      cart: null,
      authLoading: false,
      cartLoading: false,
      authError: null,
      cartError: null,
    });
  });

  it("recovers from a temporary cart failure when Retry succeeds", async () => {
    let state = applyCartUpdate(
      applyProfileUpdate(createInitialAppState(), PROFILE),
      makeCart()
    );

    state = beginCartRefresh(state);
    const failed = await parseCartRefreshResponse(
      jsonResponse({ message: "Cart service temporarily unavailable" }, 503)
    );
    expect(failed).toEqual({
      kind: "error",
      message: "Cart service temporarily unavailable",
    });
    state = finishCartRefreshLoading(
      applyAppStatePatch(state, reconcileCartRefreshOutcome(failed), {
        profile: false,
        cart: true,
      })
    );

    expect(state.profile).toEqual(PROFILE);
    expect(state.cart).toEqual(makeCart());
    expect(state.cartError).toBe("Cart service temporarily unavailable");
    expect(state.cartLoading).toBe(false);

    const recoveredCart = makeCart({ version: 8, total_paise: 13000 });
    state = beginCartRefresh(state);
    expect(state.cartLoading).toBe(true);
    expect(state.cartError).toBeNull();

    const recovered = await parseCartRefreshResponse(
      jsonResponse({ cart: recoveredCart })
    );
    state = finishCartRefreshLoading(
      applyAppStatePatch(state, reconcileCartRefreshOutcome(recovered), {
        profile: false,
        cart: true,
      })
    );

    expect(state.profile).toEqual(PROFILE);
    expect(state.cart).toEqual(recoveredCart);
    expect(state.cartError).toBeNull();
    expect(state.cartLoading).toBe(false);
  });

  it("keeps loading flags clear when a local update supersedes an in-flight refresh", () => {
    let state = beginStateRefresh(createInitialAppState());
    expect(state.authLoading).toBe(true);
    expect(state.cartLoading).toBe(true);

    const localCart = makeCart();
    state = applyCartUpdate(state, localCart);
    expect(state.cart).toEqual(localCart);
    expect(state.cartLoading).toBe(false);

    const staleOutcome = {
      kind: "success" as const,
      profile: PROFILE,
      cart: makeCart({ version: 9 }),
    };
    const patch = reconcileStateRefreshOutcome({
      outcome: staleOutcome,
      current: { profile: state.profile, cart: state.cart },
    });
    state = applyAppStatePatch(state, patch, {
      profile: true,
      cart: false,
    });
    state = finishStateRefreshLoading(state, { profile: true, cart: false });

    expect(state.profile).toEqual(PROFILE);
    expect(state.cart).toEqual(localCart);
    expect(state.authLoading).toBe(false);
    expect(state.cartLoading).toBe(false);

    let profileUpdated = beginStateRefresh(createInitialAppState());
    profileUpdated = applyProfileUpdate(profileUpdated, PROFILE);
    expect(profileUpdated.authLoading).toBe(false);
    expect(profileUpdated.cartLoading).toBe(true);
  });
});
