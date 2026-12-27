import {
  createUIMessageStream,
  createUIMessageStreamResponse,
  generateText,
  stepCountIs,
  streamText,
  type ModelMessage,
  type ToolSet,
} from "ai";
import {
  buildLanguageModel,
  getConfiguredProviders,
  type ProviderConfig,
} from "@/lib/ai/provider";
import { AppError } from "@/lib/auth/session";

export type ProviderErrorCategory =
  | "tpm_limit"
  | "tpd_limit"
  | "model_unavailable"
  | "schema_validation"
  | "auth_error"
  | "transient_rate_limit"
  | "transient_server"
  | "unknown";

export interface ClassifiedProviderError {
  category: ProviderErrorCategory;
  retryable: boolean;
  retryDelayMs: number;
  message: string;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function sanitizeErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  // Never echo potential bearer/API keys in error strings
  return raw
    .replace(/gsk_[A-Za-z0-9_-]+/g, "[REDACTED_KEY]")
    .replace(/sk-[A-Za-z0-9_-]+/g, "[REDACTED_KEY]")
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [REDACTED_KEY]");
}

export function classifyProviderError(err: unknown): ClassifiedProviderError {
  const message = sanitizeErrorMessage(err);
  const lower = message.toLowerCase();

  // Payload exceeds tokens-per-minute cap: retrying the identical payload fails deterministically
  if (
    lower.includes("request too large") ||
    lower.includes("tokens per minute") ||
    lower.includes("(tpm)")
  ) {
    return {
      category: "tpm_limit",
      retryable: false,
      retryDelayMs: 0,
      message,
    };
  }

  // Daily token or free-tier daily quota exhausted: fail over immediately
  if (
    lower.includes("tokens per day") ||
    lower.includes("(tpd)") ||
    lower.includes("free-models-per-day")
  ) {
    return {
      category: "tpd_limit",
      retryable: false,
      retryDelayMs: 0,
      message,
    };
  }

  // Retired / inaccessible / missing model slug
  if (
    lower.includes("does not exist") ||
    lower.includes("do not have access") ||
    lower.includes("unavailable for free") ||
    lower.includes("model_not_found") ||
    lower.includes("status 404") ||
    lower.includes("code: 404")
  ) {
    return {
      category: "model_unavailable",
      retryable: false,
      retryDelayMs: 0,
      message,
    };
  }

  // Tool call schema validation error from provider
  if (
    lower.includes("tool call validation failed") ||
    lower.includes("did not match schema")
  ) {
    return {
      category: "schema_validation",
      retryable: false,
      retryDelayMs: 0,
      message,
    };
  }

  // Invalid credentials / forbidden
  if (
    lower.includes("401") ||
    lower.includes("403") ||
    lower.includes("invalid api key") ||
    lower.includes("unauthorized")
  ) {
    return {
      category: "auth_error",
      retryable: false,
      retryDelayMs: 0,
      message,
    };
  }

  // Transient per-minute / concurrency rate limit
  if (
    lower.includes("429") ||
    lower.includes("rate limit") ||
    lower.includes("too many requests")
  ) {
    const match = /try again in\s+([0-9.]+)s/i.exec(message);
    const parsedMs = match ? Math.ceil(Number(match[1]) * 1000) : 800;
    return {
      category: "transient_rate_limit",
      retryable: parsedMs <= 3000,
      retryDelayMs: Math.min(Math.max(parsedMs, 500), 3000),
      message,
    };
  }

  // Transient server / network errors
  if (
    lower.includes("timeout") ||
    lower.includes("aborted") ||
    lower.includes("502") ||
    lower.includes("503") ||
    lower.includes("504") ||
    lower.includes("overloaded") ||
    lower.includes("fetch failed") ||
    lower.includes("econnreset")
  ) {
    return {
      category: "transient_server",
      retryable: true,
      retryDelayMs: 700,
      message,
    };
  }

  return {
    category: "unknown",
    retryable: false,
    retryDelayMs: 0,
    message,
  };
}

export async function generateWithFallback<TOOLS extends ToolSet>(params: {
  system: string;
  messages: ModelMessage[];
  tools: TOOLS;
  maxSteps?: number;
}) {
  const { primary, fallback } = getConfiguredProviders();
  const candidates = [primary, fallback].filter(
    (c): c is ProviderConfig => c !== null
  );

  if (candidates.length === 0) {
    throw new AppError(
      "AI_NOT_CONFIGURED",
      "No AI provider API keys configured (AI_API_KEY / AI_FALLBACK_API_KEY).",
      503
    );
  }

  const errors: Array<{
    provider: string;
    model: string;
    category: ProviderErrorCategory;
    error: string;
  }> = [];

  for (let i = 0; i < candidates.length; i++) {
    const cfg = candidates[i];
    const maxAttempts = 2;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const model = buildLanguageModel(cfg);
        const result = await generateText({
          model,
          system: params.system,
          messages: params.messages,
          tools: params.tools,
          maxRetries: 0,
          stopWhen: stepCountIs(params.maxSteps ?? 8),
        });

        return {
          result,
          providerUsed: cfg.provider,
          modelUsed: cfg.model,
          fallbackUsed: i > 0,
          errors,
        };
      } catch (err) {
        const classified = classifyProviderError(err);
        if (attempt < maxAttempts && classified.retryable) {
          await sleep(classified.retryDelayMs);
          continue;
        }
        errors.push({
          provider: cfg.provider,
          model: cfg.model,
          category: classified.category,
          error: classified.message,
        });
        break;
      }
    }
  }

  throw new AppError(
    "AI_PROVIDERS_UNAVAILABLE",
    `All configured AI providers failed: ${errors.map((e) => `${e.provider}(${e.model}) [${e.category}]: ${e.error}`).join("; ")}`,
    503,
    { errors }
  );
}

export function streamGenieWithFallback<TOOLS extends ToolSet>(params: {
  system: string;
  messages: ModelMessage[];
  tools: TOOLS;
  maxSteps?: number;
}) {
  const { primary, fallback } = getConfiguredProviders();
  const candidates = [primary, fallback].filter(
    (c): c is ProviderConfig => c !== null
  );

  if (candidates.length === 0) {
    throw new AppError(
      "AI_NOT_CONFIGURED",
      "Genie AI is temporarily unavailable because no AI provider keys are configured. You can still browse menus, manage your cart, and place orders directly.",
      503
    );
  }

  const stream = createUIMessageStream({
    execute: async ({ writer }) => {
      try {
        const providerErrors: string[] = [];

      for (const cfg of candidates) {
        const maxAttempts = 2;

        for (let attempt = 1; attempt <= maxAttempts; attempt++) {
          let wroteContent = false;
          let rawStreamErr: unknown = null;
          let streamErrorMsg: string | null = null;

          try {
            const model = buildLanguageModel(cfg);
            const result = streamText({
              model,
              system: params.system,
              messages: params.messages,
              tools: params.tools,
              maxRetries: 0,
              stopWhen: stepCountIs(params.maxSteps ?? 8),
            });

            const uiStream = result.toUIMessageStream({
              onError: (err) => {
                rawStreamErr = err;
                streamErrorMsg = sanitizeErrorMessage(err);
                return streamErrorMsg;
              },
            });

            const reader = uiStream.getReader();
            while (true) {
              const { done, value } = await reader.read();
              if (done) break;

              if (value.type === "error") {
                streamErrorMsg = value.errorText || "Provider stream error";
                if (!wroteContent) {
                  await reader.cancel();
                  break;
                }
              }

              if (
                value.type === "text-delta" ||
                value.type === "tool-input-available" ||
                value.type === "tool-output-available"
              ) {
                wroteContent = true;
              }

  // Hold off writing error chunks when we can still fall back cleanly
  if (value.type === "error" && !wroteContent) {
    break;
  }

  // Never surface raw provider error text (e.g. Groq TPM 429) to the client
  if (value.type === "error") {
    const safeValue = { ...value, errorText: "Genie's AI providers are currently rate-limited or unavailable." };
    writer.write(safeValue);
  } else {
    writer.write(value);
  }
            }

            if (!streamErrorMsg || wroteContent) {
              return;
            }

            const classified = classifyProviderError(rawStreamErr ?? streamErrorMsg);
            if (attempt < maxAttempts && classified.retryable) {
              await sleep(classified.retryDelayMs);
              continue;
            }
            providerErrors.push(
              `${cfg.provider} (${cfg.model}) [${classified.category}]: ${classified.message}`
            );
            break;
          } catch (err) {
            if (wroteContent) {
              return;
            }
            const classified = classifyProviderError(err);
            if (attempt < maxAttempts && classified.retryable) {
              await sleep(classified.retryDelayMs);
              continue;
            }
            providerErrors.push(
              `${cfg.provider} (${cfg.model}) [${classified.category}]: ${classified.message}`
            );
            break;
          }
        }
      }

      // Both primary & fallback failed without producing output: send safe readable message
      const textId = `err_${Date.now()}`;
      writer.write({ type: "text-start", id: textId });
      writer.write({
        type: "text-delta",
        id: textId,
        delta:
          "Genie's AI providers are currently rate-limited or unavailable. Your cart and conversation have been preserved—please retry in a moment or use the Menu & Cart panels directly.",
      });
      writer.write({ type: "text-end", id: textId });
      console.error("[Genie AI] All providers failed:", providerErrors.join(" | "));
      } catch (err) {
        console.error("[Genie AI] Unexpected stream error:", sanitizeErrorMessage(err));
        const textId = `err_${Date.now()}`;
        writer.write({ type: "text-start", id: textId });
        writer.write({
          type: "text-delta",
          id: textId,
          delta:
            "Genie's AI providers are currently rate-limited or unavailable. Your cart and conversation have been preserved—please retry in a moment or use the Menu & Cart panels directly.",
        });
        writer.write({ type: "text-end", id: textId });
      }
    },
  });

  return createUIMessageStreamResponse({ stream });
}
