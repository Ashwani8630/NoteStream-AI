"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Bot,
  Loader2,
  MessageSquare,
  Send,
  User,
} from "lucide-react";
import type { ChatMessage, MeetingNoteReport } from "@/lib/schema";

interface MeetingChatProps {
  report: MeetingNoteReport;
  transcriptContext: string;
  messages: ChatMessage[];
  onMessagesChange: (messages: ChatMessage[]) => void;
}

const SUGGESTED_PROMPTS = [
  "What are the highest-priority action items?",
  "Summarize the main decisions made",
  "What deadlines or blockers were mentioned?",
  "Are there any unresolved open questions?",
];

export function MeetingChat({
  report,
  transcriptContext,
  messages,
  onMessagesChange,
}: MeetingChatProps) {
  const [input, setInput] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const messageCounterRef = useRef(0);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isSending]);

  const sendMessage = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || isSending) return;

    setError(null);
    messageCounterRef.current += 1;
    const userMessage: ChatMessage = {
      id: `user-${messageCounterRef.current}`,
      role: "user",
      content: trimmed,
    };

    const nextMessages = [...messages, userMessage];
    onMessagesChange(nextMessages);
    setInput("");
    setIsSending(true);

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          report,
          transcriptContext,
          messages: nextMessages,
        }),
      });

      const data = (await response.json()) as { reply?: string; error?: string };

      if (!response.ok || !data.reply) {
        throw new Error(data.error || "Failed to get a response.");
      }

      messageCounterRef.current += 1;
      const assistantMessage: ChatMessage = {
        id: `assistant-${messageCounterRef.current}`,
        role: "assistant",
        content: data.reply,
      };
      onMessagesChange([...nextMessages, assistantMessage]);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Something went wrong while sending your question."
      );
    } finally {
      setIsSending(false);
    }
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    void sendMessage(input);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void sendMessage(input);
    }
  };

  return (
    <aside
      aria-label="Follow-up Q&A Chat"
      className="flex flex-col h-[560px] lg:h-[calc(100vh-9rem)] lg:sticky lg:top-6 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-sm overflow-hidden"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-zinc-200 dark:border-zinc-800 px-4 py-3.5 bg-zinc-50/70 dark:bg-zinc-950/40">
        <div className="flex items-center gap-2 min-w-0">
          <MessageSquare
            className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0"
            aria-hidden="true"
          />
          <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
            Follow-up Q&A
          </h2>
        </div>
        <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 shrink-0">
          Grounded in notes
        </span>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {messages.length === 0 ? (
          <div className="space-y-4 py-2">
            <div className="rounded-xl bg-zinc-50 dark:bg-zinc-950/60 border border-zinc-200/80 dark:border-zinc-800 p-3.5 text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
              Ask any question about{" "}
              <span className="font-medium text-zinc-900 dark:text-zinc-200">
                {report.title}
              </span>
              . Answers are grounded strictly in the analyzed recording and transcript.
            </div>
            <div>
              <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-2">
                Suggested questions
              </p>
              <div className="flex flex-wrap gap-1.5">
                {SUGGESTED_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    disabled={isSending}
                    onClick={() => void sendMessage(prompt)}
                    className="text-left text-xs rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 hover:bg-zinc-50 dark:hover:bg-zinc-800 px-2.5 py-1.5 text-zinc-700 dark:text-zinc-300 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex items-start gap-2.5 ${
                msg.role === "user" ? "flex-row-reverse" : ""
              }`}
            >
              <div
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${
                  msg.role === "user"
                    ? "bg-indigo-600 text-white"
                    : "bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300"
                }`}
              >
                {msg.role === "user" ? (
                  <User className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <Bot className="w-3.5 h-3.5" aria-hidden="true" />
                )}
              </div>
              <div
                className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-wrap ${
                  msg.role === "user"
                    ? "bg-indigo-600 text-white rounded-tr-sm"
                    : "bg-zinc-100 dark:bg-zinc-800/80 text-zinc-800 dark:text-zinc-100 rounded-tl-sm"
                }`}
              >
                {msg.content}
              </div>
            </div>
          ))
        )}

        {isSending && (
          <div className="flex items-start gap-2.5">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300">
              <Bot className="w-3.5 h-3.5" aria-hidden="true" />
            </div>
            <div className="inline-flex items-center gap-2 rounded-2xl rounded-tl-sm bg-zinc-100 dark:bg-zinc-800/80 px-3.5 py-2.5 text-xs text-zinc-500 dark:text-zinc-400">
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              Searching notes...
            </div>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-3 py-2 text-xs text-red-700 dark:text-red-300"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Input form */}
      <form
        onSubmit={handleSubmit}
        className="border-t border-zinc-200 dark:border-zinc-800 p-3 bg-zinc-50/70 dark:bg-zinc-950/40"
      >
        <div className="flex items-end gap-2">
          <textarea
            rows={1}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Ask a follow-up question..."
            disabled={isSending}
            aria-label="Follow-up question"
            className="flex-1 resize-none rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 max-h-28"
          />
          <button
            type="submit"
            disabled={isSending || !input.trim()}
            aria-label="Send question"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Send className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </form>
    </aside>
  );
}
