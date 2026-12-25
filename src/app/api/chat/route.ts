import { convertToModelMessages, type UIMessage } from "ai";
import { requireAuth } from "@/lib/auth/session";
import { createGenieTools } from "@/lib/ai/agent";
import { buildGenieSystemPrompt } from "@/lib/ai/prompts";
import { streamGenieWithFallback } from "@/lib/ai/router";
import { viewCart } from "@/lib/commerce/cart-service";
import { getUsualOrderSummary } from "@/lib/preferences/preference-service";
import { handleApiError } from "@/lib/utils/http";

export const maxDuration = 30;
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const ctx = await requireAuth(req);
    const body = (await req.json()) as { messages?: UIMessage[] };
    const messages = Array.isArray(body.messages) ? body.messages : [];

    const [cart, prefSummary] = await Promise.all([
      viewCart(ctx.profile),
      getUsualOrderSummary(ctx.userId),
    ]);

    const system = buildGenieSystemPrompt({
      profile: ctx.profile,
      cart,
      preferences: prefSummary.preferences,
      hasOrderHistory: prefSummary.has_history,
    });

    const tools = createGenieTools(ctx.profile);
    const modelMessages = await convertToModelMessages(messages);

    return streamGenieWithFallback({
      system,
      messages: modelMessages,
      tools,
      maxSteps: 8,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
