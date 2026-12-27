/**
 * Client-side chat history API wrapper.
 * Uses fetch to call the server-side conversation API routes.
 * Safe to import from Client Components.
 */

export interface Conversation {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
}

interface StoredMessage {
  id: string;
  role: "user" | "assistant" | "system" | "tool";
  content: string;
  tool_calls: unknown[];
  tool_results: unknown[];
  parts_json: unknown[];
  created_at: string;
}

async function apiRequest(
  path: string,
  options: RequestInit = {}
): Promise<Response> {
  return fetch(path, {
    headers: { "Content-Type": "application/json", ...options.headers },
    ...options,
  });
}

export async function listConversationsClient(): Promise<Conversation[]> {
  const res = await apiRequest("/api/conversations", { cache: "no-store" });
  if (!res.ok) return [];
  const json = await res.json().catch(() => ({}));
  return json.conversations ?? [];
}

export async function createConversationClient(
  title?: string
): Promise<Conversation | null> {
  const res = await apiRequest("/api/conversations", {
    method: "POST",
    body: JSON.stringify({ title: title ?? "New Conversation" }),
  });
  if (!res.ok) return null;
  const json = await res.json().catch(() => ({}));
  return json.conversation ?? null;
}

export async function listMessagesClient(
  conversationId: string
): Promise<StoredMessage[] | null> {
  const res = await apiRequest(
    `/api/conversations/${encodeURIComponent(conversationId)}/messages`,
    { cache: "no-store" }
  );
  if (!res.ok) return null;
  const json = await res.json().catch(() => ({}));
  return json.messages ?? [];
}

export async function getConversationClient(
  conversationId: string
): Promise<Conversation | null> {
  const res = await apiRequest(`/api/conversations/${encodeURIComponent(conversationId)}`, {
    cache: "no-store",
  });
  if (!res.ok) return null;
  const json = await res.json().catch(() => ({}));
  return json.conversation ?? null;
}

export async function saveMessageClient(
  conversationId: string,
  role: StoredMessage["role"],
  content: string,
  toolCalls?: unknown[],
  toolResults?: unknown[],
  partsJson?: unknown[]
): Promise<void> {
  await apiRequest(
    `/api/conversations/${encodeURIComponent(conversationId)}/messages`,
    {
      method: "POST",
      body: JSON.stringify({
        messages: [
          {
            role,
            content,
            tool_calls: toolCalls ?? [],
            tool_results: toolResults ?? [],
            parts_json: partsJson ?? [],
          },
        ],
      }),
    }
  );
}

export async function saveMessagesBatchClient(
  conversationId: string,
  messages: Array<{
    role: StoredMessage["role"];
    content: string;
    toolCalls?: unknown[];
    toolResults?: unknown[];
    partsJson?: unknown[];
  }>
): Promise<void> {
  if (messages.length === 0) return;
  await apiRequest(
    `/api/conversations/${encodeURIComponent(conversationId)}/messages`,
    {
      method: "POST",
      body: JSON.stringify({
        messages: messages.map((m) => ({
          role: m.role,
          content: m.content,
          tool_calls: m.toolCalls ?? [],
          tool_results: m.toolResults ?? [],
          parts_json: m.partsJson ?? [],
        })),
      }),
    }
  );
}

export async function updateConversationTitleClient(
  conversationId: string,
  title: string
): Promise<void> {
  await apiRequest(`/api/conversations/${encodeURIComponent(conversationId)}`, {
    method: "PUT",
    body: JSON.stringify({ title }),
  });
}

export async function deleteConversationClient(
  conversationId: string
): Promise<void> {
  await apiRequest(`/api/conversations/${encodeURIComponent(conversationId)}`, {
    method: "DELETE",
  });
}
