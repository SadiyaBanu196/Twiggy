import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
type Filter = { op: "eq" | "in"; col: string; value: unknown };

// ---------------------------------------------------------------------------
// Mock Supabase admin client (hoisted so it applies before module imports)
// ---------------------------------------------------------------------------

const mock = vi.hoisted(() => {
  const state = {
    tables: {
      profiles: [] as Row[],
      api_tokens: [] as Row[],
      carts: [] as Row[],
      cart_items: [] as Row[],
      restaurants: [] as Row[],
      dishes: [] as Row[],
      orders: [] as Row[],
      order_items: [] as Row[],
      order_status_history: [] as Row[],
      group_orders: [] as Row[],
      group_order_members: [] as Row[],
      group_order_items: [] as Row[],
      order_confirmations: [] as Row[],
      user_preferences: [] as Row[],
    },
    queries: [] as Array<{ table: string; op: string; filters: Filter[] }>,
    historySeq: 0,
    clockMs: Date.parse("2026-01-01T12:00:00.000Z"),
  };

  function matches(row: Row, filters: Filter[]) {
    return filters.every((filter) => {
      if (filter.op === "eq") return row[filter.col] === filter.value;
      return (filter.value as unknown[]).includes(row[filter.col]);
    });
  }

  const rpc = async (name: string, args: Record<string, unknown>) => {
    if (name === "add_group_order_item_atomic") {
      const groupOrderId = args.p_group_order_id as string;
      const memberUserId = args.p_member_user_id as string;
      const dishId = args.p_dish_id as string;
      const quantity = args.p_quantity as number;

      const dishRow = (state.tables.dishes as Row[]).find((d) => d.id === dishId);
      if (dishRow) {
        state.tables.group_order_items.push({
          id: `gi-${state.historySeq + 1}`,
          group_order_id: groupOrderId,
          member_user_id: memberUserId,
          dish_id: dishId,
          quantity,
          unit_price_paise: (dishRow as Row).price_paise,
          created_at: new Date(state.clockMs).toISOString(),
        });
        state.historySeq += 1;
      }

      const groupRows = state.tables.group_orders as Row[];
      const groupIdx = groupRows.findIndex((g) => g.id === groupOrderId);
      if (groupIdx !== -1) {
        groupRows[groupIdx] = {
          ...groupRows[groupIdx],
          version: Number((groupRows[groupIdx] as Row).version ?? 0) + 1,
        };
      }

      return { data: [{ success: true }], error: null };
    }
    return { data: null, error: null };
  };

  function from(table: string) {
    let mode: "select" | "insert" | "update" | "delete" = "select";
    let columns = "";
    let selectOptions: any = null;
    let payload: Row | Row[] | null = null;
    const filters: Filter[] = [];
    let orderBy: { col: string; ascending: boolean } | null = null;
    let limitCount: number | null = null;

    const execute = () => {
      state.queries.push({ table, op: mode, filters: filters.map((f) => ({ ...f })) });

      if (mode === "insert") {
        const rows = Array.isArray(payload) ? payload : [payload as Row];
        const inserted = rows.map((row) => {
          state.historySeq += 1;
          state.clockMs += 1000;
          const stored = {
            id: `hist-${state.historySeq}`,
            created_at: new Date(state.clockMs).toISOString(),
            ...row,
          };
          state.tables[table as keyof typeof state.tables].push(stored);
          return { ...stored };
        });
        return { data: inserted, error: null };
      }

      if (mode === "update") {
        const updated = state.tables[table as keyof typeof state.tables].filter(
          (row) => matches(row, filters)
        );
        for (const row of updated) {
          Object.assign(row, payload as Row);
        }
        return { data: updated.map((row) => ({ ...row })), error: null };
      }

      if (mode === "delete") {
        const before = (state.tables[table as keyof typeof state.tables] as Row[]).length;
        state.tables[table as keyof typeof state.tables] = (
          state.tables[table as keyof typeof state.tables] as Row[]
        ).filter((row) => !matches(row, filters));
        return { data: [], error: null };
      }

      let rows = (
        state.tables[table as keyof typeof state.tables] as Row[]
      )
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
      if (limitCount !== null) rows = rows.slice(0, limitCount);

      if (selectOptions?.count === "exact" && selectOptions.head) {
        return { data: [], count: rows.length, error: null };
      }

      return { data: rows, error: null };
    };

    const chain = {
      select(cols: string, options?: { count?: string; head?: boolean }) {
        columns = cols;
        selectOptions = options;
        return chain;
      },
      insert(value: Row | Row[]) {
        mode = "insert";
        payload = value;
        return chain;
      },
      update(value: Row) {
        mode = "update";
        payload = value;
        return chain;
      },
      delete() {
        mode = "delete";
        return chain;
      },
      eq(col: string, value: unknown) {
        filters.push({ op: "eq", col, value });
        return chain;
      },
      is(col: string, value: unknown) {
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
      limit(count: number) {
        limitCount = count;
        return chain;
      },
      async maybeSingle() {
        const result = execute();
        return { data: result.data?.[0] ?? null, error: result.error };
      },
      async single() {
        const result = execute();
        return { data: result.data?.[0] ?? null, error: result.error };
      },
      then(resolve: (value: unknown) => unknown) {
        return Promise.resolve(execute()).then(resolve);
      },
    };

    return chain;
  }

  return { state, client: { from, rpc }, queries: () => state.queries };
});

vi.mock("@/lib/database/supabase", () => ({
  getSupabaseAdmin: () => ({
    from: mock.client.from,
    rpc: mock.client.rpc,
  }),
}));

// ---------------------------------------------------------------------------
// Static imports (available after mock is hoisted)
// ---------------------------------------------------------------------------

import {
  buildRestaurantSearchParams,
  createDefaultRestaurantFilters,
  sanitizeRestaurantFilters,
  persistRestaurantFilters,
  readStoredRestaurantFilters,
  parseRestaurantFilters,
  RESTAURANT_FILTERS_STORAGE_KEY,
  saveRestaurantFilters,
} from "@/lib/state/restaurant-filters";

import { applyCartUpdate } from "@/lib/state/state-sync";
import { cartSnapshotKey, shouldInvalidatePreviewOnCartChange } from "@/components/cart/CartPanel";
import { addToCart, updateCartItemQuantity, viewCart } from "@/lib/commerce/cart-service";
import { validateCartSafety } from "@/lib/commerce/order-service";
import { saveProfileAndRefreshCart } from "@/lib/profile/profile-save";
import {
  createGroupOrder,
  joinGroupOrderByInvite,
  addGroupOrderItem,
} from "@/lib/group-orders/group-order-service";
import type { UserProfile } from "@/types";

// ---------------------------------------------------------------------------
// Shared fixtures
// ---------------------------------------------------------------------------

const PROFILE: UserProfile = {
  id: "user-1",
  name: "Asha",
  email: "asha@example.com",
  address: "1 Main St, Bengaluru",
  city: "Bengaluru",
  lat: 12.9716,
  lng: 77.5946,
  diet: "veg",
  allergens: ["peanut"],
  default_budget_paise: 50000,
  is_eval_user: false,
  created_at: "2026-01-01T00:00:00.000Z",
  updated_at: "2026-01-01T00:00:00.000Z",
};

const RESTAURANT: Row = {
  id: "r1",
  name: "Spice Route",
  city: "Bengaluru",
  cuisine: "South Indian",
  description: "Authentic South Indian cuisine",
  lat: 12.9716,
  lng: 77.5946,
  rating: 4.5,
  open_hours: "09:00-23:00",
  is_open: true,
  price_band: 2,
};

const DISH_VEG: Row = {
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
};

const DISH_NONVEG: Row = {
  id: "d2",
  restaurant_id: "r1",
  name: "Chicken Curry",
  veg_type: "nonveg",
  jain_friendly: false,
  spice_level: 4,
  allergens: [],
  price_paise: 20000,
  prep_minutes: 25,
  rating: 4.3,
  is_available: true,
};

const DISH_PEANUT: Row = {
  id: "d3",
  restaurant_id: "r1",
  name: "Peanut Chutney",
  veg_type: "veg",
  jain_friendly: true,
  spice_level: 1,
  allergens: ["peanut"],
  price_paise: 5000,
  prep_minutes: 5,
  rating: 4.0,
  is_available: true,
};

const DISH_NO_ALLERGENS: Row = {
  id: "d4",
  restaurant_id: "r1",
  name: "Plain Rice",
  veg_type: "veg",
  jain_friendly: true,
  spice_level: 0,
  allergens: [],
  price_paise: 8000,
  prep_minutes: 10,
  rating: 4.0,
  is_available: true,
};

// ---------------------------------------------------------------------------
// Helper: seed common tables
// ---------------------------------------------------------------------------

function seedCommon() {
  mock.state.tables.profiles = [PROFILE as unknown as Row];
  mock.state.tables.restaurants = [RESTAURANT];
  mock.state.tables.dishes = [DISH_VEG, DISH_NONVEG, DISH_PEANUT, DISH_NO_ALLERGENS];
  mock.state.tables.carts = [];
  mock.state.tables.cart_items = [];
  mock.state.queries = [];
}

// ---------------------------------------------------------------------------
// Workflow tests
// ---------------------------------------------------------------------------

describe("Complete user workflows", () => {
  beforeEach(() => {
    mock.state.tables = {
      profiles: [],
      api_tokens: [],
      carts: [],
      cart_items: [],
      restaurants: [],
      dishes: [],
      orders: [],
      order_items: [],
      order_status_history: [],
      group_orders: [],
      group_order_members: [],
      group_order_items: [],
      order_confirmations: [],
      user_preferences: [],
    };
    mock.state.queries = [];
  });

  describe("Workflow 2: Restaurant search, filters, and persistence", () => {
    it("builds correct search params with all filter types", () => {
      const defaults = createDefaultRestaurantFilters();
      expect(defaults.city).toBe("Bengaluru");
      expect(defaults.cuisine).toBe("");
      expect(defaults.query).toBe("");
      expect(defaults.maxPrice).toBe("");
      expect(defaults.maxEta).toBe("");
      expect(defaults.jainOnly).toBe(false);

      const sp = buildRestaurantSearchParams({
        city: "Mumbai",
        cuisine: "South Indian",
        query: "dosa",
        maxPrice: "300",
        maxEta: "30",
        jainOnly: true,
      });
      expect(sp.get("city")).toBe("Mumbai");
      expect(sp.get("cuisine")).toBe("South Indian");
      expect(sp.get("query")).toBe("dosa");
      expect(sp.get("max_price_rupees")).toBe("300");
      expect(sp.get("max_eta_minutes")).toBe("30");
      expect(sp.get("jain_only")).toBe("true");
      expect(sp.get("limit")).toBe("12");
    });

    it("sanitizes and persists restaurant filters to sessionStorage", () => {
      const sanitized = sanitizeRestaurantFilters({
        city: "Delhi",
        cuisine: "Chinese",
        query: "noodles",
        maxPrice: "400",
        maxEta: "45",
        jainOnly: false,
      });
      expect(sanitized.city).toBe("Delhi");
      expect(sanitized.cuisine).toBe("Chinese");
      expect(sanitized.query).toBe("noodles");
      expect(sanitized.maxPrice).toBe("400");
      expect(sanitized.maxEta).toBe("45");
      expect(sanitized.jainOnly).toBe(false);

      const storage: Record<string, string> = {};
      const sessionStorage = {
        getItem: (k: string) => storage[k] ?? null,
        setItem: (k: string, v: string) => { storage[k] = v; },
      } as Storage;
      saveRestaurantFilters(
        sessionStorage,
        { city: "Pune", cuisine: "", query: "", maxPrice: "", maxEta: "", jainOnly: false }
      );
      expect(storage[RESTAURANT_FILTERS_STORAGE_KEY]).toContain("Pune");

      const prevWindow = (globalThis as any).window;
      try {
        (globalThis as any).window = { sessionStorage };
        const readBack = readStoredRestaurantFilters("Bengaluru");
        expect(readBack.city).toBe("Pune");
      } finally {
        (globalThis as any).window = prevWindow;
      }
    });

    it("falls back to defaults when sessionStorage is corrupted", () => {
      const result = parseRestaurantFilters("{invalid json}", "Bengaluru");
      expect(result.city).toBe("Bengaluru");
      expect(result.cuisine).toBe("");
      expect(result.jainOnly).toBe(false);
    });
  });

  describe("Workflow 3: Cart mutations (add/update/remove)", () => {
    it("adds a veg dish to cart and returns updated cart view", async () => {
      seedCommon();

      const cart = await addToCart(PROFILE, { dish_id: "d1", quantity: 2 });

      expect(cart.id).toBeDefined();
      expect(cart.user_id).toBe("user-1");
      expect(cart.restaurant?.id).toBe("r1");
      expect(cart.version).toBeGreaterThanOrEqual(1);
      expect(cart.items.length).toBe(1);
      expect(cart.items[0].dish_id).toBe("d1");
      expect(cart.items[0].quantity).toBe(2);
      expect(cart.items[0].dish_name).toBe("Masala Dosa");
      expect(cart.items[0].line_total_paise).toBe(24000);
      expect(cart.subtotal_paise).toBe(24000);
      expect(cart.total_paise).toBeGreaterThan(0);
    });

    it("rejects non-veg dish for veg profile", async () => {
      seedCommon();
      mock.state.tables.dishes = [DISH_NONVEG];

      await expect(addToCart(PROFILE, { dish_id: "d2", quantity: 1 })).rejects.toMatchObject({
        code: "DIET_VIOLATION",
      });
    });

    it("rejects dish with restricted allergen", async () => {
      seedCommon();
      mock.state.tables.dishes = [DISH_PEANUT];

      await expect(addToCart(PROFILE, { dish_id: "d3", quantity: 1 })).rejects.toMatchObject({
        code: "ALLERGEN_VIOLATION",
      });
    });

    it("updates cart item quantity", async () => {
      seedCommon();

      const added = await addToCart(PROFILE, { dish_id: "d1", quantity: 1 });
      const cart = await updateCartItemQuantity(PROFILE, "d1", 3);

      expect(cart.items[0].quantity).toBe(3);
      expect(cart.items[0].line_total_paise).toBe(36000);
      expect(cart.version).toBeGreaterThan(1);
    });

    it("removes cart item by setting quantity to 0", async () => {
      seedCommon();

      await addToCart(PROFILE, { dish_id: "d1", quantity: 1 });
      await updateCartItemQuantity(PROFILE, "d1", 0);

      const cart = await viewCart(PROFILE);
      expect(cart.items.length).toBe(0);
      expect(cart.subtotal_paise).toBe(0);
      expect(cart.total_paise).toBe(0);
    });

    it("prevents stale cart state from overwriting newer state (version guard)", () => {
      const currentState = {
        profile: PROFILE,
        cart: { id: "cart-1", version: 5, items: [], subtotal_paise: 0, total_paise: 0 },
        authLoading: false,
        cartLoading: true,
        authError: null,
        cartError: null,
      } as any;

      const staleCart = { id: "cart-1", version: 3, items: [], subtotal_paise: 0, total_paise: 0 } as any;
      const result = applyCartUpdate(currentState, staleCart);
      expect(result.cart!.version).toBe(5);

      const freshCart = { id: "cart-1", version: 6, items: [], subtotal_paise: 0, total_paise: 0 } as any;
      const result2 = applyCartUpdate(currentState, freshCart);
      expect(result2.cart!.version).toBe(6);
    });
  });

  describe("Workflow 4: Checkout preview and confirmation", () => {
    it("preview safety check passes for valid veg cart", async () => {
      seedCommon();

      await addToCart(PROFILE, { dish_id: "d1", quantity: 1 });
      const cart = await addToCart(PROFILE, { dish_id: "d1", quantity: 1 });

      const safety = validateCartSafety(cart, PROFILE);
      expect(safety.passed).toBe(true);
      expect(safety.violations.length).toBe(0);
    });

    it("preview is invalidated when cart changes externally", () => {
      const cartV1 = { id: "cart-1", version: 1, items: [], subtotal_paise: 0, total_paise: 0 } as any;
      const cartV2 = { id: "cart-1", version: 2, items: [], subtotal_paise: 0, total_paise: 0 } as any;

      const key1 = cartSnapshotKey(cartV1);
      const key2 = cartSnapshotKey(cartV2);
      expect(key1).not.toBe(key2);

      expect(
        shouldInvalidatePreviewOnCartChange({
          previousCartKey: key1,
          nextCartKey: key2,
          expectedPreviewCartKey: null,
        })
      ).toBe(true);

      expect(
        shouldInvalidatePreviewOnCartChange({
          previousCartKey: key1,
          nextCartKey: key2,
          expectedPreviewCartKey: key2,
        })
      ).toBe(false);
    });
  });

  describe("Workflow 6: Profile and Memory edits", () => {
    it("saves profile updates and refreshes cart", async () => {
      seedCommon();

      let sharedProfile: UserProfile | null = PROFILE;
      let calls: string[] = [];

      const result = await saveProfileAndRefreshCart({
        values: {
          name: "Asha Updated",
          city: "Mumbai",
          address: "2nd Street",
          diet: "veg",
          allergens: ["peanut"],
          budget: 600,
        },
        setProfile: (next) => {
          calls.push("setProfile");
          sharedProfile = next;
        },
        refreshCart: async () => {
          calls.push("refreshCart");
          return { id: "cart-1", version: 2 } as any;
        },
        fetchImpl: (async (url: RequestInfo | URL, init?: RequestInit) => {
          calls.push("profile-patch");
          expect(String(url)).toBe("/api/profile");
          expect(init?.method).toBe("PATCH");
          const body = JSON.parse(String(init?.body));
          expect(body.city).toBe("Mumbai");
          expect(body.default_budget_rupees).toBe(600);
          return {
            ok: true,
            json: async () => ({ profile: { ...PROFILE, city: "Mumbai", default_budget_paise: 60000 } }),
          } as Response;
        }) as typeof fetch,
      });

      expect(calls).toEqual(["profile-patch", "setProfile", "refreshCart"]);
      expect(result.city).toBe("Mumbai");
      expect(sharedProfile?.city).toBe("Mumbai");
    });

    it("does not overwrite state when profile update fails", async () => {
      seedCommon();

      let sharedProfile: UserProfile | null = PROFILE;
      let refreshCalled = false;

      await expect(
        saveProfileAndRefreshCart({
          values: {
            name: PROFILE.name,
            city: "Invalid City!",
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
            return null;
          },
          fetchImpl: (async () => ({
            ok: false,
            json: async () => ({ message: "Invalid city" }),
          })) as unknown as typeof fetch,
        })
      ).rejects.toThrow("Invalid city");

      expect(refreshCalled).toBe(false);
      expect(sharedProfile).toEqual(PROFILE);
    });
  });

  describe("Workflow 7: Group orders - create, join, add items", () => {
    it("creates a group order and returns view with organizer as member", async () => {
      seedCommon();
      mock.state.tables.group_orders = [];
      mock.state.tables.group_order_members = [];
      mock.state.tables.group_order_items = [];

      const group = await createGroupOrder(PROFILE, {
        title: "Team Lunch",
        budget_rupees: 1500,
      });

      expect(group.id).toBeDefined();
      expect(group.invite_code).toMatch(/^grp_/);
      expect(group.title).toBe("Team Lunch");
      expect(group.city).toBe("Bengaluru");
      expect(group.status).toBe("OPEN");
      expect(group.organizer_id).toBe("user-1");
      expect(group.members.length).toBe(1);
      expect(group.members[0].role).toBe("ORGANIZER");
      expect(group.members[0].user_id).toBe("user-1");
    });

    it("rejects joining a closed group order", async () => {
      seedCommon();
      mock.state.tables.group_orders = [
        {
          id: "g1",
          invite_code: "grp_closed",
          title: "Closed Group",
          city: "Bengaluru",
          status: "PLACED",
          organizer_id: "user-1",
          budget_paise: null,
          version: 1,
          placed_order_id: null,
          restaurant_id: null,
        },
      ];
      mock.state.tables.group_order_members = [];
      mock.state.tables.restaurants = [];
      mock.state.tables.dishes = [];

      await expect(
        joinGroupOrderByInvite(PROFILE, "grp_closed")
      ).rejects.toMatchObject({
        code: "GROUP_CLOSED",
      });
    });

    it("adds a dish to group order and updates combined allergens", async () => {
      seedCommon();
      mock.state.tables.group_orders = [
        {
          id: "g1",
          invite_code: "grp_abc123",
          title: "Team Lunch",
          city: "Bengaluru",
          status: "OPEN",
          organizer_id: "user-1",
          budget_paise: 150000,
          version: 1,
          placed_order_id: null,
          restaurant_id: "r1",
        },
      ];
      mock.state.tables.group_order_members = [
        {
          id: "m1",
          group_order_id: "g1",
          user_id: "user-1",
          role: "ORGANIZER",
          diet: "veg",
          allergens: ["peanut"],
        },
        {
          id: "m2",
          group_order_id: "g1",
          user_id: "user-2",
          role: "MEMBER",
          diet: "jain",
          allergens: ["dairy"],
        },
      ];
      mock.state.tables.group_order_items = [];

      const group = await addGroupOrderItem("g1", PROFILE, { dish_id: "d4", quantity: 1 });

      expect(group.items.length).toBe(1);
      expect(group.items[0].dish_id).toBe("d4");
      expect(group.combined_allergens).toContain("dairy");
      expect(group.combined_allergens).toContain("peanut");
      expect(group.strictest_member_diet).toBe("jain");
    });
  });
});

// All tests complete.
