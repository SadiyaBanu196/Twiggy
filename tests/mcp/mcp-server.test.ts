import { describe, it, expect } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createTwiggyMcpServer } from "@/lib/mcp/server";
import { POST as mcpPost } from "@/app/mcp/route";
import type { UserProfile } from "@/types";

const mockProfile: UserProfile = {
  id: "00000000-0000-0000-0000-000000000001",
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
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
};

describe("MCP Server Contract (M3)", () => {
  it("exposes the exact 8 required tools via official MCP SDK", async () => {
    const server = createTwiggyMcpServer(mockProfile);
    const client = new Client({ name: "vitest-mcp-client", version: "1.0.0" });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

    await Promise.all([
      server.connect(serverTransport),
      client.connect(clientTransport),
    ]);

    const toolsList = await client.listTools();
    const names = toolsList.tools.map((t) => t.name).sort();

    expect(names).toEqual([
      "add_to_cart",
      "cancel_order",
      "get_menu",
      "place_order",
      "preview_order",
      "search_restaurants",
      "track_order",
      "view_cart",
    ]);

    await client.close();
    await server.close();
  });

  it("rejects unauthenticated requests to /mcp with HTTP 401", async () => {
    const req = new Request("http://localhost:3000/mcp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    });
    const res = await mcpPost(req);
    expect(res.status).toBe(401);
  });

  it("validates tool input schemas and returns structured error on invalid args", async () => {
    const server = createTwiggyMcpServer(mockProfile);
    const client = new Client({ name: "vitest-mcp-client", version: "1.0.0" });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

    await Promise.all([
      server.connect(serverTransport),
      client.connect(clientTransport),
    ]);

    const result = await client.callTool({
      name: "cancel_order",
      arguments: { order_id: "not-a-uuid" },
    });

    expect(result.isError).toBe(true);

    await client.close();
    await server.close();
  });
});
