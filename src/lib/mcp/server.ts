import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { AppError } from "@/lib/auth/session";
import {
  addToCartInputSchema,
  cancelOrderInputSchema,
  genericToolOutputSchema,
  getMenuInputSchema,
  placeOrderInputSchema,
  previewOrderInputSchema,
  searchRestaurantsInputSchema,
  trackOrderInputSchema,
  viewCartInputSchema,
} from "@/lib/mcp/schemas/tools";
import { createCommerceToolExecutors } from "@/lib/mcp/tools/handlers";
import type { UserProfile } from "@/types";

function toMcpSuccess(payload: Record<string, unknown>) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(payload, null, 2) }],
    structuredContent: payload,
  };
}

function toMcpError(err: unknown) {
  const code = err instanceof AppError ? err.code : "TOOL_ERROR";
  const message =
    err instanceof Error ? err.message : "Tool execution failed.";
  const payload = {
    ok: false,
    error: code,
    message,
  };
  return {
    isError: true,
    content: [{ type: "text" as const, text: JSON.stringify(payload, null, 2) }],
    structuredContent: payload,
  };
}

export function createTwiggyMcpServer(profile: UserProfile): McpServer {
  const server = new McpServer({
    name: "twiggy-genie-mcp",
    version: "1.0.0",
  });

  const executors = createCommerceToolExecutors(profile);

  server.registerTool(
    "search_restaurants",
    {
      title: "Search Restaurants & Safe Dishes",
      description:
        "Search open restaurants and safe dishes filtered deterministically by user city, diet, allergens, price, spice level, and delivery ETA.",
      inputSchema: searchRestaurantsInputSchema,
      outputSchema: genericToolOutputSchema,
    },
    async (args) => {
      try {
        return toMcpSuccess(await executors.search_restaurants(args));
      } catch (err) {
        return toMcpError(err);
      }
    }
  );

  server.registerTool(
    "get_menu",
    {
      title: "Get Restaurant Menu",
      description:
        "Fetch restaurant details and menu dishes with deterministic diet/allergen safety filtering and per-dish ETA.",
      inputSchema: getMenuInputSchema,
      outputSchema: genericToolOutputSchema,
    },
    async (args) => {
      try {
        return toMcpSuccess(await executors.get_menu(args));
      } catch (err) {
        return toMcpError(err);
      }
    }
  );

  server.registerTool(
    "add_to_cart",
    {
      title: "Add or Update Cart Item",
      description:
        "Add a dish, adjust item quantity (mode='set'), or swap dishes in the authenticated user's cart. Enforces allergen, diet, and open-restaurant rules.",
      inputSchema: addToCartInputSchema,
      outputSchema: genericToolOutputSchema,
    },
    async (args) => {
      try {
        return toMcpSuccess(await executors.add_to_cart(args));
      } catch (err) {
        return toMcpError(err);
      }
    }
  );

  server.registerTool(
    "view_cart",
    {
      title: "View Cart",
      description:
        "View current cart contents, subtotal, delivery fee, GST, final total, and delivery ETA.",
      inputSchema: viewCartInputSchema,
      outputSchema: genericToolOutputSchema,
    },
    async (args) => {
      try {
        return toMcpSuccess(await executors.view_cart(args));
      } catch (err) {
        return toMcpError(err);
      }
    }
  );

  server.registerTool(
    "preview_order",
    {
      title: "Preview Order & Issue Confirmation ID",
      description:
        "Validate cart safety and budget rules and generate a single-use, time-limited confirmation_id required by place_order.",
      inputSchema: previewOrderInputSchema,
      outputSchema: genericToolOutputSchema,
    },
    async (args) => {
      try {
        return toMcpSuccess(await executors.preview_order(args));
      } catch (err) {
        return toMcpError(err);
      }
    }
  );

  server.registerTool(
    "place_order",
    {
      title: "Place Order",
      description:
        "Place an order using a valid, unexpired confirmation_id from preview_order after explicit user confirmation.",
      inputSchema: placeOrderInputSchema,
      outputSchema: genericToolOutputSchema,
    },
    async (args) => {
      try {
        return toMcpSuccess(await executors.place_order(args));
      } catch (err) {
        return toMcpError(err);
      }
    }
  );

  server.registerTool(
    "track_order",
    {
      title: "Track Order",
      description:
        "Get live order status and history for an order_id, or list the user's recent orders.",
      inputSchema: trackOrderInputSchema,
      outputSchema: genericToolOutputSchema,
    },
    async (args) => {
      try {
        return toMcpSuccess(await executors.track_order(args));
      } catch (err) {
        return toMcpError(err);
      }
    }
  );

  server.registerTool(
    "cancel_order",
    {
      title: "Cancel Order",
      description:
        "Cancel an active order belonging to the authenticated user (before OUT_FOR_DELIVERY / DELIVERED).",
      inputSchema: cancelOrderInputSchema,
      outputSchema: genericToolOutputSchema,
    },
    async (args) => {
      try {
        return toMcpSuccess(await executors.cancel_order(args));
      } catch (err) {
        return toMcpError(err);
      }
    }
  );

  return server;
}
