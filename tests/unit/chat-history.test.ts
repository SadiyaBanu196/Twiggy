import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  createConversation,
  listConversations,
  listMessages,
  saveMessage,
  saveMessagesBatch,
  updateConversationTitle,
  deleteConversation,
  type StoredMessage,
} from "@/lib/chat/history";

const mockFrom = vi.fn();
const mockAdmin = {
  from: mockFrom,
};

vi.mock("@/lib/database/supabase", () => ({
  getSupabaseAdmin: () => mockAdmin,
}));

const userId = "00000000-0000-0000-0000-000000000010";
const conversationId = "11111111-1111-1111-1111-111111111111";

// Build a chainable mock that mimics Supabase's query builder pattern.
// Builder methods return the chain; terminal methods return Promises.
function buildChain(terminal: any) {
  const chain: any = {
    select: () => chain,
    insert: () => chain,
    update: () => chain,
    delete: () => chain,
    eq: () => chain,
    in: () => chain,
    order: () => chain,
    limit: () => chain,
    maybeSingle: async () => ({ data: null, error: null }),
    single: async () => ({ data: null, error: null }),
    then: async () => ({ data: [], error: null }),
    ...terminal,
  };
  return chain;
}

describe("Chat history service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("listConversations returns user conversations ordered by updated_at", async () => {
    const conversations = [
      {
        id: "c1",
        title: "Chat 1",
        user_id: userId,
        created_at: "2026-01-01T00:00:00.000Z",
        updated_at: "2026-01-02T00:00:00.000Z",
      },
    ];
    mockFrom.mockReturnValue(
      buildChain({
        eq: () => buildChain({
          order: async () => ({ data: conversations, error: null }),
        }),
      })
    );

    const result = await listConversations(userId);
    expect(result).toHaveLength(1);
    expect(result[0].title).toBe("Chat 1");
  });

  it("createConversation inserts and returns the new conversation", async () => {
    const created = {
      id: conversationId,
      title: "New Conversation",
      user_id: userId,
      created_at: "2026-01-01T00:00:00.000Z",
      updated_at: "2026-01-01T00:00:00.000Z",
    };
    mockFrom.mockReturnValue(
      buildChain({
        insert: () => buildChain({
          select: () => buildChain({
            single: async () => ({ data: created, error: null }),
          }),
        }),
      })
    );

    const result = await createConversation(userId, "New Conversation");
    expect(result.id).toBe(conversationId);
    expect(result.title).toBe("New Conversation");
  });

  it("listMessages returns messages ordered by created_at ascending", async () => {
    const messages: StoredMessage[] = [
      {
        id: "m1",
        role: "user",
        content: "Hello",
        tool_calls: [],
        tool_results: [],
        parts_json: [],
        created_at: "2026-01-01T00:00:00.000Z",
      },
      {
        id: "m2",
        role: "assistant",
        content: "Hi there",
        tool_calls: [],
        tool_results: [],
        parts_json: [],
        created_at: "2026-01-01T00:00:01.000Z",
      },
    ];
    mockFrom.mockReturnValue(
      buildChain({
        eq: () => buildChain({
          eq: () => buildChain({
            order: async () => ({ data: messages, error: null }),
          }),
        }),
      })
    );

    const result = await listMessages(conversationId, userId);
    expect(result).toHaveLength(2);
    expect(result[0].role).toBe("user");
    expect(result[1].role).toBe("assistant");
  });

  it("saveMessage inserts and returns the saved message", async () => {
    const saved: StoredMessage = {
      id: "m3",
      role: "assistant",
      content: "Response",
      tool_calls: [],
      tool_results: [],
      parts_json: [],
      created_at: "2026-01-01T00:00:02.000Z",
    };
    mockFrom.mockReturnValue(
      buildChain({
        insert: () => buildChain({
          select: () => buildChain({
            single: async () => ({ data: saved, error: null }),
          }),
        }),
      })
    );

    const result = await saveMessage(
      conversationId,
      userId,
      "assistant",
      "Response"
    );
    expect(result.id).toBe("m3");
    expect(result.content).toBe("Response");
  });

  it("saveMessagesBatch inserts multiple messages", async () => {
    const saved: StoredMessage[] = [
      {
        id: "m4",
        role: "user",
        content: "First",
        tool_calls: [],
        tool_results: [],
        parts_json: [],
        created_at: "2026-01-01T00:00:00.000Z",
      },
      {
        id: "m5",
        role: "assistant",
        content: "Second",
        tool_calls: [],
        tool_results: [],
        parts_json: [],
        created_at: "2026-01-01T00:00:01.000Z",
      },
    ];
    mockFrom.mockReturnValue(
      buildChain({
        insert: () => buildChain({
          select: () => buildChain({
            order: async () => ({ data: saved, error: null }),
          }),
        }),
      })
    );

    const result = await saveMessagesBatch(conversationId, userId, [
      { role: "user", content: "First" },
      { role: "assistant", content: "Second" },
    ]);
    expect(result).toHaveLength(2);
  });

  it("saveMessagesBatch persists parts_json", async () => {
    const chain: any = {
      select: () => chain,
      order: async () => ({ data: [], error: null }),
    };
    const insert = vi.fn(() => chain);
    chain.insert = insert;
    mockFrom.mockReturnValue(chain);

    const parts = [{ type: "text", text: "hi" }];
    await saveMessagesBatch(conversationId, userId, [
      {
        role: "assistant",
        content: "hi",
        toolCalls: [{ toolCallId: "c1" }],
        partsJson: parts,
      },
    ]);

    expect(insert).toHaveBeenCalledWith([
      expect.objectContaining({
        conversation_id: conversationId,
        user_id: userId,
        role: "assistant",
        content: "hi",
        tool_calls: [{ toolCallId: "c1" }],
        tool_results: [],
        parts_json: parts,
      }),
    ]);
  });

  it("updateConversationTitle updates the title", async () => {
    mockFrom.mockReturnValue(
      buildChain({
        update: () => buildChain({
          eq: () => buildChain({
            eq: async () => ({ error: null }),
          }),
        }),
      })
    );

    await expect(
      updateConversationTitle(conversationId, userId, "Renamed")
    ).resolves.toBeUndefined();
  });

  it("deleteConversation deletes the conversation", async () => {
    mockFrom.mockReturnValue(
      buildChain({
        delete: () => buildChain({
          eq: () => buildChain({
            eq: async () => ({ error: null }),
          }),
        }),
      })
    );

    await expect(
      deleteConversation(conversationId, userId)
    ).resolves.toBeUndefined();
  });
});
