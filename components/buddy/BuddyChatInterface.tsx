"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import {
  Bot,
  Download,
  Loader2,
  MessageSquarePlus,
  Send,
  Sparkles,
  Trash2,
  TrendingUp,
  User as UserIcon,
} from "lucide-react";
import type { BuddyChartSpec } from "@/database/models/chat.model";
import BuddyMarkdown from "@/components/buddy/BuddyMarkdown";
import BuddyChart from "@/components/buddy/BuddyChart";
import { toast } from "sonner";

export interface ChatMessageItem {
  id: string;
  role: "user" | "assistant";
  content: string;
  toolsUsed?: string[];
  charts?: BuddyChartSpec[];
  sources?: string[];
}

export interface ChatSessionSummary {
  id: string;
  title: string;
  stockContext?: string | null;
  updatedAt?: string;
}

const DEFAULT_PROMPTS = [
  "Analyze AAPL fundamentals, technicals, and 30-day ARIMA prediction with SHAP/LIME drivers",
  "Compare NVDA vs AMD vs MSFT on returns, volatility, and valuation",
  "Analyze my watchlist portfolio and run a 1-year SMA-20 backtest",
  "Summarize the latest news and sentiment for TSLA",
];

function downloadReport(title: string, content: string, stockContext?: string) {
  const header = `# Market Scope — Buddy Financial Research Report\nGenerated: ${new Date().toISOString()}\n${
    stockContext ? `Stock Context: ${stockContext}\n` : ""
  }\n---\n\n`;
  const blob = new Blob([header + content], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${(stockContext || title || "buddy-research")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")}-report.md`;
  a.click();
  URL.revokeObjectURL(url);
}

export default function BuddyChatInterface({
  compact = false,
}: {
  compact?: boolean;
}) {
  const pathname = usePathname();
  const routeSymbolMatch = pathname?.match(/^\/stocks\/([^/]+)/i);
  const routeSymbol = routeSymbolMatch ? routeSymbolMatch[1].toUpperCase() : "";

  const [sessions, setSessions] = useState<ChatSessionSummary[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | undefined>();
  const [stockContext, setStockContext] = useState<string>(routeSymbol);
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [input, setInput] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [statusText, setStatusText] = useState<string>("");
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (routeSymbol) {
      setStockContext(routeSymbol);
    }
  }, [routeSymbol]);

  const loadSessions = async () => {
    try {
      const res = await fetch("/api/buddy/sessions");
      if (!res.ok) return;
      const data = await res.json();
      setSessions(data.sessions ?? []);
    } catch {
      // ignore initial fetch errors
    }
  };

  useEffect(() => {
    loadSessions();
  }, []);

  useEffect(() => {
    scrollRef.current?.scrollTo({
      top: scrollRef.current.scrollHeight,
      behavior: "smooth",
    });
  }, [messages, statusText]);

  const selectSession = async (id: string) => {
    try {
      const res = await fetch(`/api/buddy/sessions/${id}`);
      if (!res.ok) return;
      const data = await res.json();
      setActiveSessionId(data.session.id);
      setMessages(data.session.messages ?? []);
      if (data.session.stockContext) {
        setStockContext(data.session.stockContext);
      }
    } catch {
      toast.error("Failed to load conversation");
    }
  };

  const startNewChat = () => {
    setActiveSessionId(undefined);
    setMessages([]);
    setStatusText("");
  };

  const deleteSession = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    try {
      await fetch(`/api/buddy/sessions/${id}`, { method: "DELETE" });
      setSessions((prev) => prev.filter((s) => s.id !== id));
      if (activeSessionId === id) {
        startNewChat();
      }
    } catch {
      toast.error("Failed to delete conversation");
    }
  };

  const sendMessage = async (textOverride?: string) => {
    const text = (textOverride ?? input).trim();
    if (!text || isStreaming) return;

    setInput("");
    setIsStreaming(true);
    setStatusText("Thinking & selecting research tools...");

    const userMsg: ChatMessageItem = {
      id: crypto.randomUUID(),
      role: "user",
      content: text,
    };
    const assistantMsgId = crypto.randomUUID();
    const placeholderAssistant: ChatMessageItem = {
      id: assistantMsgId,
      role: "assistant",
      content: "",
    };

    setMessages((prev) => [...prev, userMsg, placeholderAssistant]);

    try {
      const res = await fetch("/api/buddy/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: text,
          sessionId: activeSessionId,
          stockContext: stockContext.trim().toUpperCase() || undefined,
        }),
      });

      if (!res.ok || !res.body) {
        throw new Error("Failed to connect to Buddy");
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const lines = buffer.split("\n\n");
        buffer = lines.pop() ?? "";

        for (const block of lines) {
          const dataLine = block
            .split("\n")
            .find((l) => l.startsWith("data: "));
          if (!dataLine) continue;

          const event = JSON.parse(dataLine.slice(6));
          if (event.type === "session") {
            setActiveSessionId(event.sessionId);
          } else if (event.type === "status") {
            setStatusText(event.text);
          } else if (event.type === "meta") {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId
                  ? {
                      ...m,
                      toolsUsed: event.toolsUsed,
                      charts: event.charts,
                      sources: event.sources,
                    }
                  : m
              )
            );
          } else if (event.type === "chunk") {
            setStatusText("");
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId
                  ? { ...m, content: m.content + event.text }
                  : m
              )
            );
          } else if (event.type === "error") {
            toast.error(event.error || "Buddy encountered an error");
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId
                  ? {
                      ...m,
                      content:
                        m.content ||
                        `Sorry, I encountered an error: ${event.error}`,
                    }
                  : m
              )
            );
          } else if (event.type === "done") {
            loadSessions();
          }
        }
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Buddy request failed");
    } finally {
      setIsStreaming(false);
      setStatusText("");
    }
  };

  const contextPrompts = stockContext
    ? [
        `Full research report on ${stockContext} (fundamentals, technicals & news)`,
        `Run 30-day ARIMA prediction & SHAP/LIME explanation for ${stockContext}`,
        `Analyze ${stockContext} risk metrics and compare with MSFT`,
        `Summarize latest news sentiment for ${stockContext}`,
      ]
    : DEFAULT_PROMPTS;

  return (
    <div
      className={`flex ${
        compact ? "h-full flex-col" : "h-[calc(100vh-120px)] flex-col lg:flex-row"
      } gap-4`}
    >
      {/* Conversation History Sidebar (Full Mode) */}
      {!compact && (
        <aside className="w-full lg:w-72 shrink-0 bg-gray-800 border border-gray-600 rounded-lg p-3 flex flex-col gap-3 max-h-60 lg:max-h-none">
          <button
            type="button"
            onClick={startNewChat}
            className="yellow-btn w-full h-10 flex items-center justify-center gap-2 text-sm"
          >
            <MessageSquarePlus className="h-4 w-4" />
            <span>New Research Chat</span>
          </button>

          <div className="text-xs font-semibold uppercase tracking-wider text-gray-400 px-1">
            Recent Conversations
          </div>

          <div className="flex-1 overflow-y-auto space-y-1.5 pr-1">
            {sessions.length === 0 ? (
              <p className="text-xs text-gray-500 px-2 py-4 text-center">
                No saved conversations yet.
              </p>
            ) : (
              sessions.map((s) => (
                <div
                  key={s.id}
                  onClick={() => selectSession(s.id)}
                  className={`group flex items-center justify-between gap-2 px-3 py-2 rounded-md text-xs cursor-pointer transition-colors ${
                    activeSessionId === s.id
                      ? "bg-gray-700 text-yellow-400 border border-gray-500"
                      : "text-gray-300 hover:bg-gray-700/60"
                  }`}
                >
                  <div className="truncate flex-1">
                    <div className="truncate font-medium">{s.title}</div>
                    {s.stockContext && (
                      <span className="text-[10px] text-gray-400 font-mono">
                        {s.stockContext}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={(e) => deleteSession(e, s.id)}
                    aria-label="Delete conversation"
                    className="opacity-0 group-hover:opacity-100 text-gray-400 hover:text-red-400 p-1"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
        </aside>
      )}

      {/* Main Chat Area */}
      <div className="flex-1 flex flex-col bg-gray-800 border border-gray-600 rounded-lg overflow-hidden min-h-0">
        {/* Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-gray-600 bg-gray-800/90">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-full bg-yellow-500/20 border border-yellow-500/40 flex items-center justify-center">
              <Bot className="h-4 w-4 text-yellow-400" />
            </div>
            <div>
              <div className="text-sm font-bold text-gray-100 flex items-center gap-1.5">
                Buddy
                <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-yellow-500/20 text-yellow-400">
                  MarketScope AI
                </span>
              </div>
              <div className="text-[11px] text-gray-400">
                Research Assistant • Not a trading bot
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1.5 bg-gray-700 border border-gray-600 rounded px-2.5 py-1">
              <TrendingUp className="h-3.5 w-3.5 text-yellow-400" />
              <input
                type="text"
                value={stockContext}
                onChange={(e) => setStockContext(e.target.value.toUpperCase())}
                placeholder="Context: e.g. AAPL"
                className="bg-transparent text-xs text-gray-100 placeholder:text-gray-400 w-24 focus:outline-none font-mono"
              />
            </div>
            {compact && (
              <button
                type="button"
                onClick={startNewChat}
                title="New Chat"
                className="p-1.5 rounded bg-gray-700 hover:bg-gray-600 text-gray-300"
              >
                <MessageSquarePlus className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        {/* Messages */}
        <div
          ref={scrollRef}
          className="flex-1 overflow-y-auto p-4 space-y-4 bg-[#141414]/60"
        >
          {messages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center max-w-xl mx-auto py-6 space-y-5">
              <div className="h-12 w-12 rounded-full bg-yellow-500/15 border border-yellow-500/30 flex items-center justify-center">
                <Sparkles className="h-6 w-6 text-yellow-400" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-gray-100">
                  Hi! I&apos;m Buddy, your Market Scope AI Researcher
                </h2>
                <p className="text-xs sm:text-sm text-gray-400 mt-1">
                  Ask me for live stock research, 30-day ARIMA forecasts with
                  SHAP/LIME explanations, news sentiment, stock comparisons, or
                  portfolio backtesting.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 w-full">
                {contextPrompts.map((prompt, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => sendMessage(prompt)}
                    className="text-left text-xs p-3 rounded-lg bg-gray-800 border border-gray-600 hover:border-yellow-500/60 text-gray-300 hover:text-gray-100 transition-colors cursor-pointer"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex gap-3 ${
                  msg.role === "user" ? "justify-end" : "justify-start"
                }`}
              >
                {msg.role === "assistant" && (
                  <div className="h-7 w-7 rounded-full bg-yellow-500/20 border border-yellow-500/40 flex items-center justify-center shrink-0 mt-1">
                    <Bot className="h-3.5 w-3.5 text-yellow-400" />
                  </div>
                )}

                <div
                  className={`max-w-[88%] rounded-lg px-4 py-3 ${
                    msg.role === "user"
                      ? "bg-yellow-500 text-gray-900 font-medium text-sm"
                      : "bg-gray-800 border border-gray-600 text-gray-200 w-full"
                  }`}
                >
                  {msg.role === "user" ? (
                    <p className="text-sm whitespace-pre-wrap">{msg.content}</p>
                  ) : (
                    <>
                      {msg.toolsUsed && msg.toolsUsed.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 mb-2">
                          {msg.toolsUsed.map((t) => (
                            <span
                              key={t}
                              className="text-[10px] font-mono px-2 py-0.5 rounded bg-gray-700 text-yellow-400 border border-gray-600"
                            >
                              {t}
                            </span>
                          ))}
                        </div>
                      )}

                      {msg.content ? (
                        <BuddyMarkdown content={msg.content} />
                      ) : (
                        <div className="flex items-center gap-2 text-xs text-gray-400">
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-yellow-400" />
                          <span>{statusText || "Generating research..."}</span>
                        </div>
                      )}

                      {msg.charts &&
                        msg.charts.map((chart, cIdx) => (
                          <BuddyChart key={cIdx} chart={chart} />
                        ))}

                      {msg.content && (
                        <div className="mt-3 pt-2 border-t border-gray-700 flex flex-wrap items-center justify-between gap-2">
                          <div className="text-[10px] text-gray-500">
                            {msg.sources && msg.sources.length > 0
                              ? `Sources: ${msg.sources.join(" • ")}`
                              : "Market Scope AI Research"}
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              downloadReport(
                                "market-scope-research",
                                msg.content,
                                stockContext
                              )
                            }
                            className="flex items-center gap-1 text-[11px] text-yellow-400 hover:text-yellow-300 cursor-pointer"
                          >
                            <Download className="h-3 w-3" />
                            <span>Download Report</span>
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </div>

                {msg.role === "user" && (
                  <div className="h-7 w-7 rounded-full bg-gray-700 border border-gray-600 flex items-center justify-center shrink-0 mt-1">
                    <UserIcon className="h-3.5 w-3.5 text-gray-300" />
                  </div>
                )}
              </div>
            ))
          )}
        </div>

        {/* Status Indicator */}
        {isStreaming && statusText && (
          <div className="px-4 py-1.5 bg-gray-800 border-t border-gray-700 flex items-center gap-2 text-xs text-yellow-400">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            <span>{statusText}</span>
          </div>
        )}

        {/* Input Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendMessage();
          }}
          className="p-3 border-t border-gray-600 bg-gray-800 flex items-center gap-2"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              stockContext
                ? `Ask Buddy about ${stockContext}, forecasts, news, or comparisons...`
                : "Ask Buddy about any stock, ARIMA forecast, news sentiment, or portfolio..."
            }
            disabled={isStreaming}
            className="flex-1 bg-gray-900 border border-gray-600 rounded-lg px-3.5 py-2.5 text-sm text-gray-100 placeholder:text-gray-500 focus:outline-none focus:border-yellow-500"
          />
          <button
            type="submit"
            disabled={isStreaming || !input.trim()}
            className="yellow-btn h-10 px-4 flex items-center gap-1.5 disabled:opacity-50"
          >
            {isStreaming ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
            <span className="hidden sm:inline text-sm">Send</span>
          </button>
        </form>
      </div>
    </div>
  );
}
