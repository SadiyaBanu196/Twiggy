import { authenticateRequest } from "@/lib/auth/session";
import {
  getConversation,
  listMessages,
  saveMessagesBatch,
  updateConversationTimestamp,
} from "@/lib/chat/history";
import { handleApiError, jsonOk } from "@/lib/utils/http";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ conversationId: string }> }
) {
  try {
    const ctx = await authenticateRequest(req);
    if (!ctx) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      });
    }

    const { conversationId } = await params;
    const messages = await listMessages(conversationId, ctx.userId);
    return jsonOk({ messages });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ conversationId: string }> }
) {
  try {
    const ctx = await authenticateRequest(req);
    if (!ctx) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      });
    }

    const { conversationId } = await params;
    const body = (await req.json()) as {
      messages: Array<{
        role: string;
        content: string;
        tool_calls?: unknown[];
        tool_results?: unknown[];
        parts_json?: unknown[];
      }>;
    };

    if (!Array.isArray(body.messages) || body.messages.length === 0) {
      return new Response(
        JSON.stringify({ error: "messages array is required" }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      );
    }

    const conversation = await getConversation(conversationId, ctx.userId);
    if (!conversation) {
      return new Response(JSON.stringify({ error: "Not found" }), {
        status: 404,
        headers: { "Content-Type": "application/json" },
      });
    }

    const saved = await saveMessagesBatch(
      conversationId,
      ctx.userId,
      body.messages.map((m) => ({
        role: m.role as any,
        content: m.content,
        toolCalls: m.tool_calls,
        toolResults: m.tool_results,
        partsJson: m.parts_json,
      }))
    );

    await updateConversationTimestamp(conversationId, ctx.userId);

    return jsonOk({ messages: saved }, 201);
  } catch (err) {
    return handleApiError(err);
  }
}
