import { authenticateRequest } from "@/lib/auth/session";
import {
  deleteConversation,
  getConversation,
  updateConversationTitle,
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
    const conversation = await getConversation(conversationId, ctx.userId);
    if (!conversation) {
      return new Response(JSON.stringify({ error: "Not found" }), {
        status: 404,
        headers: { "Content-Type": "application/json" },
      });
    }
    return jsonOk({ conversation });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PUT(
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
    const body = (await req.json()) as { title?: string };
    if (!body.title) {
      return new Response(
        JSON.stringify({ error: "title is required" }),
        {
          status: 400,
          headers: { "Content-Type": "application/json" },
        }
      );
    }

    await updateConversationTitle(conversationId, ctx.userId, body.title);
    return jsonOk({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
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
    await deleteConversation(conversationId, ctx.userId);
    return jsonOk({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
