import type { UIMessage } from "ai";

export interface StoredChatMessage {
  id: string;
  role: "user" | "assistant" | "system" | "tool";
  content: string;
  tool_calls: unknown[];
  tool_results: unknown[];
  parts_json: unknown[];
  created_at: string;
}

const SUPPORTED_ROLES = new Set(["user", "assistant", "system"]);

export function storedMessagesToUIMessages(
  messages: StoredChatMessage[]
): UIMessage[] {
  return messages
    .filter(
      (message) =>
        typeof message.id === "string" &&
        typeof message.content === "string" &&
        SUPPORTED_ROLES.has(message.role)
    )
    .map((message) => ({
      id: message.id,
      role: message.role as "user" | "assistant" | "system",
      content: message.content,
      parts: (Array.isArray(message.parts_json)
        ? message.parts_json
        : []) as UIMessage["parts"],
    }));
}

export function collectToolCallIds(messages: UIMessage[]): Set<string> {
  const ids = new Set<string>();
  for (const message of messages) {
    if (message.role !== "assistant") continue;
    for (const part of message.parts) {
      if (
        part.type.startsWith("tool-") ||
        part.type === "dynamic-tool"
      ) {
        const callId = (part as { toolCallId?: string }).toolCallId;
        if (callId) ids.add(callId);
      }
    }
  }
  return ids;
}