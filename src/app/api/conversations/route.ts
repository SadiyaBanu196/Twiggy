import { authenticateRequest } from "@/lib/auth/session";
import {
  createConversation,
  deleteConversation,
  listConversations,
  updateConversationTitle,
} from "@/lib/chat/history";
import { handleApiError, jsonOk } from "@/lib/utils/http";

export async function GET(req: Request) {
  try {
    const ctx = await authenticateRequest(req);
    if (!ctx) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      });
    }

    const conversations = await listConversations(ctx.userId);
    return jsonOk({ conversations });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: Request) {
  try {
    const ctx = await authenticateRequest(req);
    if (!ctx) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      });
    }

    const body = (await req.json()) as { title?: string };
    const conversation = await createConversation(
      ctx.userId,
      body.title ?? "New Conversation"
    );
    return jsonOk({ conversation }, 201);
  } catch (err) {
    return handleApiError(err);
  }
}
