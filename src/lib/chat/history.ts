import { getSupabaseAdmin } from "@/lib/database/supabase";
import type { UserProfile } from "@/types";

export interface StoredMessage {
  id: string;
  role: "user" | "assistant" | "system" | "tool";
  content: string;
  tool_calls: unknown[];
  tool_results: unknown[];
  parts_json: unknown[];
  created_at: string;
}

export interface StoredConversation {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
}

export async function listConversations(
  userId: string
): Promise<StoredConversation[]> {
  const admin = getSupabaseAdmin();
  const { data, error } = await admin
    .from("conversations")
    .select("id, title, created_at, updated_at")
    .eq("user_id", userId)
    .order("updated_at", { ascending: false });

  if (error) throw new Error(`Failed loading conversations: ${error.message}`);
  return (data ?? []) as StoredConversation[];
}

export async function getConversation(
  conversationId: string,
  userId: string
): Promise<StoredConversation | null> {
  const admin = getSupabaseAdmin();
  const { data, error } = await admin
    .from("conversations")
    .select("id, title, created_at, updated_at")
    .eq("id", conversationId)
    .eq("user_id", userId)
    .maybeSingle();

  if (error) throw new Error(`Failed loading conversation: ${error.message}`);
  return (data ?? null) as StoredConversation | null;
}

export async function createConversation(
  userId: string,
  title = "New Conversation"
): Promise<StoredConversation> {
  const admin = getSupabaseAdmin();
  const { data, error } = await admin
    .from("conversations")
    .insert({ user_id: userId, title })
    .select("id, title, created_at, updated_at")
    .single();

  if (error) throw new Error(`Failed creating conversation: ${error.message}`);
  return data as StoredConversation;
}

export async function updateConversationTitle(
  conversationId: string,
  userId: string,
  title: string
): Promise<void> {
  const admin = getSupabaseAdmin();
  const { error } = await admin
    .from("conversations")
    .update({ title })
    .eq("id", conversationId)
    .eq("user_id", userId);

  if (error) throw new Error(`Failed updating conversation: ${error.message}`);
}

export async function deleteConversation(
  conversationId: string,
  userId: string
): Promise<void> {
  const admin = getSupabaseAdmin();
  const { error } = await admin
    .from("conversations")
    .delete()
    .eq("id", conversationId)
    .eq("user_id", userId);

  if (error) throw new Error(`Failed deleting conversation: ${error.message}`);
}

export async function listMessages(
  conversationId: string,
  userId: string
): Promise<StoredMessage[]> {
  const admin = getSupabaseAdmin();
  const { data, error } = await admin
    .from("conversation_messages")
    .select("id, role, content, tool_calls, tool_results, parts_json, created_at")
    .eq("conversation_id", conversationId)
    .eq("user_id", userId)
    .order("created_at", { ascending: true });

  if (error) throw new Error(`Failed loading messages: ${error.message}`);
  return (data ?? []) as StoredMessage[];
}

export async function saveMessage(
  conversationId: string,
  userId: string,
  role: StoredMessage["role"],
  content: string,
  toolCalls?: unknown[],
  toolResults?: unknown[],
  partsJson?: unknown[]
): Promise<StoredMessage> {
  const admin = getSupabaseAdmin();
  const { data, error } = await admin
    .from("conversation_messages")
    .insert({
      conversation_id: conversationId,
      user_id: userId,
      role,
      content,
      tool_calls: toolCalls ?? [],
      tool_results: toolResults ?? [],
      parts_json: partsJson ?? [],
    })
    .select("id, role, content, tool_calls, tool_results, parts_json, created_at")
    .single();

  if (error) throw new Error(`Failed saving message: ${error.message}`);
  return data as StoredMessage;
}

export async function saveMessagesBatch(
  conversationId: string,
  userId: string,
  messages: Array<{
    role: StoredMessage["role"];
    content: string;
    toolCalls?: unknown[];
    toolResults?: unknown[];
    partsJson?: unknown[];
  }>
): Promise<StoredMessage[]> {
  if (messages.length === 0) return [];

  const admin = getSupabaseAdmin();
  const { data, error } = await admin
    .from("conversation_messages")
    .insert(
      messages.map((m) => ({
        conversation_id: conversationId,
        user_id: userId,
        role: m.role,
        content: m.content,
        tool_calls: m.toolCalls ?? [],
        tool_results: m.toolResults ?? [],
        parts_json: m.partsJson ?? [],
      }))
    )
    .select("id, role, content, tool_calls, tool_results, parts_json, created_at")
    .order("created_at", { ascending: true });

  if (error) throw new Error(`Failed saving messages: ${error.message}`);
  return (data ?? []) as StoredMessage[];
}

export async function updateConversationTimestamp(
  conversationId: string,
  userId: string
): Promise<void> {
  const admin = getSupabaseAdmin();
  const { error } = await admin
    .from("conversations")
    .update({ updated_at: new Date().toISOString() })
    .eq("id", conversationId)
    .eq("user_id", userId);

  if (error) throw new Error(`Failed updating conversation: ${error.message}`);
}
