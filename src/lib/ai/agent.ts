import { tool } from "ai";
import { AppError } from "@/lib/auth/session";
import {
  addToCartInputSchema,
  cancelOrderInputSchema,
  getMenuInputSchema,
  placeOrderInputSchema,
  previewOrderInputSchema,
  searchRestaurantsInputSchema,
  trackOrderInputSchema,
  viewCartInputSchema,
} from "@/lib/mcp/schemas/tools";
import { createCommerceToolExecutors } from "@/lib/mcp/tools/handlers";
import type { UserProfile } from "@/types";

function wrapToolCall<TArgs, TResult>(
  fn: (args: TArgs) => Promise<TResult>
): (args: TArgs) => Promise<TResult | { ok: false; error: string; message: string }> {
  return async (args: TArgs) => {
    try {
      return await fn(args);
    } catch (err) {
      if (err instanceof AppError) {
        return {
          ok: false,
          error: err.code,
          message: err.message,
        };
      }
      return {
        ok: false,
        error: "TOOL_EXECUTION_ERROR",
        message: err instanceof Error ? err.message : "Tool execution failed.",
      };
    }
  };
}

/**
 * Builds Vercel AI SDK tools backed by the exact same MCP commerce executors.
 * Genie and external MCP clients share identical business logic and guardrails.
 */
export function createGenieTools(profile: UserProfile) {
  const exec = createCommerceToolExecutors(profile);

  return {
    search_restaurants: tool({
      description:
        "Search open restaurants and safe dishes filtered by city, cuisine, diet, price, spice level, and ETA.",
      inputSchema: searchRestaurantsInputSchema,
      execute: wrapToolCall(exec.search_restaurants),
    }),
    get_menu: tool({
      description:
        "Fetch restaurant details and menu dishes with deterministic diet/allergen safety filtering.",
      inputSchema: getMenuInputSchema,
      execute: wrapToolCall(exec.get_menu),
    }),
    add_to_cart: tool({
      description:
        "Add a dish, update quantity (mode='set'), or swap dishes (remove_dish_id) in the user's cart.",
      inputSchema: addToCartInputSchema,
      execute: wrapToolCall(exec.add_to_cart),
    }),
    view_cart: tool({
      description:
        "View the authenticated user's current cart items, fees, total, and ETA.",
      inputSchema: viewCartInputSchema,
      execute: wrapToolCall(exec.view_cart),
    }),
    preview_order: tool({
      description:
        "Validate safety & budget rules and generate a single-use confirmation_id for the current cart.",
      inputSchema: previewOrderInputSchema,
      execute: wrapToolCall(exec.preview_order),
    }),
    place_order: tool({
      description:
        "Place the order ONLY after explicit user confirmation using the confirmation_id from preview_order.",
      inputSchema: placeOrderInputSchema,
      execute: wrapToolCall(exec.place_order),
    }),
    track_order: tool({
      description:
        "Track live status and history for an order_id, or list recent orders.",
      inputSchema: trackOrderInputSchema,
      execute: wrapToolCall(exec.track_order),
    }),
    cancel_order: tool({
      description:
        "Cancel an active order owned by the authenticated user.",
      inputSchema: cancelOrderInputSchema,
      execute: wrapToolCall(exec.cancel_order),
    }),
  };
}
