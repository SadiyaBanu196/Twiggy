import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  collectToolCallIds,
  storedMessagesToUIMessages,
  type StoredChatMessage,
} from "@/lib/chat/stored-messages";

const toolPart = {
  type: "tool-search_restaurants",
  toolCallId: "call_1",
  toolName: "search_restaurants",
  state: "output-available",
  input: { city: "Bengaluru" },
  output: { ok: true, restaurants: [] },
};

const stored = (overrides: Record<string, unknown>): StoredChatMessage =>
  ({
    id: "m1",
    role: "assistant",
    content: "Found 3 places",
    tool_calls: [],
    tool_results: [],
    parts_json: [{ type: "text", text: "Found 3 places" }, toolPart],
    created_at: "2026-01-01T00:00:00.000Z",
    ...overrides,
  }) as StoredChatMessage;

describe("storedMessagesToUIMessages", () => {
  it("restores user, assistant and tool parts in order", () => {
    const result = storedMessagesToUIMessages([
      stored({
        id: "u1",
        role: "user",
        content: "veg under 300",
        parts_json: [{ type: "text", text: "veg under 300" }],
      }),
      stored({ id: "a1" }),
    ]);

    expect(result).toHaveLength(2);
    expect(result[0].role).toBe("user");
    expect(result[0].parts).toEqual([
      { type: "text", text: "veg under 300" },
    ]);
    expect(result[1].role).toBe("assistant");
    expect(result[1].parts).toEqual([
      { type: "text", text: "Found 3 places" },
      toolPart,
    ]);
    expect(collectToolCallIds(result)).toEqual(new Set(["call_1"]));
  });

  it("falls back to empty parts when parts_json is not an array", () => {
    const result = storedMessagesToUIMessages([
      stored({ parts_json: "not-json" as unknown as unknown[] }),
    ]);

    expect(result).toHaveLength(1);
    expect(result[0].parts).toEqual([]);
  });

  it("skips unsupported tool-role rows", () => {
    const result = storedMessagesToUIMessages([
      stored({ id: "t1", role: "tool", content: "result" }),
    ]);

    expect(result).toHaveLength(0);
  });
});

describe("collectToolCallIds", () => {
  it("collects ids from static and dynamic tool parts", () => {
    const messages = storedMessagesToUIMessages([
      stored({
        parts_json: [
          toolPart,
          {
            type: "dynamic-tool",
            toolName: "add_to_cart",
            toolCallId: "call_2",
            state: "output-available",
            input: { dishId: "d1" },
            output: { ok: true },
          },
        ],
      }),
    ]);

    expect(collectToolCallIds(messages)).toEqual(
      new Set(["call_1", "call_2"])
    );
  });
});