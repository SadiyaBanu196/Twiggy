import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getConversation: vi.fn(),
  saveMessagesBatch: vi.fn(),
  updateConversationTimestamp: vi.fn(),
}));

vi.mock("@/lib/auth/session", () => ({
  authenticateRequest: vi.fn(async () => ({
    userId: "user-1",
    profile: {},
    authMethod: "session_cookie",
  })),
}));

vi.mock("@/lib/chat/history", () => ({
  getConversation: mocks.getConversation,
  saveMessagesBatch: mocks.saveMessagesBatch,
  updateConversationTimestamp: mocks.updateConversationTimestamp,
}));

import { POST } from "@/app/api/conversations/[conversationId]/messages/route";

const params = { params: Promise.resolve({ conversationId: "conversation-1" }) };

function request(body: unknown) {
  return new Request("http://localhost/api/conversations/conversation-1/messages", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("POST conversation messages", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getConversation.mockResolvedValue({ id: "conversation-1" });
    mocks.saveMessagesBatch.mockResolvedValue([]);
    mocks.updateConversationTimestamp.mockResolvedValue(undefined);
  });

  it("persists tool parts through parts_json", async () => {
    const parts = [
      { type: "text", text: "Found 3 places" },
      {
        type: "tool-search_restaurants",
        toolCallId: "call_1",
        toolName: "search_restaurants",
        state: "output-available",
        input: { city: "Bengaluru" },
        output: { ok: true },
      },
    ];

    const res = await POST(
      request({
        messages: [
          {
            role: "assistant",
            content: "Found 3 places",
            tool_calls: [{ toolCallId: "call_1" }],
            tool_results: [],
            parts_json: parts,
          },
        ],
      }),
      params
    );

    expect(res.status).toBe(201);
    expect(mocks.saveMessagesBatch).toHaveBeenCalledWith(
      "conversation-1",
      "user-1",
      [
        expect.objectContaining({
          role: "assistant",
          content: "Found 3 places",
          toolCalls: [{ toolCallId: "call_1" }],
          toolResults: [],
          partsJson: parts,
        }),
      ]
    );
    expect(mocks.updateConversationTimestamp).toHaveBeenCalledWith(
      "conversation-1",
      "user-1"
    );
  });

  it("rejects messages for a conversation the user does not own", async () => {
    mocks.getConversation.mockResolvedValue(null);

    const res = await POST(
      request({ messages: [{ role: "user", content: "hello" }] }),
      params
    );

    expect(res.status).toBe(404);
    expect(mocks.saveMessagesBatch).not.toHaveBeenCalled();
  });

  it("rejects an empty messages array", async () => {
    const res = await POST(request({ messages: [] }), params);

    expect(res.status).toBe(400);
    expect(mocks.getConversation).not.toHaveBeenCalled();
  });
});