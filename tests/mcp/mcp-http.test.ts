import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import {
  StreamableHTTPClientTransport,
  StreamableHTTPError,
} from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { hashApiToken } from "@/lib/auth/session";
import type { Dish, Restaurant, UserProfile } from "@/types";

interface ApiTokenRecord {
  user_id: string;
  token_hash: string;
  expires_at: string;
  revoked_at: string | null;
}

const VALID_TOKEN = "tg_http_test_valid_token_001";
const EXPIRED_TOKEN = "tg_http_test_expired_token_002";
const REVOKED_TOKEN = "tg_http_test_revoked_token_003";

const testProfile: UserProfile = {
  id: "00000000-0000-0000-0000-000000000101",
  name: "HTTP Test User",
  email: "http-test@twiggy.local",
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

const mockStore = vi.hoisted(() => ({
  restaurants: [] as Restaurant[],
  dishes: [] as Dish[],
  profiles: [] as UserProfile[],
  apiTokens: [] as ApiTokenRecord[],
}));

vi.mock("@/lib/database/supabase", () => {
  function makeChain(table: string) {
    const filters: Array<{
      type: "eq" | "in" | "ilike" | "gte";
      col: string;
      val: unknown;
    }> = [];
    let sortCol: string | null = null;
    let sortAsc = true;

    const chain: Record<string, unknown> = {
      select: () => chain,
      eq: (col: string, val: unknown) => {
        filters.push({ type: "eq", col, val });
        return chain;
      },
      in: (col: string, val: unknown[]) => {
        filters.push({ type: "in", col, val });
        return chain;
      },
      ilike: (col: string, pattern: string) => {
        filters.push({ type: "ilike", col, val: pattern });
        return chain;
      },
      gte: (col: string, val: unknown) => {
        filters.push({ type: "gte", col, val });
        return chain;
      },
      order: (col: string, opts?: { ascending?: boolean }) => {
        sortCol = col;
        sortAsc = opts?.ascending !== false;
        return resolveRows();
      },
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
      if (table === "restaurants") {
        rows = mockStore.restaurants.map((r) => ({ ...r }));
      } else if (table === "dishes") {
        rows = mockStore.dishes.map((d) => ({ ...d }));
      } else if (table === "profiles") {
        rows = mockStore.profiles.map((p) => ({ ...p }));
      } else if (table === "api_tokens") {
        rows = mockStore.apiTokens.map((t) => ({ ...t }));
      }

      const filtered = rows.filter((row) => {
        for (const f of filters) {
          if (f.type === "eq") {
            if (row[f.col] !== f.val) return false;
          } else if (f.type === "in") {
            const arr = f.val as unknown[];
            if (!arr.includes(row[f.col])) return false;
          } else if (f.type === "ilike") {
            const pattern = String(f.val).toLowerCase();
            const actual = String(row[f.col] ?? "").toLowerCase();
            if (pattern.startsWith("%") && pattern.endsWith("%")) {
              if (!actual.includes(pattern.slice(1, -1))) return false;
            } else if (actual !== pattern.replace(/%/g, "")) {
              return false;
            }
          } else if (f.type === "gte") {
            if (Number(row[f.col]) < Number(f.val)) return false;
          }
        }
        return true;
      });

      if (sortCol) {
        const col = sortCol;
        filtered.sort((a, b) => {
          const av = Number(a[col] ?? 0);
          const bv = Number(b[col] ?? 0);
          return sortAsc ? av - bv : bv - av;
        });
      }

      return filtered;
    }

    function resolveRows() {
      return Promise.resolve({ data: filterRows(), error: null });
    }

    return chain;
  }

  return {
    getSupabaseAdmin: () => ({
      from: (table: string) => makeChain(table),
      auth: {
        getUser: async () => ({
          data: { user: null },
          error: { message: "Invalid JWT" },
        }),
      },
    }),
    createSupabaseServerClient: async () => ({
      auth: {
        getUser: async () => ({
          data: { user: null },
          error: null,
        }),
      },
    }),
  };
});

import { DELETE as mcpDelete, GET as mcpGet, POST as mcpPost } from "@/app/mcp/route";

async function readNodeRequestBody(req: http.IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

function createMcpHttpServer(): http.Server {
  return http.createServer(async (req, res) => {
    const reqUrl = new URL(req.url ?? "/", `http://${req.headers.host ?? "127.0.0.1"}`);
    if (reqUrl.pathname !== "/mcp") {
      res.writeHead(404, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Not Found" }));
      return;
    }

    const headers = new Headers();
    for (const [key, value] of Object.entries(req.headers)) {
      if (Array.isArray(value)) {
        for (const v of value) headers.append(key, v);
      } else if (value !== undefined) {
        headers.set(key, value);
      }
    }

    const method = (req.method ?? "GET").toUpperCase();
    const bodyBuf =
      method === "GET" || method === "HEAD"
        ? undefined
        : await readNodeRequestBody(req);

    const webReq = new Request(reqUrl.toString(), {
      method,
      headers,
      body: bodyBuf && bodyBuf.length > 0 ? new Uint8Array(bodyBuf) : undefined,
    });

    let webRes: Response;
    if (method === "POST") {
      webRes = await mcpPost(webReq);
    } else if (method === "GET") {
      webRes = await mcpGet(webReq);
    } else if (method === "DELETE") {
      webRes = await mcpDelete(webReq);
    } else {
      res.writeHead(405, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Method Not Allowed" }));
      return;
    }

    const outHeaders: Record<string, string> = {};
    webRes.headers.forEach((value, key) => {
      outHeaders[key] = value;
    });
    res.writeHead(webRes.status, outHeaders);

    if (!webRes.body) {
      res.end();
      return;
    }

    const reader = webRes.body.getReader();
    const onClose = () => {
      void reader.cancel().catch(() => {});
    };
    req.on("close", onClose);

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          res.write(Buffer.from(value));
        }
      }
    } catch {
      // Connection closed by client abort (e.g. SSE teardown)
    } finally {
      req.off("close", onClose);
      if (!res.writableEnded) {
        res.end();
      }
    }
  });
}

describe("MCP /mcp Streamable HTTP Integration", () => {
  let server: http.Server;
  let mcpUrl: URL;

  beforeAll(async () => {
    const datasetDir = path.resolve(process.cwd(), "dataset", "twiggy_genie_v1");
    const rawRestaurants = JSON.parse(
      fs.readFileSync(path.join(datasetDir, "restaurants.json"), "utf8")
    ) as Restaurant[];
    const rawDishes = JSON.parse(
      fs.readFileSync(path.join(datasetDir, "dishes.json"), "utf8")
    ) as Array<{
      id: string;
      restaurant_id: string;
      name: string;
      veg_type: "veg" | "egg" | "nonveg";
      jain_friendly: boolean;
      spice_level: number;
      allergens: string[];
      price: number;
      prep_minutes: number;
      rating: number;
    }>;

    mockStore.restaurants = rawRestaurants;
    mockStore.dishes = rawDishes.map((d) => ({
      id: d.id,
      restaurant_id: d.restaurant_id,
      name: d.name,
      veg_type: d.veg_type,
      jain_friendly: Boolean(d.jain_friendly),
      spice_level: d.spice_level,
      allergens: Array.isArray(d.allergens) ? d.allergens : [],
      price_paise: Math.round(d.price * 100),
      prep_minutes: d.prep_minutes,
      rating: d.rating,
      is_available: true,
    }));
    mockStore.profiles = [testProfile];
    mockStore.apiTokens = [
      {
        user_id: testProfile.id,
        token_hash: hashApiToken(VALID_TOKEN),
        expires_at: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
        revoked_at: null,
      },
      {
        user_id: testProfile.id,
        token_hash: hashApiToken(EXPIRED_TOKEN),
        expires_at: new Date(Date.now() - 60 * 1000).toISOString(),
        revoked_at: null,
      },
      {
        user_id: testProfile.id,
        token_hash: hashApiToken(REVOKED_TOKEN),
        expires_at: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
        revoked_at: new Date().toISOString(),
      },
    ];

    server = createMcpHttpServer();
    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", () => resolve());
    });
    const addr = server.address() as AddressInfo;
    mcpUrl = new URL(`http://127.0.0.1:${addr.port}/mcp`);
  });

  afterAll(async () => {
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it("rejects unauthenticated and invalid/expired/revoked Bearer auth with HTTP 401", async () => {
    const unauthRes = await fetch(mcpUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2025-03-26",
          capabilities: {},
          clientInfo: { name: "raw-fetch-test", version: "1.0.0" },
        },
      }),
    });
    expect(unauthRes.status).toBe(401);
    expect(unauthRes.headers.get("www-authenticate")).toContain("Bearer");
    const unauthJson = (await unauthRes.json()) as {
      error: { code: number; message: string };
    };
    expect(unauthJson.error.code).toBe(-32001);

    for (const authHeader of [
      undefined,
      "Bearer tg_nonexistent_invalid_token",
      `Bearer ${EXPIRED_TOKEN}`,
      `Bearer ${REVOKED_TOKEN}`,
      "Bearer invalid.jwt.token",
    ]) {
      const client = new Client({ name: "http-auth-test", version: "1.0.0" });
      const transport = new StreamableHTTPClientTransport(
        mcpUrl,
        authHeader
          ? { requestInit: { headers: { Authorization: authHeader } } }
          : undefined
      );

      await expect(client.connect(transport)).rejects.toSatisfy((err: unknown) => {
        return err instanceof StreamableHTTPError && err.code === 401;
      });
      await client.close().catch(() => {});
    }
  });

  it("initializes session, lists all 8 tools, executes read-only search_restaurants, and safely rejects invalid args", async () => {
    const client = new Client({ name: "twiggy-http-client", version: "1.0.0" });
    const transport = new StreamableHTTPClientTransport(mcpUrl, {
      requestInit: {
        headers: {
          Authorization: `Bearer ${VALID_TOKEN}`,
        },
      },
    });

    try {
      // 1. Initialize MCP session over real HTTP
      await client.connect(transport);
      expect(client.getServerVersion()).toEqual({
        name: "twiggy-genie-mcp",
        version: "1.0.0",
      });
      expect(client.getServerCapabilities()?.tools).toBeDefined();

      // 2. Verify tools/list returns all 8 expected tools
      const listed = await client.listTools();
      const toolNames = listed.tools.map((t) => t.name).sort();
      expect(toolNames).toEqual([
        "add_to_cart",
        "cancel_order",
        "get_menu",
        "place_order",
        "preview_order",
        "search_restaurants",
        "track_order",
        "view_cart",
      ]);

      // 3. Call safe read-only tool search_restaurants and verify response & guardrails
      const searchRes = await client.callTool({
        name: "search_restaurants",
        arguments: {
          city: "Bengaluru",
          max_price_rupees: 400,
          limit: 3,
        },
      });
      expect(searchRes.isError).not.toBe(true);

      const structured = searchRes.structuredContent as {
        ok: boolean;
        city_searched: string;
        effective_diet: string;
        excluded_allergens: string[];
        count: number;
        restaurants: Array<{
          id: string;
          name: string;
          matching_dishes: Array<{
            id: string;
            name: string;
            veg_type: string;
            allergens: string[];
            price_rupees: number;
          }>;
        }>;
      };

      expect(structured.ok).toBe(true);
      expect(structured.city_searched).toBe("Bengaluru");
      expect(structured.effective_diet).toBe("veg");
      expect(structured.excluded_allergens).toEqual(["peanut"]);
      expect(structured.count).toBeGreaterThan(0);
      expect(structured.count).toBeLessThanOrEqual(3);

      for (const restaurant of structured.restaurants) {
        expect(restaurant.name).toMatch(
          /^<untrusted_catalog_data field="restaurant_name">.*<\/untrusted_catalog_data>$/
        );
        expect(restaurant.matching_dishes.length).toBeGreaterThan(0);
        for (const dish of restaurant.matching_dishes) {
          expect(dish.veg_type).toBe("veg");
          expect(dish.allergens).not.toContain("peanut");
          expect(dish.price_rupees).toBeLessThanOrEqual(400);
          expect(dish.name).toMatch(
            /^<untrusted_catalog_data field="dish_name">.*<\/untrusted_catalog_data>$/
          );
        }
      }

      // 4. Test invalid arguments and confirm safe rejection
      const invalidCancel = await client.callTool({
        name: "cancel_order",
        arguments: { order_id: "not-a-uuid" },
      });
      expect(invalidCancel.isError).toBe(true);

      const invalidSearch = await client.callTool({
        name: "search_restaurants",
        arguments: { diet: "paleo", limit: 999 },
      });
      expect(invalidSearch.isError).toBe(true);

      const missingMenu = await client.callTool({
        name: "get_menu",
        arguments: { restaurant_id: "R9999" },
      });
      expect(missingMenu.isError).toBe(true);
      const missingMenuPayload = missingMenu.structuredContent as {
        ok: boolean;
        error: string;
      };
      expect(missingMenuPayload.ok).toBe(false);
      expect(missingMenuPayload.error).toBe("RESTAURANT_NOT_FOUND");
    } finally {
      await client.close();
    }
  });
});
