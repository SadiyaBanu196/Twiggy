"use client";

import React, { useEffect, useRef, useState } from "react";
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
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import type { UserProfile } from "@/types";

const SUGGESTED_PROMPTS = [
  "I want something spicy and vegetarian under ₹300 arriving in 30 mins",
  "Bhai kuch veg aur mild spicy dikhao 250 ke andar",
  "Show me Jain-friendly options near me",
  "What's the status of my recent order?",
  "Order my usual",
];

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
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const lastSpokenIdRef = useRef<string | null>(null);

  const { messages, sendMessage, status, error } = useChat({
    transport: new DefaultChatTransport({
      api: "/api/chat",
    }),
    onFinish: () => {
      onCartOrOrderChanged();
    },
  });

  useEffect(() => {
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    setSpeechSupported(Boolean(win.SpeechRecognition || win.webkitSpeechRecognition));
  }, []);

  useEffect(() => {
    scrollRef.current?.scrollTo({
      top: scrollRef.current.scrollHeight,
      behavior: "smooth",
    });
  }, [messages, status]);

  // Refresh live cart whenever a tool finishes executing
  useEffect(() => {
    const last = messages[messages.length - 1];
    if (!last || last.role !== "assistant") return;
    const hasCartToolOutput = last.parts.some(
      (p) =>
        isToolUIPart(p) &&
        p.state === "output-available" &&
        ["add_to_cart", "place_order", "preview_order"].includes(getToolName(p))
    );
    if (hasCartToolOutput) {
      onCartOrOrderChanged();
    }
  }, [messages, onCartOrOrderChanged]);

  // Optional browser TTS for completed assistant replies
  useEffect(() => {
    if (!ttsEnabled || status !== "ready") return;
    const last = messages[messages.length - 1];
    if (!last || last.role !== "assistant" || last.id === lastSpokenIdRef.current) {
      return;
    }
    const text = last.parts
      .filter((p) => p.type === "text")
      .map((p) => p.text)
      .join(" ")
      .trim();
    if (!text || typeof window === "undefined" || !("speechSynthesis" in window)) {
      return;
    }
    lastSpokenIdRef.current = last.id;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = voiceLang;
    window.speechSynthesis.speak(utterance);
  }, [messages, status, ttsEnabled, voiceLang]);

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
    if (!input.trim() || status !== "ready") return;
    sendMessage({ text: input.trim() });
    setInput("");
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
              Protected by {profile.diet} diet ·{" "}
              {profile.allergens.length > 0
                ? `no ${profile.allergens.join(", ")}`
                : "no allergens"}{" "}
              · {profile.city}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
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
        {messages.length === 0 && (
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
                  onClick={() => sendMessage({ text: prompt })}
                  className="cursor-pointer rounded-xl border border-[var(--border)] bg-[var(--muted)]/50 px-3 py-1.5 text-left text-xs transition-colors hover:bg-[var(--accent)]"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        )}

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
                  return (
                    <div key={idx} className="whitespace-pre-wrap leading-relaxed">
                      {part.text}
                    </div>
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
                      className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-2.5 text-xs"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedTools((prev) => ({
                            ...prev,
                            [callId]: !prev[callId],
                          }))
                        }
                        className="flex w-full cursor-pointer items-center justify-between gap-2 text-left"
                      >
                        <span className="flex items-center gap-1.5 font-medium">
                          <Wrench className="h-3.5 w-3.5 text-[var(--primary)]" />
                          <code>{toolName}</code>
                        </span>
                        <span className="flex items-center gap-1.5">
                          {isDone ? (
                            <Badge variant="veg" className="px-1.5 py-0 text-[10px]">
                              <CheckCircle2 className="h-3 w-3" />
                              Done
                            </Badge>
                          ) : isErr ? (
                            <Badge variant="danger" className="px-1.5 py-0 text-[10px]">
                              <AlertCircle className="h-3 w-3" />
                              Error
                            </Badge>
                          ) : (
                            <Badge variant="muted" className="px-1.5 py-0 text-[10px]">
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

                      {isOpen && (
                        <div className="mt-2 space-y-1.5 border-t border-[var(--border)] pt-2 text-[11px]">
                          <div>
                            <span className="font-semibold text-[var(--muted-foreground)]">
                              Input:
                            </span>
                            <pre className="mt-0.5 max-h-28 overflow-auto rounded bg-[var(--muted)] p-1.5">
                              {JSON.stringify(part.input, null, 2)}
                            </pre>
                          </div>
                          {part.state === "output-available" && (
                            <div>
                              <span className="font-semibold text-[var(--muted-foreground)]">
                                Output:
                              </span>
                              <pre className="mt-0.5 max-h-40 overflow-auto rounded bg-[var(--muted)] p-1.5">
                                {JSON.stringify(part.output, null, 2)}
                              </pre>
                            </div>
                          )}
                          {part.state === "output-error" && (
                            <p className="text-red-600 dark:text-red-400">
                              {part.errorText}
                            </p>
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
          disabled={isBusy}
        />
        <Button type="submit" disabled={isBusy || !input.trim()}>
          <Send className="h-4 w-4" />
        </Button>
      </form>
    </Card>
  );
}
