import { describe, expect, it } from "vitest";
import type { CartView, OrderPreviewResult, UserProfile } from "@/types";
import { saveProfileAndRefreshCart } from "@/lib/profile/profile-save";
import {
  cartSnapshotKey,
  getDisplayedCart,
  getPreviewConfirmTotalPaise,
  requestOrderPreview,
  shouldInvalidatePreviewOnCartChange,
} from "@/components/cart/CartPanel";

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

function makePreview(
  cart: CartView,
  overrides: Partial<OrderPreviewResult> = {}
): OrderPreviewResult {
  return {
    confirmation_id: "conf_1234567890abcdef",
    expires_at: "2026-01-01T00:15:00.000Z",
    cart,
    safety: {
      passed: true,
      diet_checked: "veg",
      allergens_checked: [],
      budget_checked_paise: 50000,
      requires_high_value_ack: false,
      violations: [],
    },
    requires_high_value_ack: false,
    ...overrides,
  };
}

describe("profile save cart refresh", () => {
  it("refreshes the shared cart after a successful location update", async () => {
    const updatedProfile: UserProfile = {
      ...PROFILE,
      city: "Mumbai",
      lat: 19.076,
      lng: 72.8777,
      updated_at: "2026-01-02T00:00:00.000Z",
    };
    const recalculatedCart = makeCart({
      delivery_fee_paise: 6000,
      total_paise: 16500,
      eta_minutes: 45,
      distance_km: 842,
    });

    let sharedProfile: UserProfile | null = PROFILE;
    let sharedCart: CartView | null = makeCart();
    const calls: string[] = [];

    const result = await saveProfileAndRefreshCart({
      values: {
        name: updatedProfile.name,
        city: updatedProfile.city,
        address: updatedProfile.address,
        diet: updatedProfile.diet,
        allergens: updatedProfile.allergens,
        budget: 500,
      },
      setProfile: (next) => {
        calls.push("setProfile");
        sharedProfile = next;
      },
      refreshCart: async () => {
        calls.push("refreshCart");
        sharedCart = recalculatedCart;
        return recalculatedCart;
      },
      fetchImpl: (async (url: RequestInfo | URL, init?: RequestInit) => {
        calls.push("profile-patch");
        expect(url).toBe("/api/profile");
        expect(init?.method).toBe("PATCH");
        expect(JSON.parse(String(init?.body))).toMatchObject({
          city: "Mumbai",
          default_budget_rupees: 500,
        });
        return {
          ok: true,
          json: async () => ({ profile: updatedProfile }),
        } as Response;
      }) as typeof fetch,
    });

    expect(calls).toEqual(["profile-patch", "setProfile", "refreshCart"]);
    expect(result).toEqual(updatedProfile);
    expect(sharedProfile).toEqual(updatedProfile);
    expect(sharedCart).toEqual(recalculatedCart);
    expect(sharedCart?.delivery_fee_paise).toBe(6000);
    expect(sharedCart?.total_paise).toBe(16500);
    expect(sharedCart?.eta_minutes).toBe(45);
  });

  it("does not overwrite shared state when the profile update fails", async () => {
    let sharedProfile: UserProfile | null = PROFILE;
    const existingCart = makeCart();
    let sharedCart: CartView | null = existingCart;
    let refreshCalled = false;

    await expect(
      saveProfileAndRefreshCart({
        values: {
          name: PROFILE.name,
          city: "Mumbai",
          address: PROFILE.address,
          diet: PROFILE.diet,
          allergens: PROFILE.allergens,
          budget: 500,
        },
        setProfile: (next) => {
          sharedProfile = next;
        },
        refreshCart: async () => {
          refreshCalled = true;
          return sharedCart;
        },
        fetchImpl: (async () => ({
          ok: false,
          json: async () => ({ message: "Invalid city" }),
        })) as unknown as typeof fetch,
      })
    ).rejects.toThrow("Invalid city");

    expect(refreshCalled).toBe(false);
    expect(sharedProfile).toEqual(PROFILE);
    expect(sharedCart).toEqual(existingCart);
  });
});

describe("checkout preview authoritative cart", () => {
  it("uses the server preview cart for displayed totals and confirm amount", async () => {
    const existingCart = makeCart();
    const authoritativeCart = makeCart({
      delivery_fee_paise: 6000,
      total_paise: 16500,
      eta_minutes: 42,
      distance_km: 842,
    });
    const preview = makePreview(authoritativeCart);
    let previewRequest: { url: string; method?: string; body?: string } | null = null;

    const result = await requestOrderPreview((async (
      url: RequestInfo | URL,
      init?: RequestInit
    ) => {
      previewRequest = {
        url: String(url),
        method: init?.method,
        body: String(init?.body ?? ""),
      };
      return {
        ok: true,
        json: async () => preview,
      } as Response;
    }) as typeof fetch);

    expect(previewRequest).toEqual({
      url: "/api/orders/preview",
      method: "POST",
      body: "{}",
    });
    expect(result.confirmation_id).toBe("conf_1234567890abcdef");
    expect(result.safety.passed).toBe(true);

    const displayedCart = getDisplayedCart(existingCart, result);
    expect(displayedCart).toEqual(authoritativeCart);
    expect(displayedCart?.subtotal_paise).toBe(10000);
    expect(displayedCart?.delivery_fee_paise).toBe(6000);
    expect(displayedCart?.tax_paise).toBe(500);
    expect(displayedCart?.total_paise).toBe(16500);

    // The confirm button uses the server-authorized preview total, not the
    // older provider cart total.
    expect(getPreviewConfirmTotalPaise(existingCart, result)).toBe(16500);
    expect(getPreviewConfirmTotalPaise(existingCart, result)).not.toBe(
      existingCart.total_paise
    );
  });

  it("leaves the existing cart untouched and preserves the server error on preview failure", async () => {
    const existingCart = makeCart();
    const previewError = "Order preview blocked by safety guardrails: Restaurant is closed.";

    await expect(
      requestOrderPreview((async () => ({
        ok: false,
        json: async () => ({ message: previewError }),
      })) as unknown as typeof fetch)
    ).rejects.toThrow(previewError);

    // With no preview state, display and confirm fall back to the existing cart.
    expect(getDisplayedCart(existingCart, null)).toEqual(existingCart);
    expect(getPreviewConfirmTotalPaise(existingCart, null)).toBe(
      existingCart.total_paise
    );
  });

  it("keeps a new preview when syncing its own cart but invalidates it after any other cart change", () => {
    const existingCart = makeCart();
    const previewCart = makeCart({
      delivery_fee_paise: 6000,
      total_paise: 16500,
      eta_minutes: 42,
      distance_km: 842,
    });
    // Totals changed even though the cart version is unchanged (e.g. profile city change).
    expect(previewCart.version).toBe(existingCart.version);
    const existingKey = cartSnapshotKey(existingCart);
    const previewKey = cartSnapshotKey(previewCart);
    expect(previewKey).not.toBe(existingKey);

    // Syncing the preview's authoritative cart into shared state must retain the preview.
    expect(
      shouldInvalidatePreviewOnCartChange({
        previousCartKey: existingKey,
        nextCartKey: previewKey,
        expectedPreviewCartKey: previewKey,
      })
    ).toBe(false);

    // Any subsequent cart mutation invalidates the preview.
    const mutatedCart = makeCart({
      version: 8,
      items: [
        {
          ...existingCart.items[0],
          quantity: 3,
          line_total_paise: 15000,
        },
      ],
      subtotal_paise: 15000,
      delivery_fee_paise: 6000,
      tax_paise: 750,
      total_paise: 21750,
    });
    const mutatedKey = cartSnapshotKey(mutatedCart);
    expect(
      shouldInvalidatePreviewOnCartChange({
        previousCartKey: previewKey,
        nextCartKey: mutatedKey,
        expectedPreviewCartKey: null,
      })
    ).toBe(true);

    // A different external change arriving while syncing the preview cart still invalidates it.
    expect(
      shouldInvalidatePreviewOnCartChange({
        previousCartKey: existingKey,
        nextCartKey: mutatedKey,
        expectedPreviewCartKey: previewKey,
      })
    ).toBe(true);

    // Unchanged cart snapshots do not invalidate anything.
    expect(
      shouldInvalidatePreviewOnCartChange({
        previousCartKey: previewKey,
        nextCartKey: previewKey,
        expectedPreviewCartKey: null,
      })
    ).toBe(false);
  });
});
