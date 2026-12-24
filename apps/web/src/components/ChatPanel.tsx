"use client";

import { useChat } from "@ai-sdk/react";
import { Send, Wrench, Sparkles, Check, Loader2 } from "lucide-react";
import { useEffect, useRef } from "react";

const QUICK_PROMPTS = [
  "Order something spicy under ₹300 that arrives in 30 minutes",
  "Find me a high-rated South Indian place",
  "Make it two",
  "Preview my order",
];

interface ChatPanelProps {
  token: string;
  onToolFinish: () => void;
}

export function ChatPanel({ token, onToolFinish }: ChatPanelProps) {
  const bottomRef = useRef<HTMLDivElement>(null);

  const { messages, input, handleInputChange, handleSubmit, isLoading, append, error } = useChat({
    api: "/api/chat",
    headers: {
      Authorization: `Bearer ${token}`,
    },
    onFinish: () => {
      onToolFinish();
    },
  });

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm flex flex-col h-full overflow-hidden">
      {/* Header */}
      <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-full bg-orange-100 text-orange-600 flex items-center justify-center">
            <Sparkles className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Genie Assistant</h2>
            <p className="text-[11px] text-slate-500">Connected to /mcp (Streamable HTTP)</p>
          </div>
        </div>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {messages.length === 0 && (
          <div className="py-10 text-center space-y-4">
            <p className="text-sm text-slate-600">
              Tell Genie what you&apos;re craving. Your diet, allergens, and city are enforced
              automatically.
            </p>
            <div className="flex flex-wrap justify-center gap-2">
              {QUICK_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => append({ role: "user", content: prompt })}
                  className="text-xs bg-orange-50 hover:bg-orange-100 text-orange-800 border border-orange-200 rounded-full px-3 py-1.5 transition"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((m) => (
          <div
            key={m.id}
            className={`flex flex-col ${m.role === "user" ? "items-end" : "items-start"}`}
          >
            {/* Visible MCP Tool-Call Trace (G1) */}
            {m.toolInvocations && m.toolInvocations.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mb-1.5 max-w-[85%]">
                {m.toolInvocations.map((tool) => {
                  const done = tool.state === "result";
                  return (
                    <div
                      key={tool.toolCallId}
                      className="inline-flex items-center gap-1.5 text-[11px] px-2.5 py-1 rounded-full bg-slate-100 border border-slate-200 text-slate-700"
                      title={JSON.stringify(tool.args)}
                    >
                      <Wrench className="w-3 h-3 text-slate-500" />
                      <span className="font-mono font-medium">{tool.toolName}</span>
                      {done ? (
                        <Check className="w-3 h-3 text-emerald-600" />
                      ) : (
                        <Loader2 className="w-3 h-3 animate-spin text-orange-600" />
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {m.content && (
              <div
                className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm whitespace-pre-wrap leading-relaxed ${
                  m.role === "user"
                    ? "bg-orange-600 text-white rounded-br-sm"
                    : "bg-slate-100 text-slate-900 rounded-bl-sm"
                }`}
              >
                {m.content}
              </div>
            )}
          </div>
        ))}

        {error && (
          <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
            Error: {error.message}
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* Input */}
      <form onSubmit={handleSubmit} className="p-3 border-t border-slate-100 flex gap-2">
        <input
          value={input}
          onChange={handleInputChange}
          placeholder="Ask Genie to order food, swap dishes, or track your order..."
          className="flex-1 rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500"
        />
        <button
          type="submit"
          disabled={isLoading || !input.trim()}
          className="rounded-xl bg-orange-600 hover:bg-orange-700 text-white px-4 py-2.5 text-sm font-medium flex items-center gap-1.5 disabled:opacity-50 transition"
        >
          <Send className="w-4 h-4" />
          Send
        </button>
      </form>
    </div>
  );
}
