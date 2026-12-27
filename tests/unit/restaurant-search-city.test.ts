import { describe, it, expect, vi, beforeEach } from "vitest";
import { searchRestaurants } from "@/lib/commerce/restaurant-service";
import type { UserProfile } from "@/types";

// Mock getSupabaseAdmin to avoid requiring env vars
const mockFrom = vi.fn();
const tableData: Record<string, any[]> = {};
const mockAdmin = {
  from: mockFrom,
};

vi.mock("@/lib/database/supabase", () => ({
  getSupabaseAdmin: () => mockAdmin,
}));

const baseProfile: UserProfile = {
  id: "00000000-0000-0000-0000-000000000010",
  name: "Asha",
  email: "asha@example.com",
  address: "MG Road",
  city: "Bengaluru",
  lat: 12.9716,
  lng: 77.5946,
  diet: "veg",
  allergens: [],
  default_budget_paise: 50000,
  is_eval_user: false,
  created_at: "2026-01-01T00:00:00.000Z",
  updated_at: "2026-01-01T00:00:00.000Z",
};

const hyderabadRestaurants = [
  {
    id: "R_HYD_1",
    name: "Hyderabad Biryani House",
    city: "Hyderabad",
    cuisine: "Biryani",
    description: "Authentic Hyderabadi biryani",
    lat: 17.38923,
    lng: 78.48036,
    rating: 4.5,
    open_hours: "11:00-23:00",
    is_open: true,
    price_band: 2,
    created_at: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "R_HYD_2",
    name: "Hyderabad Cafe",
    city: "Hyderabad",
    cuisine: "South Indian",
    description: "Filter coffee and dosas",
    lat: 17.4,
    lng: 78.5,
    rating: 4.0,
    open_hours: "08:00-22:00",
    is_open: true,
    price_band: 1,
    created_at: "2026-01-01T00:00:00.000Z",
  },
];

const hyderabadDishes = [
  {
    id: "D_HYD_1",
    restaurant_id: "R_HYD_1",
    name: "Hyderabadi Biryani",
    veg_type: "nonveg",
    jain_friendly: false,
    spice_level: 3,
    allergens: [],
    price_paise: 30000,
    prep_minutes: 25,
    rating: 4.5,
    is_available: true,
    created_at: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "D_HYD_2",
    restaurant_id: "R_HYD_2",
    name: "Masala Dosa",
    veg_type: "veg",
    jain_friendly: true,
    spice_level: 2,
    allergens: [],
    price_paise: 8000,
    prep_minutes: 15,
    rating: 4.0,
    is_available: true,
    created_at: "2026-01-01T00:00:00.000Z",
  },
];

const closedHyderabadRestaurants = [
  {
    id: "R_HYD_CLOSED",
    name: "Closed Hyderabad Restaurant",
    city: "Hyderabad",
    cuisine: "North Indian",
    description: "Currently closed",
    lat: 17.38923,
    lng: 78.48036,
    rating: 3.5,
    open_hours: "10:00-18:00",
    is_open: false,
    price_band: 2,
    created_at: "2026-01-01T00:00:00.000Z",
  },
];

function mockQuery(table: string, rows: any[]) {
  tableData[table] = rows;
  mockFrom.mockImplementation((tbl: string) => {
    const rowsForTable = tableData[tbl] ?? [];
    const chain: any = {
      select: () => chain,
      ilike: () => chain,
      eq: () => chain,
      in: () => chain,
      order: () => chain,
      limit: () => chain,
      maybeSingle: () => ({ data: null, error: null }),
      single: () => ({ data: null, error: null }),
      then: (resolve: any) => resolve({ data: rowsForTable, error: null }),
    };
    return chain;
  });
}

describe("Restaurant search across multiple cities", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns restaurants for Hyderabad when city is requested", async () => {
    mockQuery("restaurants", hyderabadRestaurants);
    mockQuery("dishes", hyderabadDishes);

    const result = await searchRestaurants(
      { city: "Hyderabad", open_only: true },
      baseProfile
    );

    expect(result.city_searched).toBe("Hyderabad");
    expect(result.search_status).toBe("ok");
    expect(result.restaurants.length).toBeGreaterThan(0);
    expect(result.restaurants[0].city).toBe("Hyderabad");
  });

  it("returns no_restaurants_in_city for a city with no restaurants", async () => {
    mockQuery("restaurants", []);

    const result = await searchRestaurants(
      { city: "Mysore", open_only: true },
      baseProfile
    );

    expect(result.city_searched).toBe("Mysore");
    expect(result.search_status).toBe("no_restaurants_in_city");
    expect(result.restaurants).toHaveLength(0);
  });

  it("returns no_open_restaurants when all city restaurants are closed", async () => {
    mockQuery("restaurants", closedHyderabadRestaurants);

    const result = await searchRestaurants(
      { city: "Hyderabad", open_only: true },
      baseProfile
    );

    expect(result.city_searched).toBe("Hyderabad");
    expect(result.search_status).toBe("no_open_restaurants");
    expect(result.restaurants).toHaveLength(0);
  });

  it("returns no_safe_dishes when all dishes fail diet filters", async () => {
    // Non-veg dishes only, user is veg
    const nonVegDishes = [
      {
        ...hyderabadDishes[0],
        id: "D_HYD_NONVEG",
        restaurant_id: "R_HYD_1",
        veg_type: "nonveg",
      },
    ];
    mockQuery("restaurants", hyderabadRestaurants.slice(0, 1));
    mockQuery("dishes", nonVegDishes);

    const result = await searchRestaurants(
      { city: "Hyderabad", open_only: true },
      { ...baseProfile, diet: "veg" }
    );

    expect(result.city_searched).toBe("Hyderabad");
    expect(result.search_status).toBe("no_safe_dishes");
    expect(result.restaurants).toHaveLength(0);
  });

  it("falls back to profile city when city param is not provided", async () => {
    mockQuery("restaurants", hyderabadRestaurants);
    mockQuery("dishes", hyderabadDishes);

    const result = await searchRestaurants(
      { open_only: true },
      baseProfile
    );

    expect(result.city_searched).toBe("Bengaluru");
  });

  it("uses requested city over profile city", async () => {
    mockQuery("restaurants", hyderabadRestaurants);
    mockQuery("dishes", hyderabadDishes);

    const result = await searchRestaurants(
      { city: "Hyderabad", open_only: true },
      baseProfile
    );

    expect(result.city_searched).toBe("Hyderabad");
    expect(result.restaurants[0].city).toBe("Hyderabad");
  });

  it("does not silently replace requested city with default", async () => {
    mockQuery("restaurants", []);
    mockQuery("dishes", []);

    const result = await searchRestaurants(
      { city: "Chennai", open_only: true },
      { ...baseProfile, city: "Bengaluru" }
    );

    expect(result.city_searched).toBe("Chennai");
    expect(result.search_status).toBe("no_restaurants_in_city");
  });
});
