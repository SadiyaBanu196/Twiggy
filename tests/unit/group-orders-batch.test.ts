import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
type Filter = { op: "eq" | "in"; col: string; value: unknown };

const mock = vi.hoisted(() => {
  const state: {
    tables: Record<string, Row[]>;
    queries: Array<{ table: string; filters: Filter[] }>;
  } = {
    tables: {
      profiles: [],
      group_orders: [],
      group_order_members: [],
      group_order_items: [],
      restaurants: [],
      dishes: [],
    },
    queries: [],
  };

  function from(table: string) {
    const filters: Filter[] = [];
    let selectedColumns = "";

    const execute = () => {
      state.queries.push({
        table,
        filters: filters.map((f) => ({ ...f })),
      });

      let rows = (state.tables[table] ?? []).filter((row) =>
        filters.every((filter) => {
          if (filter.op === "eq") return row[filter.col] === filter.value;
          return (filter.value as unknown[]).includes(row[filter.col]);
        })
      );

      if (
        table === "group_order_members" &&
        selectedColumns.includes("profiles(name)")
      ) {
        rows = rows.map((row) => {
          const profile = state.tables.profiles.find(
            (p) => p.id === row.user_id
          );
          return {
            ...row,
            profiles: profile ? { name: profile.name } : null,
          };
        });
      }

      return { data: rows, error: null };
    };

    const chain = {
      select(columns: string) {
        selectedColumns = columns;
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
      async maybeSingle() {
        const { data, error } = execute();
        return { data: data[0] ?? null, error };
      },
      async single() {
        const { data, error } = execute();
        return { data: data[0] ?? null, error };
      },
      then(
        resolve: (value: unknown) => unknown,
        reject?: (reason: unknown) => unknown
      ) {
        return Promise.resolve(execute()).then(resolve, reject);
      },
    };

    return chain;
  }

  return { state, client: { from } };
});

vi.mock("@/lib/database/supabase", () => ({
  getSupabaseAdmin: () => mock.client,
}));

import {
  getGroupOrderView,
  listUserGroupOrders,
} from "@/lib/group-orders/group-order-service";

function makeRestaurant(
  id: string,
  name: string,
  lat: number,
  lng: number
): Row {
  return {
    id,
    name,
    city: "Bengaluru",
    cuisine: "South Indian",
    description: "Test restaurant",
    lat,
    lng,
    rating: 4.5,
    open_hours: "09:00-23:00",
    is_open: true,
    price_band: 2,
  };
}

function makeDish(
  id: string,
  restaurantId: string,
  name: string,
  pricePaise: number,
  prepMinutes: number
): Row {
  return {
    id,
    restaurant_id: restaurantId,
    name,
    veg_type: "veg",
    jain_friendly: true,
    spice_level: 2,
    allergens: ["dairy"],
    price_paise: pricePaise,
    prep_minutes: prepMinutes,
    rating: 4.4,
    is_available: true,
  };
}

function seedData() {
  mock.state.tables = {
    profiles: [
      { id: "user-1", name: "Asha" },
      { id: "user-2", name: "Ravi" },
      { id: "user-3", name: "Meera" },
      { id: "user-4", name: "Other" },
    ],
    group_orders: [
      {
        id: "g1",
        invite_code: "grp_1",
        title: "Team Lunch",
        city: "Bengaluru",
        status: "OPEN",
        organizer_id: "user-1",
        budget_paise: 150000,
        version: 3,
        placed_order_id: null,
        restaurant_id: "r1",
      },
      {
        id: "g2",
        invite_code: "grp_2",
        title: "Friday Dinner",
        city: "Bengaluru",
        status: "OPEN",
        organizer_id: "user-3",
        budget_paise: 200000,
        version: 2,
        placed_order_id: null,
        restaurant_id: "r1",
      },
      {
        id: "g3",
        invite_code: "grp_3",
        title: "Empty Plan",
        city: "Mumbai",
        status: "OPEN",
        organizer_id: "user-1",
        budget_paise: null,
        version: 1,
        placed_order_id: null,
        restaurant_id: null,
      },
      {
        id: "g4",
        invite_code: "grp_4",
        title: "Other User Group",
        city: "Delhi",
        status: "OPEN",
        organizer_id: "user-4",
        budget_paise: null,
        version: 1,
        placed_order_id: null,
        restaurant_id: null,
      },
    ],
    group_order_members: [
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
      {
        id: "m3",
        group_order_id: "g2",
        user_id: "user-1",
        role: "MEMBER",
        diet: "veg",
        allergens: ["peanut"],
      },
      {
        id: "m4",
        group_order_id: "g2",
        user_id: "user-3",
        role: "ORGANIZER",
        diet: "eggetarian",
        allergens: ["gluten"],
      },
      {
        id: "m5",
        group_order_id: "g3",
        user_id: "user-1",
        role: "ORGANIZER",
        diet: "veg",
        allergens: [],
      },
      {
        id: "m6",
        group_order_id: "g4",
        user_id: "user-4",
        role: "ORGANIZER",
        diet: "nonveg",
        allergens: [],
      },
    ],
    group_order_items: [
      {
        id: "gi1",
        group_order_id: "g1",
        member_user_id: "user-1",
        dish_id: "d1",
        quantity: 2,
        unit_price_paise: 22000,
      },
      {
        id: "gi2",
        group_order_id: "g1",
        member_user_id: "user-2",
        dish_id: "d2",
        quantity: 1,
        unit_price_paise: 18000,
      },
      {
        id: "gi3",
        group_order_id: "g2",
        member_user_id: "user-3",
        dish_id: "d3",
        quantity: 1,
        unit_price_paise: 25000,
      },
      {
        id: "gi4",
        group_order_id: "g2",
        member_user_id: "user-1",
        dish_id: "d1",
        quantity: 3,
        unit_price_paise: 22000,
      },
    ],
    restaurants: [
      makeRestaurant("r1", "Spice Route", 12.9716, 77.5946),
      makeRestaurant("r2", "Coastal Bowl", 12.9611, 77.6387),
    ],
    dishes: [
      makeDish("d1", "r1", "Paneer Dosa", 22000, 18),
      makeDish("d2", "r1", "Jain Thali", 18000, 25),
      makeDish("d3", "r1", "Egg Curry", 25000, 20),
      makeDish("d4", "r2", "Veg Pulao", 17000, 15),
    ],
  };
}

describe("listUserGroupOrders batching", () => {
  beforeEach(() => {
    seedData();
    mock.state.queries = [];
  });

  it("matches getGroupOrderView response parity for every group", async () => {
    const expected = [];
    for (const groupId of ["g1", "g2", "g3"]) {
      expected.push(await getGroupOrderView(groupId, "user-1"));
    }

    mock.state.queries = [];
    const actual = await listUserGroupOrders("user-1");

    expect(actual).toEqual(expected);
    expect(actual.map((group) => group.id)).toEqual(["g1", "g2", "g3"]);
    expect(actual.some((group) => group.id === "g4")).toBe(false);
    expect(actual[0].combined_allergens).toEqual(["dairy", "peanut"]);
    expect(actual[1].combined_allergens).toEqual(["gluten", "peanut"]);
    expect(actual[0].strictest_member_diet).toBe("jain");
    expect(actual[1].strictest_member_diet).toBe("veg");
    expect(actual[0].subtotal_paise).toBe(62000);
    expect(actual[0].tax_paise).toBe(3100);
    expect(actual[0].total_paise).toBeGreaterThan(0);
    expect(actual[0].eta_minutes).not.toBeNull();
    expect(actual[2].restaurant).toBeNull();
    expect(actual[2].items).toEqual([]);
    expect(actual[2].eta_minutes).toBeNull();
  });

  it("uses a fixed number of batched queries instead of per-group queries", async () => {
    await listUserGroupOrders("user-1");

    const queries = mock.state.queries;
    expect(queries).toHaveLength(6);

    const byTable = (table: string) =>
      queries.filter((query) => query.table === table);

    expect(byTable("group_order_members")).toHaveLength(2);
    expect(byTable("group_orders")).toHaveLength(1);
    expect(byTable("group_order_items")).toHaveLength(1);
    expect(byTable("restaurants")).toHaveLength(1);
    expect(byTable("dishes")).toHaveLength(1);

    const groupOrdersQuery = byTable("group_orders")[0];
    expect(groupOrdersQuery.filters).toContainEqual({
      op: "in",
      col: "id",
      value: ["g1", "g2", "g3"],
    });

    const batchMembersQuery = byTable("group_order_members").find((query) =>
      query.filters.some((f) => f.op === "in" && f.col === "group_order_id")
    );
    expect(batchMembersQuery?.filters).toContainEqual({
      op: "in",
      col: "group_order_id",
      value: ["g1", "g2", "g3"],
    });

    const batchItemsQuery = byTable("group_order_items")[0];
    expect(batchItemsQuery.filters).toContainEqual({
      op: "in",
      col: "group_order_id",
      value: ["g1", "g2", "g3"],
    });

    // No per-group getGroupOrderView lookup path was used.
    expect(
      queries.some(
        (query) =>
          query.table === "group_orders" &&
          query.filters.some((f) => f.op === "eq" && f.col === "id")
      )
    ).toBe(false);
  });

  it("returns an empty list without extra queries when the user has no groups", async () => {
    const result = await listUserGroupOrders("user-with-no-groups");

    expect(result).toEqual([]);
    expect(mock.state.queries).toHaveLength(1);
    expect(mock.state.queries[0]).toMatchObject({
      table: "group_order_members",
    });
  });
});
