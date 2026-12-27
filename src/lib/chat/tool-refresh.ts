// Only tools that mutate persisted cart state need a shared cart refresh.
export const CART_MUTATING_TOOL_NAMES: ReadonlySet<string> = new Set([
  "add_to_cart",
  "place_order",
]);

export function isCartMutatingTool(toolName: string): boolean {
  return CART_MUTATING_TOOL_NAMES.has(toolName);
}

export function isFailedToolOutput(output: unknown): boolean {
  return (
    output !== null &&
    typeof output === "object" &&
    "ok" in output &&
    (output as { ok?: unknown }).ok === false
  );
}
