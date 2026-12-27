import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  generateText: vi.fn(),
  streamText: vi.fn(),
  getConfiguredProviders: vi.fn(),
  buildLanguageModel: vi.fn(),
}));

vi.mock("ai", async () => {
  const actual = await vi.importActual<typeof import("ai")>("ai");
  return {
    ...actual,
    generateText: mocks.generateText,
    streamText: mocks.streamText,
  };
});

vi.mock("@/lib/ai/provider", () => ({
  getConfiguredProviders: mocks.getConfiguredProviders,
  buildLanguageModel: mocks.buildLanguageModel,
}));

import { AppError } from "@/lib/auth/session";
import {
  classifyProviderError,
  generateWithFallback,
  sanitizeErrorMessage,
  streamGenieWithFallback,
} from "@/lib/ai/router";

describe("AI router error classification and retry/failover behavior", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.buildLanguageModel.mockImplementation((cfg) => ({ provider: cfg.provider, modelId: cfg.model }));
    mocks.getConfiguredProviders.mockReturnValue({
      primary: {
        role: "primary",
        provider: "groq",
        baseURL: "https://api.groq.com/openai/v1",
        apiKey: "gsk_test_secret_12345",
        model: "openai/gpt-oss-120b",
      },
      fallback: {
        role: "fallback",
        provider: "openrouter",
        baseURL: "https://openrouter.ai/api/v1",
        apiKey: "sk-or-test-secret-67890",
        model: "google/gemma-4-26b-a4b-it:free",
      },
    });
  });

  it("classifies TPM, TPD, model_unavailable, schema_validation, auth, and transient errors accurately", () => {
    expect(
      classifyProviderError(
        new Error("Request too large for model `openai/gpt-oss-120b` on tokens per minute (TPM): Limit 8000, Requested 8069")
      )
    ).toMatchObject({ category: "tpm_limit", retryable: false });

    expect(
      classifyProviderError(
        new Error("Rate limit reached on tokens per day (TPD): Limit 200000, Used 198000")
      )
    ).toMatchObject({ category: "tpd_limit", retryable: false });

    expect(
      classifyProviderError(
        new Error("Rate limit exceeded: free-models-per-day")
      )
    ).toMatchObject({ category: "tpd_limit", retryable: false });

    expect(
      classifyProviderError(
        new Error("This model is unavailable for free. code: 404")
      )
    ).toMatchObject({ category: "model_unavailable", retryable: false });

    expect(
      classifyProviderError(
        new Error("Tool call validation failed: parameters for tool preview_order did not match schema")
      )
    ).toMatchObject({ category: "schema_validation", retryable: false });

    expect(
      classifyProviderError(new Error("429 Rate limit reached. Please try again in 1.2s"))
    ).toMatchObject({ category: "transient_rate_limit", retryable: true, retryDelayMs: 1200 });

    expect(
      classifyProviderError(new Error("503 Service Unavailable / timeout"))
    ).toMatchObject({ category: "transient_server", retryable: true });
  });

  it("redacts API keys and bearer tokens from error messages", () => {
    const sanitized = sanitizeErrorMessage(
      new Error("Failed with gsk_abc123XYZ and sk-or-v1-secret and Bearer eyJhbGciOi.123")
    );
    expect(sanitized).not.toContain("gsk_abc123XYZ");
    expect(sanitized).not.toContain("sk-or-v1-secret");
    expect(sanitized).not.toContain("eyJhbGciOi.123");
    expect(sanitized).toContain("[REDACTED_KEY]");
  });

  it("fails over immediately without retrying non-retryable TPM/TPD errors and passes maxRetries: 0", async () => {
    mocks.generateText
      .mockRejectedValueOnce(
        new Error("Request too large on tokens per minute (TPM): Limit 8000, Requested 9000")
      )
      .mockResolvedValueOnce({ text: "Fallback worked", steps: [] });

    const res = await generateWithFallback({
      system: "system",
      messages: [{ role: "user", content: "hi" }],
      tools: {},
    });

    expect(res.fallbackUsed).toBe(true);
    expect(res.providerUsed).toBe("openrouter");
    expect(res.errors).toHaveLength(1);
    expect(res.errors[0].category).toBe("tpm_limit");
    // 1 primary call + 1 fallback call (no wasted retry on TPM error)
    expect(mocks.generateText).toHaveBeenCalledTimes(2);
    expect(mocks.generateText.mock.calls[0][0].maxRetries).toBe(0);
    expect(mocks.generateText.mock.calls[1][0].maxRetries).toBe(0);
  });

  it("retries transient server errors at most once before failing over", async () => {
    mocks.generateText
      .mockRejectedValueOnce(new Error("503 Service overloaded"))
      .mockRejectedValueOnce(new Error("503 Service overloaded"))
      .mockResolvedValueOnce({ text: "Fallback succeeded", steps: [] });

    const res = await generateWithFallback({
      system: "system",
      messages: [{ role: "user", content: "hi" }],
      tools: {},
    });

    expect(res.fallbackUsed).toBe(true);
    expect(mocks.generateText).toHaveBeenCalledTimes(3);
  });

  it("succeeds directly on primary Groq provider without invoking fallback", async () => {
    mocks.generateText.mockResolvedValueOnce({
      text: "Primary Groq response",
      steps: [],
    });

    const res = await generateWithFallback({
      system: "system",
      messages: [{ role: "user", content: "hi" }],
      tools: {},
    });

    expect(res.providerUsed).toBe("groq");
    expect(res.modelUsed).toBe("openai/gpt-oss-120b");
    expect(res.fallbackUsed).toBe(false);
    expect(res.errors).toEqual([]);
    expect(res.result.text).toBe("Primary Groq response");
    expect(mocks.generateText).toHaveBeenCalledTimes(1);
    expect(mocks.buildLanguageModel).toHaveBeenCalledTimes(1);
    expect(mocks.buildLanguageModel.mock.calls[0][0].provider).toBe("groq");
  });

  it("does not retry permanent auth/404/schema/TPD/unknown errors and caps total attempts", async () => {
    const permanentErrors = [
      new Error("401 Unauthorized: Invalid API key gsk_secret_abc"),
      new Error("This model does not exist (code: 404)"),
      new Error("Tool call validation failed: did not match schema"),
      new Error("Rate limit reached on tokens per day (TPD)"),
      new Error("Unexpected permanent failure"),
    ];

    for (const err of permanentErrors) {
      mocks.generateText.mockReset();
      mocks.generateText
        .mockRejectedValueOnce(err)
        .mockResolvedValueOnce({ text: "Fallback ok", steps: [] });

      const res = await generateWithFallback({
        system: "system",
        messages: [{ role: "user", content: "hi" }],
        tools: {},
      });

      expect(res.fallbackUsed).toBe(true);
      expect(res.providerUsed).toBe("openrouter");
      expect(mocks.generateText).toHaveBeenCalledTimes(2);
    }
  });

  it("bounds retries and throws sanitized AppError when both providers fail without leaking secrets", async () => {
    mocks.generateText
      .mockRejectedValueOnce(new Error("503 timeout using gsk_live_secret_111"))
      .mockRejectedValueOnce(new Error("503 timeout using Bearer gsk_live_secret_111"))
      .mockRejectedValueOnce(new Error("502 bad gateway sk-or-v1-live_secret_222"))
      .mockRejectedValueOnce(new Error("502 bad gateway sk-or-v1-live_secret_222"));

    let caught: unknown;
    try {
      await generateWithFallback({
        system: "system",
        messages: [{ role: "user", content: "hi" }],
        tools: {},
      });
    } catch (err) {
      caught = err;
    }

    // 2 attempts on primary + 2 attempts on fallback = 4 max; no retry amplification
    expect(mocks.generateText).toHaveBeenCalledTimes(4);
    expect(caught).toBeInstanceOf(AppError);

    const appErr = caught as AppError;
    expect(appErr.code).toBe("AI_PROVIDERS_UNAVAILABLE");
    expect(appErr.statusCode).toBe(503);
    const serialized = JSON.stringify({
      message: appErr.message,
      details: appErr.details,
    });
    expect(serialized).not.toContain("gsk_live_secret_111");
    expect(serialized).not.toContain("sk-or-v1-live_secret_222");
    expect(serialized).toContain("[REDACTED_KEY]");
  });

  it("streams primary success, falls back once on stream error, and returns sanitized fallback message when both fail", async () => {
    const makeTextStream = (text: string) => ({
      toUIMessageStream: () =>
        new ReadableStream({
          start(controller) {
            controller.enqueue({ type: "start" });
            controller.enqueue({ type: "text-start", id: "t1" });
            controller.enqueue({ type: "text-delta", id: "t1", delta: text });
            controller.enqueue({ type: "text-end", id: "t1" });
            controller.close();
          },
        }),
    });

    const makeErrorStream = (err: Error) => ({
      toUIMessageStream: ({ onError }: { onError?: (e: unknown) => string }) =>
        new ReadableStream({
          start(controller) {
            const errorText = onError ? onError(err) : err.message;
            controller.enqueue({ type: "start" });
            controller.enqueue({ type: "error", errorText });
            controller.close();
          },
        }),
    });

    // 1. Primary stream success
    mocks.streamText.mockReturnValueOnce(makeTextStream("Primary stream ok"));
    const primaryResp = streamGenieWithFallback({
      system: "system",
      messages: [{ role: "user", content: "hi" }],
      tools: {},
    });
    const primaryBody = await primaryResp.text();
    expect(primaryBody).toContain("Primary stream ok");
    expect(mocks.streamText).toHaveBeenCalledTimes(1);

    // 2. Primary transient stream error -> retries once -> falls back once to OpenRouter
    mocks.streamText.mockReset();
    mocks.streamText
      .mockReturnValueOnce(makeErrorStream(new Error("503 overloaded gsk_stream_secret")))
      .mockReturnValueOnce(makeErrorStream(new Error("503 overloaded gsk_stream_secret")))
      .mockReturnValueOnce(makeTextStream("Fallback stream ok"));

    const fallbackResp = streamGenieWithFallback({
      system: "system",
      messages: [{ role: "user", content: "hi" }],
      tools: {},
    });
    const fallbackBody = await fallbackResp.text();
    expect(fallbackBody).toContain("Fallback stream ok");
    expect(fallbackBody).not.toContain("gsk_stream_secret");
    expect(fallbackBody).not.toContain("503 overloaded");
    expect(mocks.streamText).toHaveBeenCalledTimes(3);

    // 3. Both providers fail in stream mode -> safe client message & sanitized console.error
    mocks.streamText.mockReset();
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      mocks.streamText
        .mockReturnValueOnce(makeErrorStream(new Error("401 unauthorized gsk_secret_one")))
        .mockReturnValueOnce(makeErrorStream(new Error("404 model missing sk-or-secret_two")));

      const bothFailResp = streamGenieWithFallback({
        system: "system",
        messages: [{ role: "user", content: "hi" }],
        tools: {},
      });
      const bothFailBody = await bothFailResp.text();
      expect(bothFailBody).toContain(
        "Genie's AI providers are currently rate-limited or unavailable"
      );
      expect(bothFailBody).not.toContain("gsk_secret_one");
      expect(bothFailBody).not.toContain("sk-or-secret_two");
      expect(mocks.streamText).toHaveBeenCalledTimes(2);
      expect(errSpy).toHaveBeenCalledTimes(1);
      const logged = errSpy.mock.calls[0].join(" ");
      expect(logged).not.toContain("gsk_secret_one");
      expect(logged).not.toContain("sk-or-secret_two");
      expect(logged).toContain("[REDACTED_KEY]");
    } finally {
      errSpy.mockRestore();
    }
  });
});

describe("AI provider configuration defaults", () => {
  it("defaults fallback model to google/gemma-4-26b-a4b-it:free when AI_FALLBACK_MODEL is unset", async () => {
    const actualProvider = await vi.importActual<typeof import("@/lib/ai/provider")>(
      "@/lib/ai/provider"
    );
    const prevFallbackKey = process.env.AI_FALLBACK_API_KEY;
    const prevFallbackModel = process.env.AI_FALLBACK_MODEL;
    try {
      process.env.AI_FALLBACK_API_KEY = "sk-or-test-key";
      delete process.env.AI_FALLBACK_MODEL;
      const { fallback } = actualProvider.getConfiguredProviders();
      expect(fallback?.provider).toBe("openrouter");
      expect(fallback?.model).toBe("google/gemma-4-26b-a4b-it:free");

      process.env.AI_FALLBACK_MODEL = "nvidia/nemotron-3.5-super-vl:free";
      const overridden = actualProvider.getConfiguredProviders();
      expect(overridden.fallback?.model).toBe("nvidia/nemotron-3.5-super-vl:free");
    } finally {
      if (prevFallbackKey === undefined) delete process.env.AI_FALLBACK_API_KEY;
      else process.env.AI_FALLBACK_API_KEY = prevFallbackKey;
      if (prevFallbackModel === undefined) delete process.env.AI_FALLBACK_MODEL;
      else process.env.AI_FALLBACK_MODEL = prevFallbackModel;
    }
  });
});
