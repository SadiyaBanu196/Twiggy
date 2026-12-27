import { beforeEach, describe, expect, it, vi } from "vitest";
import type { UserProfile } from "@/types";

type Row = Record<string, unknown>;
type Filter = { op: "eq" | "in"; col: string; value: unknown };
type QueryLog = { table: string; columns: string; filters: Filter[] };

const mock = vi.hoisted(() => {
  const state = {
    tables: {
      carts: [] as Row[],
      cart_items: [] as Row[],
      restaurants: [] as Row[],
      dishes: [] as Row[],
    },
    errors: {} as Record<string, string>,
    gates: {} as Record<string, Promise<void>>,
    queries: [] as QueryLog[],
    started: [] as string[],
  };

  function matches(row: Row, filters: Filter[]) {
    return filters.every((filter) => {
      if (filter.op === "eq") return row[filter.col] === filter.value;
      return (filter.value as unknown[]).includes(row[filter.col]);
    });
  }

  function from(table: string) {
    let columns = "";
    const filters: Filter[] = [];
    let orderBy: { col: string; ascending: boolean } | null = null;

    async function execute() {
      state.started.push(table);
      state.queries.push({
        table,
        columns,
        filters: filters.map((filter) => ({ ...filter })),
      });

      const gate = state.gates[table];
      if (gate) await gate;

      const errorMessage = state.errors[table];
      if (errorMessage) {
        return { data: null, error: { message: errorMessage } };
      }

      let rows = state.tables[table as keyof typeof state.tables]
        .filter((row) => matches(row, filters))
        .map((row) => ({ ...row }));

      if (orderBy) {
        const { col, ascending } = orderBy;
        rows.sort((a, b) => {
          const av = String(a[col] ?? "");
          const bv = String(b[col] ?? "");
          if (av === bv) return 0;
          const result = av < bv ? -1 : 1;
          return ascending ? result : -result;
        });
      }

      return { data: rows, error: null };
    }

    const chain = {
      select(cols: string) {
        columns = cols;
        return chain;
      },
      eq(col: string, value: unknown) {
        filters.push({ op: "eq", col, value });
        return chain;
      },
      in(col: string, value: unknown[]) {
        filters.push({ op: "in", col, value });
        return chain;
      },
      order(col: string, options?: { ascending?: boolean }) {
        orderBy = { col, ascending: options?.ascending !== false };
        return chain;
      },
      async maybeSingle() {
        const result = await execute();
        if (result.error) return result;
        return { data: result.data?.[0] ?? null, error: null };
      },
      then(
        resolve: (value: unknown) => unknown,
        reject?: (reason: unknown) => unknown
      ) {
        return execute().then(resolve, reject);
      },
    };

    return chain;
  }

  return { state, client: { from } };
});

vi.mock("@/lib/database/supabase", () => ({
  getSupabaseAdmin: () => mock.client,
}));

import { viewCart } from "@/lib/commerce/cart-service";

const PROFILE: UserProfile = {
  id: "user-1",
  name: "Asha",
  email: "asha@example.com",
  address: "1 Main St",
  city: "Bengaluru",
  lat: null,
  lng: null,
  diet: "veg",
  allergens: [],
  default_budget_paise: 50000,
  is_eval_user: false,
  created_at: new Date(0).toISOString(),
  updated_at: new Date(0).toISOString(),
};

function createGate() {
  let release!: () => void;
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { promise, release };
}

async function flushMicrotasks() {
  for (let i = 0; i < 20; i += 1) {
    await Promise.resolve();
  }
}

function seedPopulatedCart() {
  mock.state.tables = {
    carts: [
      {
        id: "cart-1",
        user_id: "user-1",
        restaurant_id: "r1",
        version: 4,
      },
    ],
    cart_items: [
      {
        id: "ci-1",
        cart_id: "cart-1",
        dish_id: "d1",
        quantity: 2,
        unit_price_paise: 99999,
        created_at: "2026-01-01T00:00:00.000Z",
      },
      {
        id: "ci-2",
        cart_id: "cart-1",
        dish_id: "d2",
        quantity: 1,
        unit_price_paise: 7000,
        created_at: "2026-01-02T00:00:00.000Z",
      },
      {
        id: "ci-other",
        cart_id: "cart-other",
        dish_id: "d-other",
        quantity: 5,
        unit_price_paise: 1000,
        created_at: "2026-01-03T00:00:00.000Z",
      },
    ],
    restaurants: [
      {
        id: "r1",
        name: "Spice Route",
        city: "Bengaluru",
        cuisine: "South Indian",
        description: "Test restaurant",
        // Matches the Bengaluru centroid so distance is 0.
        lat: 12.96801,
        lng: 77.5871,
        rating: 4.5,
        open_hours: "09:00-23:00",
        is_open: true,
        price_band: 2,
      },
    ],
    dishes: [
      {
        id: "d1",
        restaurant_id: "r1",
        name: "Masala Dosa",
        veg_type: "veg",
        jain_friendly: true,
        spice_level: 2,
        allergens: ["dairy"],
        price_paise: 12000,
        prep_minutes: 20,
        rating: 4.5,
        is_available: true,
      },
      {
        id: "d2",
        restaurant_id: "r1",
        name: "Idli",
        veg_type: "veg",
        jain_friendly: true,
        spice_level: 1,
        allergens: [],
        price_paise: 7000,
        prep_minutes: 8,
        rating: 4.3,
        is_available: true,
      },
    ],
  };
}

describe("viewCart", () => {
  beforeEach(() => {
    mock.state.errors = {};
    mock.state.gates = {};
    mock.state.queries = [];
    mock.state.started = [];
    seedPopulatedCart();
  });

  it("returns the full priced cart and starts restaurant and dish queries concurrently", async () => {
    const restaurantGate = createGate();
    const dishGate = createGate();
    mock.state.gates = {
      restaurants: restaurantGate.promise,
      dishes: dishGate.promise,
    };

    const resultPromise = viewCart(PROFILE);
    await flushMicrotasks();

    // Cart lookup and items load first, then both independent queries start
    // before either one is allowed to resolve.
    expect(mock.state.started.slice(0, 2)).toEqual(["carts", "cart_items"]);
    expect(mock.state.started).toContain("restaurants");
    expect(mock.state.started).toContain("dishes");
    expect(
      mock.state.started.filter((table) => table === "restaurants")
    ).toHaveLength(1);
    expect(mock.state.started.filter((table) => table === "dishes")).toHaveLength(1);

    let settled = false;
    void resultPromise.then(() => {
      settled = true;
    });

    restaurantGate.release();
    await flushMicrotasks();
    // Still waiting on the dish query; neither query is blocking the other.
    expect(settled).toBe(false);

    dishGate.release();
    const cart = await resultPromise;

    expect(cart).toEqual({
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
      version: 4,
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
          unit_price_paise: 12000,
          line_total_paise: 24000,
          prep_minutes: 20,
        },
        {
          id: "ci-2",
          dish_id: "d2",
          dish_name: "Idli",
          veg_type: "veg",
          jain_friendly: true,
          spice_level: 1,
          allergens: [],
          quantity: 1,
          unit_price_paise: 7000,
          line_total_paise: 7000,
          prep_minutes: 8,
        },
      ],
      subtotal_paise: 31000,
      delivery_fee_paise: 2000,
      tax_paise: 1550,
      total_paise: 34550,
      eta_minutes: 25,
      distance_km: 0,
    });

    expect(mock.state.queries.map((query) => query.table)).toEqual([
      "carts",
      "cart_items",
      "restaurants",
      "dishes",
    ]);
    expect(mock.state.queries[1].filters).toContainEqual({
      op: "eq",
      col: "cart_id",
      value: "cart-1",
    });
    expect(mock.state.queries[3].filters).toContainEqual({
      op: "in",
      col: "id",
      value: ["d1", "d2"],
    });
  });

  it("keeps the empty-cart early return and skips restaurant/dish queries", async () => {
    mock.state.tables.cart_items = [];

    const cart = await viewCart(PROFILE);

    expect(cart).toEqual({
      id: "cart-1",
      user_id: "user-1",
      restaurant: null,
      version: 4,
      items: [],
      subtotal_paise: 0,
      delivery_fee_paise: 0,
      tax_paise: 0,
      total_paise: 0,
      eta_minutes: null,
      distance_km: null,
    });
    expect(mock.state.queries.map((query) => query.table)).toEqual([
      "carts",
      "cart_items",
    ]);
  });

  it("preserves RESTAURANT_NOT_FOUND when the restaurant lookup fails", async () => {
    mock.state.errors.restaurants = "restaurant down";
    mock.state.errors.dishes = "dish down";

    await expect(viewCart(PROFILE)).rejects.toMatchObject({
      code: "RESTAURANT_NOT_FOUND",
      message: "Cart restaurant no longer exists.",
      statusCode: 404,
    });
    expect(mock.state.queries.map((query) => query.table)).toContain("dishes");
  });

  it("preserves dish lookup error handling after restaurant validation", async () => {
    mock.state.errors.dishes = "dish boom";

    await expect(viewCart(PROFILE)).rejects.toThrow(
      "Failed loading dishes for cart: dish boom"
    );
  });

  it("keeps cart item failure handling before restaurant/dish queries", async () => {
    mock.state.errors.cart_items = "items down";

    await expect(viewCart(PROFILE)).rejects.toThrow(
      "Failed loading cart items: items down"
    );
    expect(mock.state.queries.map((query) => query.table)).toEqual([
      "carts",
      "cart_items",
    ]);
  });
});
