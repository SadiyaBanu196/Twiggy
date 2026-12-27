"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, getToolName, isToolUIPart } from "ai";
import {
  Sparkles,
  Send,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Wrench,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ChevronDown,
  ChevronUp,
  Plus,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { MarkdownMessage } from "@/components/chat/MarkdownMessage";
import { ToolResultView } from "@/components/chat/ToolResultView";
import {
  isCartMutatingTool,
  isFailedToolOutput,
} from "@/lib/chat/tool-refresh";
import {
  createConversationClient,
  deleteConversationClient,
  getConversationClient,
  listConversationsClient,
  listMessagesClient,
  saveMessageClient,
  type Conversation,
} from "@/lib/chat/history-client";
import {
  collectToolCallIds,
  storedMessagesToUIMessages,
} from "@/lib/chat/stored-messages";
import { prepareSpeechText } from "@/lib/tts/speech-text";
import { allergenLabel, dietLabel } from "@/lib/format/labels";
import type { UserProfile } from "@/types";

const SUGGESTED_PROMPTS = [
  "I want something spicy and vegetarian under ₹300 arriving in 30 mins",
  "Bhai kuch veg aur mild spicy dikhao 250 ke andar",
  "Show me Jain-friendly options near me",
  "What's the status of my recent order?",
  "Order my usual",
];

const CHAT_TRANSPORT = new DefaultChatTransport({
  api: "/api/chat",
});

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}

export function GenieChat({
  profile,
  onCartOrOrderChanged,
}: {
  profile: UserProfile;
  onCartOrOrderChanged: () => void;
}) {
  const [input, setInput] = useState("");
  const [expandedTools, setExpandedTools] = useState<Record<string, boolean>>({});
  const [listening, setListening] = useState(false);
  const [voiceLang, setVoiceLang] = useState<"en-IN" | "hi-IN">("en-IN");
  const [ttsEnabled, setTtsEnabled] = useState(false);
  const [speechSupported, setSpeechSupported] = useState(false);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
const [historyError, setHistoryError] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const lastPersistedIdRef = useRef<string | null>(null);
  const lastTtsSpokenIdRef = useRef<string | null>(null);
  const selectedVoiceRef = useRef<SpeechSynthesisVoice | null>(null);
  const voicesLoadedRef = useRef(false);
  const refreshedToolCallIdsRef = useRef<Set<string>>(new Set());
  const historyLoadedRef = useRef(false);
  const loadedProfileRef = useRef<string | null>(null);
  const conversationRequestIdRef = useRef(0);

  const {
    messages,
    sendMessage,
    status,
    error,
    setMessages,
  } = useChat({
    transport: CHAT_TRANSPORT,
  });

  useEffect(() => {
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    setSpeechSupported(Boolean(win.SpeechRecognition || win.webkitSpeechRecognition));
  }, []);

  // Load available speech synthesis voices and select a female-sounding voice.
  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;

    const synth = window.speechSynthesis;
    let voices: SpeechSynthesisVoice[] = [];

    const loadVoices = () => {
      voices = synth.getVoices().sort((a, b) =>
        a.name.localeCompare(b.name)
      );
      const targetLang = voiceLang === "hi-IN" ? "hi-IN" : "en-IN";
      const langVoices = voices.filter((v) => v.lang.startsWith(targetLang.slice(0, 2)));

      // Prefer voices whose name suggests a female voice without claiming gender.
      const femaleCandidates = langVoices.filter((v) =>
        /female|woman|girl|kadambari|adi|sara|zoo|mia|emma|olivia|ava|isabella|samantha|victoria|moira|tessa|alex|karen|susan|moira|melina|mariska|catherine|reed|bell|carl|samantha|moira|tessa|alex|karen|susan/i.test(v.name)
      );

      const preferred = femaleCandidates[0] ?? langVoices[0] ?? voices[0];
      if (preferred && preferred !== selectedVoiceRef.current) {
        selectedVoiceRef.current = preferred;
      }
      voicesLoadedRef.current = true;
    };

    loadVoices();
    synth.addEventListener("voiceschanged", loadVoices);
    return () => synth.removeEventListener("voiceschanged", loadVoices);
  }, [voiceLang]);

  const messageCount = messages.length;
  const lastMessageId = messages[messages.length - 1]?.id;

  // Scroll once per new message/status transition, not on every streamed token.
  useEffect(() => {
    scrollRef.current?.scrollTo({
      top: scrollRef.current.scrollHeight,
      behavior: "smooth",
    });
  }, [messageCount, lastMessageId, status]);

  // Load a conversation and hydrate the chat with its stored messages.
  const loadConversation = useCallback(
    async (targetId: string | null, requestId: number) => {
      historyLoadedRef.current = false;
      setHistoryLoading(true);
      setHistoryError(null);

      try {
        let conversation = targetId ? await getConversationClient(targetId) : null;
        if (!conversation) {
          const conversations = await listConversationsClient();
          conversation = conversations[0] ?? null;
          if (!conversation) {
            conversation = await createConversationClient("New Conversation");
          }
        }
        if (requestId !== conversationRequestIdRef.current || !conversation) {
          return false;
        }

        let stored = await listMessagesClient(conversation.id);
        if (stored === null) {
          const conversations = await listConversationsClient();
          conversation = conversations[0] ?? null;
          if (!conversation) return false;
          stored = await listMessagesClient(conversation.id);
        }
        if (
          requestId !== conversationRequestIdRef.current ||
          !conversation ||
          stored === null
        ) {
          return false;
        }

        const activeConversation = conversation;
        const uiMessages = storedMessagesToUIMessages(stored);
        setConversations((current) =>
          current.some((item) => item.id === activeConversation.id)
            ? current
            : [activeConversation, ...current]
        );
        setConversationId(activeConversation.id);
        setMessages(uiMessages);
        lastPersistedIdRef.current = stored[stored.length - 1]?.id ?? null;
        lastTtsSpokenIdRef.current = stored[stored.length - 1]?.id ?? null;
        refreshedToolCallIdsRef.current = collectToolCallIds(uiMessages);
        historyLoadedRef.current = true;
        return true;
      } catch (err) {
        setHistoryError(
          err instanceof Error ? err.message : "Failed to restore conversation"
        );
        return false;
      } finally {
        if (requestId === conversationRequestIdRef.current) {
          setHistoryLoading(false);
        }
      }
    },
    [setMessages]
  );

  // Chat starts fresh; no automatic history restoration.
  useEffect(() => {}, []);

  // Refresh once per completed tool call that actually changed persisted cart state.
  useEffect(() => {
    const newlyCompletedToolCallIds: string[] = [];

    for (const message of messages) {
      if (message.role !== "assistant") continue;

      for (const part of message.parts) {
        if (!isToolUIPart(part) || part.state !== "output-available") continue;
        if (!isCartMutatingTool(getToolName(part))) continue;

        const callId = part.toolCallId;
        if (!callId || refreshedToolCallIdsRef.current.has(callId)) continue;

        refreshedToolCallIdsRef.current.add(callId);

        if (!isFailedToolOutput(part.output)) {
          newlyCompletedToolCallIds.push(callId);
        }
      }
    }

    if (newlyCompletedToolCallIds.length > 0) {
      onCartOrOrderChanged();
    }
  }, [messages, onCartOrOrderChanged]);

  // Persist completed assistant responses (including tool calls/results).
  useEffect(() => {
    if (!conversationId || !historyLoadedRef.current) return;
    const last = messages[messages.length - 1];
    if (!last || last.role !== "assistant") return;
    if (last.id === lastPersistedIdRef.current) return;

    // Only persist when the response is complete (not mid-stream).
    if (status !== "ready") return;

    const textParts = last.parts.filter((part) => part.type === "text");
    const hasContent =
      textParts.some((part) => part.text) ||
      last.parts.some((part) => isToolUIPart(part));
    if (!hasContent) return;

    lastPersistedIdRef.current = last.id;

    const assistantText = textParts.map((part) => part.text).join(" ").trim();

    const toolCalls = last.parts
      .filter(
        (part) =>
          isToolUIPart(part) &&
          (part.state === "input-streaming" ||
            part.state === "input-available" ||
            part.state === "approval-requested")
      )
      .map((part) => ({
        toolCallId: part.toolCallId,
        toolName: getToolName(part),
        input: part.input,
      }));

    const toolResults = last.parts
      .filter(
        (part) =>
          isToolUIPart(part) &&
          (part.state === "output-available" || part.state === "output-error")
      )
      .map((part) => ({
        toolCallId: part.toolCallId,
        toolName: getToolName(part),
        output:
          part.state === "output-available"
            ? part.output
            : (part as { errorText?: string }).errorText,
      }));

    void saveMessageClient(
      conversationId,
      "assistant",
      assistantText,
      toolCalls,
      toolResults,
      last.parts
    ).catch(() => {
      // Persistence failures must not break chat UX.
    });
  }, [messages, status, conversationId, profile.id]);

  // Optional browser TTS for completed assistant replies
  useEffect(() => {
    if (!ttsEnabled || status !== "ready") return;
    const last = messages[messages.length - 1];
    if (!last || last.role !== "assistant" || last.id === lastTtsSpokenIdRef.current) {
      return;
    }
    const rawText = last.parts
      .filter((p) => p.type === "text")
      .map((p) => p.text)
      .join(" ")
      .trim();
    const text = prepareSpeechText(rawText);
    if (!text || typeof window === "undefined" || !("speechSynthesis" in window)) {
      return;
    }
    lastTtsSpokenIdRef.current = last.id;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = voiceLang;
    if (selectedVoiceRef.current) {
      utterance.voice = selectedVoiceRef.current;
    }
    window.speechSynthesis.speak(utterance);
  }, [messages, status, ttsEnabled, voiceLang]);

  const submitText = useCallback(
    (text: string) => {
      const userText = text.trim();
      if (!userText || status !== "ready") return;

      if (conversationId) {
        void saveMessageClient(
          conversationId,
          "user",
          userText,
          [],
          [],
          [{ type: "text", text: userText }]
        ).catch(() => {
          // Persistence failures must not break chat UX.
        });
      }

      setInput("");
      sendMessage({ text: userText });
    },
    [conversationId, sendMessage, status]
  );

  const startNewConversation = useCallback(async () => {
    const requestId = ++conversationRequestIdRef.current;
    try {
      const created = await createConversationClient("New Conversation");
      if (!created || requestId !== conversationRequestIdRef.current) return;
      setConversationId(created.id);
      setMessages([]);
      setConversations((current) =>
        current.some((item) => item.id === created.id)
          ? current
          : [created, ...current]
      );
      lastPersistedIdRef.current = null;
      lastTtsSpokenIdRef.current = null;
      refreshedToolCallIdsRef.current = new Set();
      historyLoadedRef.current = true;
      setHistoryLoading(false);
    } catch {
      // Swallow; new conversation is not critical for chat UX.
    }
  }, [setMessages]);

  const switchConversation = useCallback(
    async (nextConversationId: string) => {
      if (
        !nextConversationId ||
        nextConversationId === conversationId ||
        historyLoading
      ) {
        return;
      }
      await loadConversation(
        nextConversationId,
        ++conversationRequestIdRef.current
      ).catch(() => {
        historyLoadedRef.current = true;
        setHistoryLoading(false);
      });
    },
    [conversationId, historyLoading, loadConversation]
  );

  const deleteCurrentConversation = useCallback(async () => {
    if (!conversationId) return;
    try {
      await deleteConversationClient(conversationId);
      setConversations((current) =>
        current.filter((item) => item.id !== conversationId)
      );
    } catch {
      // Swallow; deletion failures should not block starting fresh.
    }
    await startNewConversation();
  }, [conversationId, startNewConversation]);

  const toggleMic = () => {
    if (!speechSupported) return;
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const Rec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Rec) return;

    const rec = new Rec();
    rec.lang = voiceLang;
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript ?? "";
      if (transcript.trim()) {
        setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    submitText(input);
  };

  const isBusy = status === "submitted" || status === "streaming";

  return (
    <Card className="flex h-[74vh] min-h-[540px] flex-col overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--muted)]/40 px-4 py-3">
        <div className="flex items-center gap-2">
          <Sparkles className="h-5 w-5 text-[var(--primary)]" />
          <div>
            <h2 className="text-sm font-semibold">Genie Ordering Assistant</h2>
            <p className="text-xs text-[var(--muted-foreground)]">
              Protected by {dietLabel(profile.diet)} diet ·{" "}
              {profile.allergens.length > 0
                ? `no ${profile.allergens.map(allergenLabel).join(", ")}`
                : "no allergens"}{" "}
              · {profile.city}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {!historyLoading && conversationId && (
            <div className="flex items-center gap-2">
              <select
                value={conversationId}
                onChange={(event) => void switchConversation(event.target.value)}
                disabled={historyLoading}
                aria-label="Switch conversation"
                className="h-8 max-w-[14rem] truncate rounded-lg border border-[var(--border)] bg-[var(--card)] px-2 text-xs"
              >
                {conversations.length === 0 && (
                  <option value={conversationId}>New conversation</option>
                )}
                {conversations.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.title}
                  </option>
                ))}
              </select>
              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={startNewConversation}
                className="h-8 w-8"
                title="Start a new conversation"
              >
                <Plus className="h-4 w-4" />
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={() => void deleteCurrentConversation()}
                className="h-8 w-8"
                title="Delete current conversation"
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          )}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() =>
              setVoiceLang((l) => (l === "en-IN" ? "hi-IN" : "en-IN"))
            }
            className="h-8 text-xs"
            title="Switch voice language between Indian English and Hindi/Hinglish"
          >
            {voiceLang}
          </Button>
          <Button
            type="button"
            variant={ttsEnabled ? "default" : "outline"}
            size="icon"
            className="h-8 w-8"
            onClick={() => {
              if (ttsEnabled && "speechSynthesis" in window) {
                window.speechSynthesis.cancel();
              }
              setTtsEnabled((v) => !v);
            }}
            title={ttsEnabled ? "Mute voice replies" : "Read replies aloud (TTS)"}
          >
            {ttsEnabled ? (
              <Volume2 className="h-4 w-4" />
            ) : (
              <VolumeX className="h-4 w-4" />
            )}
          </Button>
        </div>
      </div>

      <div ref={scrollRef} className="flex-1 space-y-4 overflow-y-auto p-4">
        {messages.length === 0 && !historyLoading ? (
          <div className="space-y-4 rounded-2xl border border-dashed border-[var(--border)] p-5">
            <div>
              <h3 className="text-sm font-semibold">
                Ask Genie in English or Hinglish
              </h3>
              <p className="mt-1 text-xs text-[var(--muted-foreground)]">
                Every search, cart update, and order preview runs through the same
                authenticated MCP tools &amp; deterministic safety backend.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {SUGGESTED_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => submitText(prompt)}
                  disabled={isBusy}
                  className="cursor-pointer rounded-xl border border-[var(--border)] bg-[var(--muted)]/50 px-3 py-2 text-left text-xs transition-colors hover:bg-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <>
            {messages.map((message) => (
              <div
                key={message.id}
                className={`flex flex-col gap-2 ${
                  message.role === "user" ? "items-end" : "items-start"
                }`}
              >
                <div
                  className={`max-w-[90%] space-y-2 rounded-2xl px-4 py-3 text-sm ${
                    message.role === "user"
                      ? "bg-[var(--primary)] text-[var(--primary-foreground)]"
                      : "border border-[var(--border)] bg-[var(--muted)]/40"
                  }`}
                >
                  {message.parts.map((part, idx) => {
                    if (part.type === "text") {
                      if (!part.text) return null;
                      if (message.role === "user") {
                        return (
                          <div
                            key={idx}
                            className="whitespace-pre-wrap leading-relaxed"
                          >
                            {part.text}
                          </div>
                        );
                      }
                      return (
                        <MarkdownMessage
                          key={idx}
                          text={part.text}
                          className="text-sm"
                        />
                      );
                    }

                    if (isToolUIPart(part)) {
                      const toolName = getToolName(part);
                      const callId = part.toolCallId;
                      const isOpen = Boolean(expandedTools[callId]);
                      const isDone = part.state === "output-available";
                      const isErr = part.state === "output-error";

                      return (
                        <div
                          key={callId}
                          className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-3 text-xs"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedTools((prev) => ({
                                ...prev,
                                [callId]: !prev[callId],
                              }))
                            }
                            aria-expanded={isOpen}
                            className="flex w-full cursor-pointer items-center justify-between gap-2 text-left"
                          >
                            <span className="flex items-center gap-2 font-medium">
                              <Wrench className="h-3.5 w-3.5 text-[var(--primary)]" />
                              <code>{toolName}</code>
                            </span>
                            <span className="flex items-center gap-2">
                              {isDone ? (
                                <Badge variant="veg" className="px-2 py-0 text-xs">
                                  <CheckCircle2 className="h-3 w-3" />
                                  Done
                                </Badge>
                              ) : isErr ? (
                                <Badge variant="danger" className="px-2 py-0 text-xs">
                                  <AlertCircle className="h-3 w-3" />
                                  Error
                                </Badge>
                              ) : (
                                <Badge variant="muted" className="px-2 py-0 text-xs">
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                  Running
                                </Badge>
                              )}
                              {isOpen ? (
                                <ChevronUp className="h-3.5 w-3.5" />
                              ) : (
                                <ChevronDown className="h-3.5 w-3.5" />
                              )}
                            </span>
                          </button>

                          {isDone && (
                            <div className="mt-2">
                              <ToolResultView toolName={toolName} output={part.output} />
                            </div>
                          )}
                          {isErr && part.errorText && (
                            <p className="mt-2 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-300">
                              {part.errorText}
                            </p>
                          )}

                          {isOpen && (
                            <div className="mt-2 space-y-2 border-t border-[var(--border)] pt-2 text-xs">
                              <div>
                                <span className="font-semibold text-[var(--muted-foreground)]">
                                  Input:
                                </span>
                                <pre className="mt-1 max-h-28 overflow-auto rounded bg-[var(--muted)] p-2">
                                  {JSON.stringify(part.input, null, 2)}
                                </pre>
                              </div>
                              {part.state === "output-available" && (
                                <div>
                                  <span className="font-semibold text-[var(--muted-foreground)]">
                                    Raw output:
                                  </span>
                                  <pre className="mt-1 max-h-40 overflow-auto rounded bg-[var(--muted)] p-2">
                                    {JSON.stringify(part.output, null, 2)}
                                  </pre>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    }

                    return null;
                  })}
                </div>
              </div>
            ))}

            {isBusy && (
              <div className="flex items-center gap-2 text-xs text-[var(--muted-foreground)]">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Genie is checking restaurants &amp; safety rules...
              </div>
            )}

            {error && (
              <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-700 dark:text-red-300">
                {error.message || "AI request failed. Your cart and chat are safe."}
              </div>
            )}
          </>
        )}
      </div>

      <form
        onSubmit={handleSubmit}
        className="flex items-center gap-2 border-t border-[var(--border)] bg-[var(--card)] p-3"
      >
        {speechSupported && (
          <Button
            type="button"
            variant={listening ? "destructive" : "outline"}
            size="icon"
            onClick={toggleMic}
            title={listening ? "Stop voice input" : `Voice input (${voiceLang})`}
          >
            {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
          </Button>
        )}
        <Input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={
            listening
              ? "Listening..."
              : "Order in English or Hinglish (e.g. 'spicy veg under 300')..."
          }
          disabled={isBusy || historyLoading}
        />
        <Button type="submit" disabled={isBusy || !input.trim() || historyLoading}>
          <Send className="h-4 w-4" />
        </Button>
      </form>
    </Card>
  );
}
