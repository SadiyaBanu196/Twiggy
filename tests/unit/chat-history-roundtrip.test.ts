import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  createConversation,
  listMessages,
  saveMessage,
} from "@/lib/chat/history";
import {
  collectToolCallIds,
  storedMessagesToUIMessages,
} from "@/lib/chat/stored-messages";

const conversations: Record<string, unknown>[] = [];
const messages: Record<string, unknown>[] = [];

const tables: Record<string, Record<string, unknown>[]> = {
  conversations,
  conversation_messages: messages,
};

vi.mock("@/lib/database/supabase", () => ({
  getSupabaseAdmin: () => ({
    from: (table: string) => {
      const rows = tables[table];
      return {
        insert: (payload: unknown) => {
          const incoming = Array.isArray(payload) ? payload : [payload];
          const saved = incoming.map((row) => {
            const record = {
              id: `row-${rows.length + 1}`,
              created_at: new Date().toISOString(),
              ...(row as object),
            };
            rows.push(record);
            return record;
          });
          return {
            select: () => ({
              single: async () => ({ data: saved[0], error: null }),
            }),
          };
        },
        select: () => ({
          eq: () => ({
            eq: () => ({
              order: async () => ({ data: rows, error: null }),
            }),
          }),
        }),
      };
    },
  }),
}));

const userId = "00000000-0000-0000-0000-000000000010";

const toolPart = {
  type: "tool-search_restaurants",
  toolCallId: "call_1",
  toolName: "search_restaurants",
  state: "output-available",
  input: { city: "Bengaluru" },
  output: { ok: true, restaurants: [] },
};

describe("chat history persistence round trip", () => {
  beforeEach(() => {
    conversations.length = 0;
    messages.length = 0;
  });

  it("persists user, assistant and tool parts and restores them", async () => {
    const conversation = await createConversation(userId, "Round trip");
    expect(conversation.id).toBeTruthy();

    await saveMessage(
      conversation.id,
      userId,
      "user",
      "veg under 300",
      [],
      [],
      [{ type: "text", text: "veg under 300" }]
    );

    await saveMessage(
      conversation.id,
      userId,
      "assistant",
      "Found 3 places",
      [{ toolCallId: "call_1" }],
      [],
      [{ type: "text", text: "Found 3 places" }, toolPart]
    );

    const stored = await listMessages(conversation.id, userId);
    expect(stored).toHaveLength(2);
    expect(stored[0].role).toBe("user");
    expect(stored[1].role).toBe("assistant");

    const restored = storedMessagesToUIMessages(stored);
    expect(restored).toHaveLength(2);
    expect(restored[0].role).toBe("user");
    expect(restored[1].role).toBe("assistant");
    expect(restored[1].parts).toEqual([
      { type: "text", text: "Found 3 places" },
      toolPart,
    ]);
    expect(collectToolCallIds(restored)).toEqual(new Set(["call_1"]));
  });

  it("restores a tool-only assistant message without text content", async () => {
    const conversation = await createConversation(userId, "Tool only");

    const toolOnlyPart = { ...toolPart, toolCallId: "call_2" };

    await saveMessage(
      conversation.id,
      userId,
      "assistant",
      "",
      [{ toolCallId: "call_2" }],
      [],
      [toolOnlyPart]
    );

    const stored = await listMessages(conversation.id, userId);
    expect(stored).toHaveLength(1);
    expect(stored[0].content).toBe("");

    const restored = storedMessagesToUIMessages(stored);
    expect(restored).toHaveLength(1);
    expect(restored[0].parts).toEqual([toolOnlyPart]);
    expect(collectToolCallIds(restored)).toEqual(new Set(["call_2"]));
  });
});