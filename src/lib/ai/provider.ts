import { createGroq } from "@ai-sdk/groq";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import type { LanguageModel } from "ai";

export interface ProviderConfig {
  role: "primary" | "fallback";
  provider: string;
  baseURL: string;
  apiKey: string;
  model: string;
}

export function getConfiguredProviders(): {
  primary: ProviderConfig | null;
  fallback: ProviderConfig | null;
} {
  const primaryKey = process.env.AI_API_KEY?.trim() ?? "";
  const primaryProvider = (process.env.AI_PROVIDER?.trim() || "groq").toLowerCase();
  const primaryBaseUrl =
    process.env.AI_BASE_URL?.trim() || "https://api.groq.com/openai/v1";
  const primaryModel =
    process.env.AI_MODEL?.trim() || "llama-3.3-70b-versatile";

  const fallbackKey = process.env.AI_FALLBACK_API_KEY?.trim() ?? "";
  const fallbackProvider = (
    process.env.AI_FALLBACK_PROVIDER?.trim() || "openrouter"
  ).toLowerCase();
  const fallbackBaseUrl =
    process.env.AI_FALLBACK_BASE_URL?.trim() || "https://openrouter.ai/api/v1";
  const fallbackModel =
    process.env.AI_FALLBACK_MODEL?.trim() ||
    "meta-llama/llama-3.3-70b-instruct:free";

  return {
    primary: primaryKey
      ? {
          role: "primary",
          provider: primaryProvider,
          baseURL: primaryBaseUrl,
          apiKey: primaryKey,
          model: primaryModel,
        }
      : null,
    fallback: fallbackKey
      ? {
          role: "fallback",
          provider: fallbackProvider,
          baseURL: fallbackBaseUrl,
          apiKey: fallbackKey,
          model: fallbackModel,
        }
      : null,
  };
}

export function buildLanguageModel(config: ProviderConfig): LanguageModel {
  if (config.provider === "groq") {
    const groq = createGroq({
      baseURL: config.baseURL,
      apiKey: config.apiKey,
    });
    return groq(config.model);
  }

  const headers: Record<string, string> = {};
  if (config.provider === "openrouter") {
    headers["HTTP-Referer"] =
      process.env.NEXT_PUBLIC_APP_URL ?? "https://twiggy-genie.vercel.app";
    headers["X-Title"] = "Twiggy Genie";
  }

  const compat = createOpenAICompatible({
    name: config.provider,
    baseURL: config.baseURL,
    apiKey: config.apiKey,
    headers,
  });
  return compat(config.model);
}
