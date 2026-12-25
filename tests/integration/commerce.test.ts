import { describe, it, expect } from "vitest";
import { resolveTimeOfDay } from "@/lib/weather/weather-service";
import { calculateDeliveryFeePaise, calculateTaxPaise, formatInrFromPaise } from "@/lib/utils/money";
import { validateCartSafety } from "@/lib/commerce/order-service";
import type { CartView, UserProfile } from "@/types";

const baseProfile: UserProfile = {
  id: "00000000-0000-0000-0000-000000000010",
  name: "Asha",
  email: "asha@example.com",
  address: "MG Road",
  city: "Bengaluru",
  lat: 12.9716,
  lng: 77.5946,
  diet: "veg",
  allergens: ["peanut"],
  default_budget_paise: 50000,
  is_eval_user: false,
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
};

describe("Money, Time-of-Day & Cart Safety Integration", () => {
  it("computes integer paise pricing accurately without floating-point drift", () => {
    const subtotal = 28600;
    const deliveryFee = calculateDeliveryFeePaise(5.2); // 2000 + ceil(3.2)*400 = 3600
    const tax = calculateTaxPaise(subtotal); // 1430
    expect(deliveryFee).toBe(3600);
    expect(tax).toBe(1430);
    expect(formatInrFromPaise(subtotal + deliveryFee + tax)).toBe("₹336.30");
  });

  it("maps UTC timestamps to IST time-of-day buckets accurately", () => {
    // 03:00 UTC = 08:30 IST -> breakfast
    expect(resolveTimeOfDay(new Date("2026-01-01T03:00:00Z"))).toBe("breakfast");
    // 08:00 UTC = 13:30 IST -> lunch
    expect(resolveTimeOfDay(new Date("2026-01-01T08:00:00Z"))).toBe("lunch");
    // 15:00 UTC = 20:30 IST -> dinner
    expect(resolveTimeOfDay(new Date("2026-01-01T15:00:00Z"))).toBe("dinner");
  });

  it("rejects closed restaurants, diet violations, allergen violations, and over-budget carts", () => {
    const closedCart: CartView = {
      id: "cart-1",
      user_id: baseProfile.id,
      restaurant: {
        id: "R013",
        name: "Spice Junction 13",
        city: "Bengaluru",
        cuisine: "South Indian",
        description: "Closed rest",
        lat: 12.97,
        lng: 77.59,
        rating: 4.1,
        open_hours: "10:00-23:00",
        is_open: false,
        price_band: 2,
      },
      version: 1,
      items: [
        {
          id: "ci-1",
          dish_id: "D0301",
          dish_name: "Chicken Curry",
          veg_type: "nonveg",
          jain_friendly: false,
          spice_level: 3,
          allergens: ["peanut"],
          quantity: 2,
          unit_price_paise: 30000,
          line_total_paise: 60000,
          prep_minutes: 20,
        },
      ],
      subtotal_paise: 60000,
      delivery_fee_paise: 2000,
      tax_paise: 3000,
      total_paise: 65000,
      eta_minutes: 30,
      distance_km: 2,
    };

    const safety = validateCartSafety(closedCart, baseProfile);
    expect(safety.passed).toBe(false);
    expect(safety.violations.length).toBeGreaterThanOrEqual(4);
  });
});
