"use client";

import React, { useState } from "react";
import { Bot, Copy, Send, Trash2, User } from "lucide-react";
import { api } from "@/services/api";
import { useToast } from "@/components/ui/ToastProvider";

interface AssistantTurn {
  id: string;
  role: "user" | "assistant";
  content: string;
  mode?: string;
  ts: string;
}

const SUGGESTED_PROMPTS = [
  "Summarize this meeting.",
  "What did Participant 02 discuss?",
  "Show the main discussion points.",
  "Identify important decisions.",
  "Generate meeting minutes.",
  "What were the action items?",
  "Search the transcript for latency.",
  "Summarize the last 5 minutes.",
];

export function AiAssistantPanel({ meetingId }: { meetingId: string }) {
  const { pushToast } = useToast();
  const [turns, setTurns] = useState<AssistantTurn[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);

  const sendPrompt = async (promptText: string) => {
    const clean = promptText.trim();
    if (!clean || loading) return;
    const nowStr = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    setTurns((prev) => [...prev, { id: `u-${Date.now()}`, role: "user", content: clean, ts: nowStr }]);
    setInput("");
    setLoading(true);
    try {
      const res = await api.queryAssistant(meetingId, clean);
      setTurns((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          content: res.reply,
          mode: res.mode,
          ts: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        },
      ]);
    } catch (err) {
      pushToast("Assistant Error", "error", err instanceof Error ? err.message : "Query failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-slate-800/80 pb-2.5">
        <div className="flex items-center gap-2">
          <Bot className="h-4 w-4 text-cyan-400" />
          <span className="text-xs font-semibold text-slate-200">AI Meeting Intelligence</span>
        </div>
        <button
          type="button"
          onClick={() => setTurns([])}
          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-slate-400 hover:bg-slate-800 hover:text-slate-200"
        >
          <Trash2 className="h-3 w-3" />
          Clear
        </button>
      </div>

      {/* Suggested prompts */}
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        {SUGGESTED_PROMPTS.slice(0, 6).map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => void sendPrompt(p)}
            className="rounded-lg border border-slate-700/80 bg-slate-900/70 px-2 py-1 text-[10px] text-slate-300 transition hover:border-cyan-500/40 hover:text-cyan-300"
          >
            {p}
          </button>
        ))}
      </div>

      {/* Conversation */}
      <div className="mt-3 flex-1 space-y-3 overflow-y-auto pr-1">
        {turns.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-800 p-4 text-center text-xs text-slate-500">
            Ask anything about this meeting. Responses use actual recorded transcript context only.
          </div>
        ) : (
          turns.map((t) => (
            <div key={t.id} className={`flex gap-2.5 ${t.role === "user" ? "flex-row-reverse" : ""}`}>
              <div
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${
                  t.role === "user" ? "bg-indigo-600 text-white" : "bg-cyan-500/20 text-cyan-300"
                }`}
              >
                {t.role === "user" ? <User className="h-3.5 w-3.5" /> : <Bot className="h-3.5 w-3.5" />}
              </div>
              <div
                className={`max-w-[85%] rounded-2xl px-3 py-2 text-xs leading-relaxed ${
                  t.role === "user"
                    ? "bg-indigo-600/25 text-slate-100"
                    : "border border-slate-800 bg-slate-900/80 text-slate-200"
                }`}
              >
                <div className="whitespace-pre-wrap">{t.content}</div>
                <div className="mt-1.5 flex items-center justify-between gap-2 text-[10px] text-slate-500">
                  <span>
                    {t.ts}
                    {t.mode ? ` • ${t.mode === "llm" ? "LLM" : "Transcript Index"}` : ""}
                  </span>
                  {t.role === "assistant" ? (
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard.writeText(t.content);
                        pushToast("Copied Response", "info");
                      }}
                      className="inline-flex items-center gap-1 hover:text-slate-300"
                    >
                      <Copy className="h-2.5 w-2.5" /> Copy
                    </button>
                  ) : null}
                </div>
              </div>
            </div>
          ))
        )}
        {loading ? (
          <div className="flex items-center gap-2 text-xs text-cyan-400">
            <Bot className="h-3.5 w-3.5 animate-pulse" />
            <span>Analyzing meeting transcript...</span>
          </div>
        ) : null}
      </div>

      {/* Input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendPrompt(input);
        }}
        className="mt-3 flex items-center gap-2 border-t border-slate-800/80 pt-3"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask about transcript, decisions, speakers..."
          className="flex-1 rounded-xl border border-slate-700 bg-slate-900/80 px-3 py-2 text-xs text-slate-100 focus:border-cyan-500 focus:outline-none"
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          className="flex h-8 w-8 items-center justify-center rounded-xl bg-cyan-600 text-white hover:bg-cyan-500 disabled:opacity-40"
        >
          <Send className="h-3.5 w-3.5" />
        </button>
      </form>
    </div>
  );
}
