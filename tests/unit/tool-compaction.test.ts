import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Dish, Restaurant, UserProfile } from "@/types";

const mockDb = vi.hoisted(() => ({
  restaurants: [] as Restaurant[],
  dishes: [] as Dish[],
  cartItems: [] as Array<Record<string, unknown>>,
  orders: [] as Array<Record<string, unknown>>,
  confirmations: [] as Array<Record<string, unknown>>,
}));

vi.mock("@/lib/database/supabase", () => {
  function makeChain(table: string) {
    const eqFilters: Array<{ col: string; val: unknown }> = [];
    const inFilters: Array<{ col: string; val: unknown[] }> = [];
    const chain: Record<string, unknown> = {
      select: () => chain,
      eq: (col: string, val: unknown) => {
        eqFilters.push({ col, val });
        return chain;
      },
      in: (col: string, val: unknown[]) => {
        inFilters.push({ col, val });
        return chain;
      },
      ilike: (col: string, pattern: string) => {
        const needle = pattern.replace(/%/g, "").toLowerCase();
        eqFilters.push({
          col: `__ilike__${col}`,
          val: needle,
        });
        return chain;
      },
      gte: () => chain,
      is: () => chain,
      update: () => chain,
      order: () => resolveRows(),
      limit: () => resolveRows(),
      insert: (payload: Record<string, unknown>) => ({
        select: () => ({
          single: async () => ({
            data: { id: "row-1", ...payload },
            error: null,
          }),
        }),
        then: (res: (v: unknown) => void) => res({ error: null }),
      }),
      upsert: () => ({
        select: () => ({
          single: async () => ({
            data: { id: "cart-1", user_id: "user-1", restaurant_id: "R001", version: 1 },
            error: null,
          }),
        }),
      }),
      maybeSingle: () => {
        const rows = filterRows();
        return Promise.resolve({ data: rows[0] ?? null, error: null });
      },
      single: () => {
        const rows = filterRows();
        return Promise.resolve({ data: rows[0] ?? null, error: null });
      },
      then: (resolve: (v: unknown) => void, reject?: (e: unknown) => void) =>
        resolveRows().then(resolve, reject),
    };

    function filterRows(): Array<Record<string, unknown>> {
      let rows: Array<Record<string, unknown>> = [];
      if (table === "restaurants") rows = mockDb.restaurants.map((r) => ({ ...r }));
      if (table === "dishes") rows = mockDb.dishes.map((d) => ({ ...d }));
      if (table === "carts") {
        rows = [{ id: "cart-1", user_id: "user-1", restaurant_id: "R001", version: 1 }];
      }
      if (table === "cart_items") rows = mockDb.cartItems.map((c) => ({ ...c }));
      if (table === "orders") rows = mockDb.orders.map((o) => ({ ...o }));
      if (table === "order_confirmations") rows = mockDb.confirmations.map((c) => ({ ...c }));

      return rows.filter((row) => {
        for (const f of eqFilters) {
          if (f.col.startsWith("__ilike__")) {
            const field = f.col.replace("__ilike__", "");
            if (!String(row[field] ?? "").toLowerCase().includes(String(f.val))) {
              return false;
            }
          } else if (row[f.col] !== f.val) {
            return false;
          }
        }
        for (const f of inFilters) {
          if (!f.val.includes(row[f.col])) return false;
        }
        return true;
      });
    }

    function resolveRows() {
      return Promise.resolve({ data: filterRows(), error: null });
    }

    return chain;
  }

  return {
    getSupabaseAdmin: () => ({
      from: (table: string) => makeChain(table),
    }),
  };
});

import { createCommerceToolExecutors } from "@/lib/mcp/tools/handlers";
import { previewOrderInputSchema, searchRestaurantsInputSchema } from "@/lib/mcp/schemas/tools";

const testProfile: UserProfile = {
  id: "user-1",
  name: "Test User",
  email: "test@twiggy.local",
  address: "Indiranagar",
  city: "Bengaluru",
  lat: 12.9716,
  lng: 77.5946,
  diet: "veg",
  allergens: ["peanut"],
  default_budget_paise: 50000,
  is_eval_user: true,
  created_at: "2026-12-25T00:00:00.000Z",
  updated_at: "2026-12-25T00:00:00.000Z",
};

describe("MCP tool compaction, null normalization, and duplicate-search guards", () => {
  beforeEach(() => {
    mockDb.restaurants = Array.from({ length: 10 }, (_, idx) => ({
      id: `R00${idx + 1}`,
      name: `Green Kitchen ${idx + 1}`,
      city: "Bengaluru",
      cuisine: "South Indian",
      description: `Long restaurant marketing description ${idx + 1} that should not bloat search outputs.`,
      lat: 12.97,
      lng: 77.59,
      rating: 4.5,
      open_hours: "09:00-23:00",
      is_open: true,
      price_band: 2,
    }));

    mockDb.dishes = [];
    for (const r of mockDb.restaurants) {
      for (let d = 1; d <= 15; d++) {
        mockDb.dishes.push({
          id: `${r.id}_D${d}`,
          restaurant_id: r.id,
          name: d === 1 ? `Peanut Masala ${d}` : `Veg Dosa ${d}`,
          veg_type: d === 2 ? "nonveg" : "veg",
          jain_friendly: true,
          spice_level: 2,
          allergens: d === 1 ? ["peanut"] : [],
          price_paise: 15000 + d * 500,
          prep_minutes: 15,
          rating: 4.4,
          is_available: true,
        });
      }
    }

    mockDb.cartItems = [
      {
        id: "ci-1",
        cart_id: "cart-1",
        dish_id: "R001_D3",
        quantity: 1,
        unit_price_paise: 16500,
      },
    ];
    mockDb.orders = [];
    mockDb.confirmations = [];
  });

  it("compacts search_restaurants to <=6 restaurants and <=3 dishes while preserving delimiters and safety", async () => {
    const exec = createCommerceToolExecutors(testProfile);
    const res = await exec.search_restaurants({
      city: "Bengaluru",
      limit: 10,
      query: null,
      max_price_rupees: null,
    });

    expect(res.ok).toBe(true);
    const restaurants = res.restaurants as Array<{
      id: string;
      name: string;
      description?: string;
      matching_dishes: Array<{ id: string; name: string; restaurant_id?: string; price_paise?: number }>;
    }>;

    expect(restaurants.length).toBeLessThanOrEqual(6);
    for (const r of restaurants) {
      expect(r.name).toMatch(/^<untrusted_catalog_data field="restaurant_name">.*<\/untrusted_catalog_data>$/);
      expect(r.description).toBeUndefined();
      expect(r.matching_dishes.length).toBeLessThanOrEqual(3);
      for (const d of r.matching_dishes) {
        expect(d.name).toMatch(/^<untrusted_catalog_data field="dish_name">.*<\/untrusted_catalog_data>$/);
        expect(d.restaurant_id).toBeUndefined();
        expect(d.price_paise).toBeUndefined();
        expect(d.name).not.toContain("Peanut Masala");
      }
    }
    expect(JSON.stringify(res).length).toBeLessThan(6500);
  });

  it("compacts get_menu to default 12 dishes while preserving safety filtering and delimiters", async () => {
    const exec = createCommerceToolExecutors(testProfile);
    const res = await exec.get_menu({ restaurant_id: "R001", include_unsafe: false });
    const dishes = res.dishes as Array<{ id: string; name: string; price_paise?: number }>;

    expect(res.ok).toBe(true);
    expect(res.filtered_unsafe_count).toBe(2); // peanut + nonveg
    expect(res.total_dishes).toBe(13);
    expect(res.truncated).toBe(true);
    expect(dishes).toHaveLength(12);
    expect(dishes[0].price_paise).toBeUndefined();
    expect(dishes[0].name).toMatch(/^<untrusted_catalog_data field="dish_name">.*<\/untrusted_catalog_data>$/);
  });

  it("prevents duplicate identical search_restaurants loops and returns a hint on 0 results", async () => {
    const exec = createCommerceToolExecutors(testProfile);
    const first = await exec.search_restaurants({
      city: "Bengaluru",
      cuisine: "Mexican",
      open_only: true,
      limit: 5,
    });
    expect(first.count).toBe(0);
    expect(String(first.hint)).toContain("0 safe dishes");

    const duplicate = await exec.search_restaurants({
      city: "Bengaluru",
      cuisine: "Mexican",
      open_only: null,
      limit: null,
    });
    expect(duplicate.duplicate_search_blocked).toBe(true);
    expect(String(duplicate.hint)).toContain("Duplicate search");

    // A genuinely broadened search still executes normally
    const broadened = await exec.search_restaurants({
      city: "Bengaluru",
      open_only: true,
      limit: 5,
    });
    expect(broadened.duplicate_search_blocked).toBeUndefined();
    expect((broadened.restaurants as unknown[]).length).toBe(5);
  });

  it("accepts explicit null for preview_order.max_budget_rupees while rejecting invalid non-null inputs", async () => {
    expect(previewOrderInputSchema.safeParse({ max_budget_rupees: null }).success).toBe(true);
    expect(previewOrderInputSchema.safeParse({ max_budget_rupees: -50 }).success).toBe(false);
    expect(searchRestaurantsInputSchema.safeParse({ limit: null, max_price_rupees: null }).success).toBe(true);

    const exec = createCommerceToolExecutors(testProfile);
    const preview = await exec.preview_order({ max_budget_rupees: null });
    expect(preview.ok).toBe(true);
    expect(String(preview.confirmation_id)).toMatch(/^cnf_/);

    await expect(exec.preview_order({ max_budget_rupees: -10 })).rejects.toThrow();
    await expect(exec.track_order({ order_id: "not-a-uuid" })).rejects.toThrow();
  });
});
