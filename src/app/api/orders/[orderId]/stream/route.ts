import { requireAuth } from "@/lib/auth/session";
import { getOrderById } from "@/lib/commerce/order-service";
import { handleApiError } from "@/lib/utils/http";

export const dynamic = "force-dynamic";

export async function GET(
  req: Request,
  context: { params: Promise<{ orderId: string }> }
) {
  try {
    const ctx = await requireAuth(req);
    const { orderId } = await context.params;

    // Verify ownership before starting SSE stream
    await getOrderById(ctx.userId, orderId);

    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        let closed = false;
        let lastStatus = "";

        const sendEvent = (event: string, data: unknown) => {
          if (closed) return;
          controller.enqueue(
            encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
          );
        };

        const poll = async () => {
          if (closed) return;
          try {
            const current = await getOrderById(ctx.userId, orderId);
            if (current.status !== lastStatus) {
              lastStatus = current.status;
              sendEvent("status", current);
            } else {
              sendEvent("heartbeat", {
                status: current.status,
                timestamp: new Date().toISOString(),
              });
            }

            if (
              current.status === "DELIVERED" ||
              current.status === "CANCELLED"
            ) {
              closed = true;
              controller.close();
            }
          } catch (err) {
            sendEvent("error", {
              message: err instanceof Error ? err.message : "Stream error",
            });
            closed = true;
            controller.close();
          }
        };

        await poll();

        const interval = setInterval(() => {
          if (closed) {
            clearInterval(interval);
            return;
          }
          void poll();
        }, 3000);

        req.signal.addEventListener("abort", () => {
          closed = true;
          clearInterval(interval);
          try {
            controller.close();
          } catch {
            // already closed
          }
        });
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
