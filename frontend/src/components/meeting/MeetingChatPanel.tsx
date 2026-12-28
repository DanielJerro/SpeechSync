"use client";

import React, { useEffect, useRef, useState } from "react";
import { CheckCheck, Send, Smile } from "lucide-react";
import type { ChatMessage } from "@/types/speechsync";

interface MeetingChatPanelProps {
  messages: ChatMessage[];
  senderName: string;
  onSend: (text: string) => void;
}

const EMOJIS = ["👍", "👏", "✅", "🔥", "🎯", "💡"];

export function MeetingChatPanel({ messages, senderName, onSend }: MeetingChatPanelProps) {
  const [text, setText] = useState("");
  const [showEmojis, setShowEmojis] = useState(false);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    onSend(text.trim());
    setText("");
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex-1 space-y-2.5 overflow-y-auto pr-1">
        {messages.length === 0 ? (
          <div className="flex h-40 items-center justify-center rounded-xl border border-dashed border-slate-800 text-xs text-slate-500">
            No participant messages yet. Say hello!
          </div>
        ) : (
          messages.map((m) => {
            const mine = m.sender_name === senderName;
            return (
              <div key={m.id} className={`flex flex-col ${mine ? "items-end" : "items-start"}`}>
                <span className="mb-0.5 text-[10px] font-medium text-slate-400">{m.sender_name}</span>
                <div
                  className={`max-w-[85%] rounded-2xl px-3 py-2 text-xs ${
                    mine
                      ? "bg-indigo-600/30 text-slate-100"
                      : "border border-slate-800 bg-slate-900/75 text-slate-200"
                  }`}
                >
                  {m.message}
                </div>
                <div className="mt-0.5 flex items-center gap-1 text-[10px] text-slate-500">
                  <span>{new Date(m.created_at * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
                  <CheckCheck className="h-3 w-3 text-cyan-400" />
                </div>
              </div>
            );
          })
        )}
        <div ref={endRef} />
      </div>

      {showEmojis ? (
        <div className="mt-2 flex gap-1.5 rounded-xl border border-slate-800 bg-slate-900/90 p-1.5">
          {EMOJIS.map((em) => (
            <button
              key={em}
              type="button"
              onClick={() => {
                setText((t) => `${t}${em}`);
                setShowEmojis(false);
              }}
              className="rounded px-1.5 py-0.5 text-sm hover:bg-slate-800"
            >
              {em}
            </button>
          ))}
        </div>
      ) : null}

      <form onSubmit={submit} className="mt-3 flex items-center gap-2 border-t border-slate-800/80 pt-3">
        <button
          type="button"
          onClick={() => setShowEmojis((s) => !s)}
          className="flex h-8 w-8 items-center justify-center rounded-xl border border-slate-700 text-slate-400 hover:text-slate-200"
        >
          <Smile className="h-4 w-4" />
        </button>
        <input
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Message participants..."
          className="flex-1 rounded-xl border border-slate-700 bg-slate-900/80 px-3 py-2 text-xs text-slate-100 focus:border-indigo-500 focus:outline-none"
        />
        <button
          type="submit"
          disabled={!text.trim()}
          className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-600 text-white hover:bg-indigo-500 disabled:opacity-40"
        >
          <Send className="h-3.5 w-3.5" />
        </button>
      </form>
    </div>
  );
}
