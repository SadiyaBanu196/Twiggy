import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
type Filter = { op: "eq" | "in"; col: string; value: unknown };
type QueryLog = { table: string; op: "select" | "insert" | "update"; filters: Filter[] };

const mock = vi.hoisted(() => {
  const state = {
    tables: {
      orders: [] as Row[],
      order_items: [] as Row[],
      order_status_history: [] as Row[],
      restaurants: [] as Row[],
    },
    queries: [] as QueryLog[],
    historySeq: 0,
    clockMs: 0,
  };

  function matches(row: Row, filters: Filter[]) {
    return filters.every((filter) => {
      if (filter.op === "eq") return row[filter.col] === filter.value;
      return (filter.value as unknown[]).includes(row[filter.col]);
    });
  }

  function from(table: string) {
    let mode: "select" | "insert" | "update" = "select";
    let columns = "";
    let payload: Row | Row[] | null = null;
    const filters: Filter[] = [];
    let orderBy: { col: string; ascending: boolean } | null = null;
    let limitCount: number | null = null;

    const execute = () => {
      state.queries.push({
        table,
        op: mode,
        filters: filters.map((filter) => ({ ...filter })),
      });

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

      let rows = state.tables[table as keyof typeof state.tables]
        .filter((row) => matches(row, filters))
        .map((row) => ({ ...row }));

      if (table === "orders" && columns.includes("restaurants(name)")) {
        rows = rows.map((row) => {
          const restaurant = state.tables.restaurants.find(
            (r) => r.id === row.restaurant_id
          );
          return {
            ...row,
            restaurants: restaurant ? { name: restaurant.name } : null,
          };
        });
      }
      if (table === "orders" && columns === "id") {
        rows = rows.map((row) => ({ id: row.id }));
      }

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

      return { data: rows, error: null };
    };

    const chain = {
      select(cols: string) {
        columns = cols;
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
      limit(count: number) {
        limitCount = count;
        return chain;
      },
      async maybeSingle() {
        const result = execute();
        return { data: result.data[0] ?? null, error: result.error };
      },
      async single() {
        const result = execute();
        return { data: result.data[0] ?? null, error: result.error };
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
  getOrderById,
  listUserOrders,
  syncOrderProgression,
} from "@/lib/commerce/order-service";

const BASE_TIME = Date.parse("2026-03-01T12:00:00.000Z");
const HISTORY_SEED_START = Date.parse("2026-03-01T09:00:00.000Z");
const HISTORY_INSERT_CLOCK = Date.parse("2026-03-01T10:00:00.000Z");
const USER_ORDER_IDS = ["o1", "o7", "o2", "o3", "o4", "o5", "o6"];

function isoSecondsAgo(seconds: number) {
  return new Date(BASE_TIME - seconds * 1000).toISOString();
}

function makeOrderRow(
  id: string,
  userId: string,
  status: string,
  secondsAgo: number,
  overrides: Row = {}
): Row {
  return {
    id,
    user_id: userId,
    restaurant_id: "r1",
    group_order_id: null,
    status,
    subtotal_paise: 20000,
    delivery_fee_paise: 3000,
    tax_paise: 1000,
    total_paise: 24000,
    eta_minutes: 30,
    delivery_address: "1 Main St",
    delivery_city: "Bengaluru",
    placed_at: isoSecondsAgo(secondsAgo),
    cancelled_at: status === "CANCELLED" ? isoSecondsAgo(secondsAgo - 5) : null,
    delivered_at: status === "DELIVERED" ? isoSecondsAgo(secondsAgo - 100) : null,
    ...overrides,
  };
}

function seedData() {
  mock.state.queries = [];
  mock.state.historySeq = 0;
  mock.state.clockMs = HISTORY_INSERT_CLOCK;

  let historyId = 0;
  const history = (orderId: string, statuses: string[]): Row[] =>
    statuses.map((status) => {
      historyId += 1;
      return {
        id: `seed-h-${historyId}`,
        order_id: orderId,
        status,
        note: `${status} note`,
        created_at: new Date(HISTORY_SEED_START + historyId * 1000).toISOString(),
      };
    });

  mock.state.tables = {
    restaurants: [{ id: "r1", name: "Spice Route" }],
    orders: [
      makeOrderRow("o1", "user-1", "PLACED", 5, {
        subtotal_paise: 15000,
        delivery_fee_paise: 2500,
        tax_paise: 750,
        total_paise: 18250,
        eta_minutes: 28,
        delivery_address: "12 Residency Rd",
      }),
      makeOrderRow("o7", "user-1", "ACCEPTED", 20),
      makeOrderRow("o2", "user-1", "PLACED", 50, {
        subtotal_paise: 18000,
        total_paise: 22000,
      }),
      makeOrderRow("o3", "user-1", "PREPARING", 100, {
        subtotal_paise: 30000,
        total_paise: 34000,
      }),
      makeOrderRow("o4", "user-1", "PLACED", 200, {
        subtotal_paise: 12000,
        total_paise: 16000,
      }),
      makeOrderRow("o5", "user-1", "DELIVERED", 300),
      makeOrderRow("o6", "user-1", "CANCELLED", 310),
      makeOrderRow("o8", "user-2", "PLACED", 400),
    ],
    order_items: [
      {
        id: "item-1",
        order_id: "o1",
        dish_id: "d1",
        dish_name: "Masala Dosa",
        quantity: 2,
        unit_price_paise: 7500,
        line_total_paise: 15000,
        ordered_by_user_id: "user-1",
      },
      {
        id: "item-2",
        order_id: "o2",
        dish_id: "d2",
        dish_name: "Idli Vada",
        quantity: 1,
        unit_price_paise: 18000,
        line_total_paise: 18000,
        ordered_by_user_id: "user-1",
      },
      {
        id: "item-3",
        order_id: "o4",
        dish_id: "d3",
        dish_name: "Paneer Bowl",
        quantity: 1,
        unit_price_paise: 12000,
        line_total_paise: 12000,
        ordered_by_user_id: "user-1",
      },
    ],
    order_status_history: [
      ...history("o1", ["PLACED"]),
      ...history("o7", ["PLACED", "ACCEPTED"]),
      ...history("o2", ["PLACED"]),
      ...history("o3", ["PLACED", "ACCEPTED", "PREPARING"]),
      ...history("o4", ["PLACED", "ACCEPTED", "PREPARING"]),
      ...history("o5", [
        "PLACED",
        "ACCEPTED",
        "PREPARING",
        "OUT_FOR_DELIVERY",
        "DELIVERED",
      ]),
      ...history("o6", ["PLACED", "CANCELLED"]),
      ...history("o8", ["PLACED"]),
    ],
  };
}

function historyStatuses(orderId: string): string[] {
  return mock.state.tables.order_status_history
    .filter((row) => row.order_id === orderId)
    .map((row) => row.status as string);
}

describe("listUserOrders batching", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(BASE_TIME));
    seedData();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("matches the sequential getOrderById response for every order", async () => {
    const expected = [];
    for (const orderId of USER_ORDER_IDS) {
      expected.push(await getOrderById("user-1", orderId));
    }

    seedData();
    const actual = await listUserOrders("user-1");

    expect(actual).toEqual(expected);
    expect(actual.map((order) => order.id)).toEqual(USER_ORDER_IDS);
    expect(actual.some((order) => order.id === "o8")).toBe(false);

    const byId = new Map(actual.map((order) => [order.id, order]));
    expect(byId.get("o1")).toMatchObject({
      restaurant_name: "Spice Route",
      status: "PLACED",
      subtotal_paise: 15000,
      delivery_fee_paise: 2500,
      tax_paise: 750,
      total_paise: 18250,
      eta_minutes: 28,
      delivery_address: "12 Residency Rd",
    });
    expect(byId.get("o1")?.items).toHaveLength(1);
    expect(byId.get("o1")?.items?.[0]).toMatchObject({
      dish_name: "Masala Dosa",
      line_total_paise: 15000,
    });
    expect(byId.get("o2")?.status).toBe("PREPARING");
    expect(byId.get("o3")?.status).toBe("OUT_FOR_DELIVERY");
    expect(byId.get("o4")?.status).toBe("DELIVERED");
    expect(byId.get("o4")?.delivered_at).toBe(new Date(BASE_TIME).toISOString());
    expect(byId.get("o1")?.history?.map((h) => h.status)).toEqual(["PLACED"]);
    expect(byId.get("o2")?.history?.map((h) => h.status)).toEqual([
      "PLACED",
      "ACCEPTED",
      "PREPARING",
    ]);
    expect(byId.get("o4")?.history?.map((h) => h.status)).toEqual([
      "PLACED",
      "ACCEPTED",
      "PREPARING",
      "OUT_FOR_DELIVERY",
      "DELIVERED",
    ]);
  });

  it("persists progression transitions and only missing history milestones", async () => {
    const initialHistoryCount = mock.state.tables.order_status_history.length;
    const result = await listUserOrders("user-1");

    const ordersById = new Map(
      mock.state.tables.orders.map((order) => [order.id, order])
    );
    expect(ordersById.get("o1")?.status).toBe("PLACED");
    expect(ordersById.get("o7")?.status).toBe("ACCEPTED");
    expect(ordersById.get("o2")?.status).toBe("PREPARING");
    expect(ordersById.get("o2")?.delivered_at).toBeNull();
    expect(ordersById.get("o3")?.status).toBe("OUT_FOR_DELIVERY");
    expect(ordersById.get("o4")?.status).toBe("DELIVERED");
    expect(ordersById.get("o4")?.delivered_at).toBe(
      new Date(BASE_TIME).toISOString()
    );
    expect(ordersById.get("o5")?.status).toBe("DELIVERED");
    expect(ordersById.get("o6")?.status).toBe("CANCELLED");

    expect(historyStatuses("o1")).toEqual(["PLACED"]);
    expect(historyStatuses("o2")).toEqual(["PLACED", "ACCEPTED", "PREPARING"]);
    expect(historyStatuses("o3")).toEqual([
      "PLACED",
      "ACCEPTED",
      "PREPARING",
      "OUT_FOR_DELIVERY",
    ]);
    expect(historyStatuses("o4")).toEqual([
      "PLACED",
      "ACCEPTED",
      "PREPARING",
      "OUT_FOR_DELIVERY",
      "DELIVERED",
    ]);
    expect(historyStatuses("o5")).toHaveLength(5);
    expect(historyStatuses("o6")).toEqual(["PLACED", "CANCELLED"]);
    // No duplicate rows were created for already-recorded statuses.
    expect(historyStatuses("o7")).toEqual(["PLACED", "ACCEPTED"]);
    expect(mock.state.tables.order_status_history).toHaveLength(
      initialHistoryCount + 5
    );

    expect(result.find((order) => order.id === "o4")?.history?.map((h) => h.status)).toEqual([
      "PLACED",
      "ACCEPTED",
      "PREPARING",
      "OUT_FOR_DELIVERY",
      "DELIVERED",
    ]);
  });

  it("is idempotent on a subsequent listing and performs only batched reads", async () => {
    const first = await listUserOrders("user-1");
    const historyCount = mock.state.tables.order_status_history.length;
    mock.state.queries = [];

    const second = await listUserOrders("user-1");

    expect(second).toEqual(first);
    expect(mock.state.tables.order_status_history).toHaveLength(historyCount);
    expect(mock.state.queries.every((query) => query.op === "select")).toBe(true);
    expect(mock.state.queries).toHaveLength(3);
  });

  it("uses a fixed number of batched queries instead of per-order queries", async () => {
    await listUserOrders("user-1");

    const selects = mock.state.queries.filter((query) => query.op === "select");
    expect(selects.filter((query) => query.table === "orders")).toHaveLength(1);
    expect(selects.filter((query) => query.table === "order_items")).toHaveLength(1);
    expect(
      selects.filter((query) => query.table === "order_status_history")
    ).toHaveLength(2);
    expect(selects).toHaveLength(4);
    expect(
      selects.some(
        (query) =>
          query.table === "orders" &&
          query.filters.some((filter) => filter.op === "eq" && filter.col === "id")
      )
    ).toBe(false);

    const orderListQuery = selects.find((query) => query.table === "orders");
    expect(orderListQuery?.filters).toContainEqual({
      op: "eq",
      col: "user_id",
      value: "user-1",
    });

    seedData();
    for (const order of mock.state.tables.orders) {
      if (order.status !== "DELIVERED" && order.status !== "CANCELLED") {
        order.status = "DELIVERED";
      }
    }
    mock.state.queries = [];

    await listUserOrders("user-1");

    expect(mock.state.queries).toHaveLength(3);
    expect(mock.state.queries.every((query) => query.op === "select")).toBe(true);
  });

  it("keeps standalone syncOrderProgression behavior and idempotency intact", async () => {
    await syncOrderProgression("o2");
    const o2 = mock.state.tables.orders.find((order) => order.id === "o2");
    expect(o2?.status).toBe("PREPARING");
    expect(o2?.delivered_at).toBeNull();
    expect(historyStatuses("o2")).toEqual(["PLACED", "ACCEPTED", "PREPARING"]);

    const historyCount = mock.state.tables.order_status_history.length;
    await syncOrderProgression("o2");
    expect(mock.state.tables.order_status_history).toHaveLength(historyCount);

    await syncOrderProgression("o4");
    const o4 = mock.state.tables.orders.find((order) => order.id === "o4");
    expect(o4?.status).toBe("DELIVERED");
    expect(o4?.delivered_at).toBe(new Date(BASE_TIME).toISOString());

    await expect(syncOrderProgression("missing-order")).resolves.toBeUndefined();
  });
});
