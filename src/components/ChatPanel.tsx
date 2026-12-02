"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { cn } from "@/lib/format";
import { toChatPayload, type DashboardSnapshot } from "@/lib/water/view";
interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  error?: boolean;
}

type Engine = "llm" | "rules" | null;

interface ChatPanelProps {
  snapshots: DashboardSnapshot[];
  pending: { question: string; nonce: number } | null;
  className?: string;
}

let messageCounter = 0;
function nextId(): string {
  messageCounter += 1;
  return `msg-${messageCounter}`;
}

export function ChatPanel({ snapshots, pending, className }: ChatPanelProps) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [engine, setEngine] = useState<Engine>(null);

  const messagesRef = useRef<Message[]>([]);
  const loadingRef = useRef(false);
  const snapshotsRef = useRef(snapshots);
  const scrollRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const lastNonce = useRef(0);

  snapshotsRef.current = snapshots;

  const send = useCallback(async (raw: string) => {
    const text = raw.trim().slice(0, 1000);
    if (!text || loadingRef.current) return;

    const userMessage: Message = { id: nextId(), role: "user", content: text };
    const next = [...messagesRef.current, userMessage];
    messagesRef.current = next;
    setMessages(next);
    setInput("");
    loadingRef.current = true;
    setLoading(true);

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: next
            .filter((m) => !m.error)
            .map(({ role, content }) => ({ role, content })),
          snapshots: toChatPayload(snapshotsRef.current),
        }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(
          typeof data?.error === "string" ? data.error : `Request failed (${response.status})`,
        );
      }

      const assistant: Message = {
        id: nextId(),
        role: "assistant",
        content:
          typeof data?.reply === "string" && data.reply.trim()
            ? data.reply
            : "I couldn't produce an answer for that. Try rephrasing the question.",
      };

      const withReply = [...messagesRef.current, assistant];
      messagesRef.current = withReply;
      setMessages(withReply);
      if (data?.engine === "llm" || data?.engine === "rules") setEngine(data.engine);
    } catch (error) {
      const assistant: Message = {
        id: nextId(),
        role: "assistant",
        error: true,
        content: `I couldn't reach the assistant. ${
          error instanceof Error ? error.message : "Check the server logs."
        }`,
      };
      const withError = [...messagesRef.current, assistant];
      messagesRef.current = withError;
      setMessages(withError);
    } finally {
      loadingRef.current = false;
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!pending || pending.nonce === lastNonce.current) return;
    lastNonce.current = pending.nonce;
    void send(pending.question);
  }, [pending, send]);

  useEffect(() => {
    const element = scrollRef.current;
    if (element) element.scrollTo({ top: element.scrollHeight, behavior: "smooth" });
  }, [messages, loading]);

  useEffect(() => {
    const element = textareaRef.current;
    if (!element) return;
    element.style.height = "auto";
    element.style.height = `${Math.min(element.scrollHeight, 96)}px`;
  }, [input]);

  const suggestions = useMemo(() => {
    const first = snapshots[0]?.source.name;
    const second = snapshots[1]?.source.name;
    const flagged = snapshots.find((s) => s.assessment.level === "unsafe");
    return [
      flagged
        ? `Why is ${flagged.source.name} flagged?`
        : `Why is ${first ?? "Source A"} safe?`,
      "Compare both sources",
      "How do I reduce turbidity?",
      second ? `Is ${second} safe to drink?` : "Which treatment should I use?",
    ];
  }, [snapshots]);

  return (
    <section className={cn("panel flex min-h-0 flex-col overflow-hidden", className)}>
      <header className="flex items-center gap-3 border-b border-white/[0.06] px-4 py-3.5">
        <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-aqua/10 text-aqua ring-1 ring-aqua/20">
          <BotIcon />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h2 className="truncate text-sm font-semibold">Water assistant</h2>
            <span
              className={cn(
                "shrink-0 rounded-full border px-1.5 py-0.5 text-[8px] font-semibold uppercase tracking-wider",
                engine === "llm"
                  ? "border-aqua/25 bg-aqua/10 text-aqua"
                  : engine === "rules"
                    ? "border-sky-400/25 bg-sky-400/10 text-sky-300"
                    : "border-emerald-400/25 bg-emerald-400/10 text-emerald-300",
              )}
            >
              {engine === "llm" ? "AI model" : engine === "rules" ? "Rules" : "Live"}
            </span>
          </div>
          <p className="truncate text-[10px] text-muted">
            Grounded in the latest readings from both kits
          </p>
        </div>
      </header>

      <div
        ref={scrollRef}
        aria-live="polite"
        className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4"
      >
        {messages.length === 0 ? (
          <EmptyState
            suggestions={suggestions}
            disabled={loading}
            onPick={(question) => void send(question)}
          />
        ) : null}

        {messages.map((message) => (
          <MessageBubble key={message.id} message={message} />
        ))}

        {loading ? <TypingBubble /> : null}
      </div>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          void send(input);
        }}
        className="border-t border-white/[0.06] p-3"
      >
        <div className="flex items-end gap-2 rounded-xl border border-white/10 bg-white/[0.03] p-1.5 transition-colors focus-within:border-aqua/40">
          <textarea
            ref={textareaRef}
            value={input}
            rows={1}
            maxLength={1000}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                void send(input);
              }
            }}
            placeholder="Ask why water was flagged, or what to do…"
            className="max-h-24 min-h-[34px] flex-1 resize-none bg-transparent px-2 py-1.5 text-[12.5px] leading-relaxed text-ink outline-none placeholder:text-slate-500"
          />
          <button
            type="submit"
            disabled={!input.trim() || loading}
            aria-label="Send message"
            className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-aqua text-abyss transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-30"
          >
            <SendIcon />
          </button>
        </div>
        <p className="mt-2 text-center text-[9px] text-slate-500">
          Sensor-based guidance, not a laboratory certificate.
        </p>
      </form>
    </section>
  );
}

function EmptyState({
  suggestions,
  onPick,
  disabled,
}: {
  suggestions: string[];
  onPick: (question: string) => void;
  disabled: boolean;
}) {
  return (
    <div className="pt-1">
      <div className="rounded-2xl border border-white/[0.06] bg-white/[0.025] p-4">
        <p className="text-[13px] font-medium">
          Ask me anything about the current readings.
        </p>
        <p className="mt-1 text-[11.5px] leading-relaxed text-slate-400">
          I can explain a safe/unsafe classification, break down pH, turbidity and
          TDS, compare the two sources, or turn the treatment plan into step-by-step
          advice.
        </p>
      </div>
      <div className="mt-3 space-y-2">
        {suggestions.map((suggestion) => (
          <button
            key={suggestion}
            type="button"
            disabled={disabled}
            onClick={() => onPick(suggestion)}
            className="flex w-full items-center justify-between gap-2 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2 text-left text-[11.5px] text-slate-300 transition-colors hover:border-aqua/25 hover:bg-aqua/[0.06] hover:text-white disabled:opacity-50"
          >
            <span>{suggestion}</span>
            <span className="text-aqua/70">→</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function MessageBubble({ message }: { message: Message }) {
  const isUser = message.role === "user";
  return (
    <div className={cn("flex gap-2.5", isUser && "flex-row-reverse")}>
      <div
        className={cn(
          "mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full text-[10px] font-semibold",
          isUser
            ? "bg-white/10 text-slate-200"
            : message.error
              ? "bg-rose-400/10 text-rose-300 ring-1 ring-rose-400/20"
              : "bg-aqua/10 text-aqua ring-1 ring-aqua/20",
        )}
      >
        {isUser ? "You" : message.error ? "!" : <BotIcon small />}
      </div>
      <div
        className={cn(
          "max-w-[86%] rounded-2xl border px-3.5 py-2.5",
          isUser
            ? "rounded-tr-sm border-aqua/20 bg-aqua/[0.09]"
            : message.error
              ? "rounded-tl-sm border-rose-400/20 bg-rose-500/[0.06]"
              : "rounded-tl-sm border-white/[0.06] bg-white/[0.03]",
        )}
      >
        {isUser ? (
          <p className="whitespace-pre-wrap text-[12.5px] leading-relaxed">
            {message.content}
          </p>
        ) : (
          <RichText text={message.content} />
        )}
      </div>
    </div>
  );
}

function TypingBubble() {
  return (
    <div className="flex gap-2.5">
      <div className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-aqua/10 text-aqua ring-1 ring-aqua/20">
        <BotIcon small />
      </div>
      <div className="flex items-center gap-1 rounded-2xl rounded-tl-sm border border-white/[0.06] bg-white/[0.03] px-3.5 py-3">
        {[0, 150, 300].map((delay) => (
          <span
            key={delay}
            className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400"
            style={{ animationDelay: `${delay}ms` }}
          />
        ))}
      </div>
    </div>
  );
}

function RichText({ text }: { text: string }) {
  const lines = text.split("\n");
  return (
    <div className="space-y-1.5">
      {lines.map((line, index) => {
        if (!line.trim()) return <div key={index} className="h-0.5" />;
        const bullet = /^\s*-\s+/.test(line);
        const numbered = /^\s*\d+\.\s+/.test(line);
        const content = line.replace(/^\s*-\s+/, "");
        return (
          <p
            key={index}
            className={cn(
              "text-[12.5px] leading-relaxed text-slate-200",
              (bullet || numbered) && "pl-2.5",
            )}
          >
            {bullet ? <span className="mr-1.5 text-aqua">•</span> : null}
            {renderInline(content)}
          </p>
        );
      })}
    </div>
  );
}

function renderInline(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*|_[^_\n]+_)/g);
  return parts.map((part, index) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={index} className="font-semibold text-white">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("_") && part.endsWith("_") && part.length > 2) {
      return (
        <em key={index} className="text-slate-400">
          {part.slice(1, -1)}
        </em>
      );
    }
    return <span key={index}>{part}</span>;
  });
}

function BotIcon({ small }: { small?: boolean }) {
  return (
    <svg
      width={small ? 13 : 18}
      height={small ? 13 : 18}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M12 8V4H8" />
      <rect x="4" y="8" width="16" height="12" rx="3" />
      <path d="M2 14h2M20 14h2M9 13v2M15 13v2" />
    </svg>
  );
}

function SendIcon() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="m5 12 14-7-4.5 14L12 13z" />
    </svg>
  );
}
