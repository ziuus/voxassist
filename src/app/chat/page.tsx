"use client";

import { useState, useRef, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import Link from "next/link";

type Message = {
  id: string;
  role: "user" | "assistant";
  content: string;
  sources?: { id: string; title: string; patientName?: string; date?: string }[];
  provider?: string;
};

const QUICK_PROMPTS = [
  "Summarize Priya Sharma's consultations",
  "What were the findings for headache and dizziness?",
  "List prescribed medications and treatment plans",
  "What ICD-10 and CPT billing codes were assigned?",
];

export default function ChatPage() {
  const [query, setQuery] = useState("");
  const [messages, setMessages] = useState<Message[]>([
    {
      id: "init",
      role: "assistant",
      content:
        "Hello, I am Dr. Vox, your clinical AI assistant. I have indexed your consultation recordings and structured medical reports.\n\nAsk about patient history, clinical findings, diagnoses, medications, or billing codes.",
    },
  ]);
  const [loading, setLoading] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, loading]);

  const handleSendQuery = async (queryText: string) => {
    if (!queryText.trim() || loading) return;

    const userMsg: Message = {
      id: Date.now().toString(),
      role: "user",
      content: queryText.trim(),
    };

    setMessages((prev) => [...prev, userMsg]);
    setQuery("");
    setLoading(true);

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: [...messages, userMsg] }),
      });

      const data = await response.json();
      setMessages((prev) => [
        ...prev,
        {
          id: (Date.now() + 1).toString(),
          role: "assistant",
          content: data.content || "No response received.",
          sources: data.sources || [],
          provider: data.provider,
        },
      ]);
    } catch (err: any) {
      setMessages((prev) => [
        ...prev,
        {
          id: (Date.now() + 1).toString(),
          role: "assistant",
          content: `Dr. Vox: Unable to complete request (${err.message}). Local fallback engaged.`,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    handleSendQuery(query);
  };

  const handleClearChat = () => {
    setMessages([
      {
        id: "init",
        role: "assistant",
        content:
          "Chat reset. Ask me anything about your patients, consultation transcripts, or medical reports.",
      },
    ]);
  };

  return (
    <div className="max-w-4xl mx-auto h-[calc(100vh-8rem)] flex flex-col px-4 py-4">
      {/* Minimal Header */}
      <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-white/10 shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
              Dr. Vox Clinical Assistant
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Retrieval-Augmented Medical Intelligence & Records Synthesis
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={handleClearChat}
            className="text-xs px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/5 transition"
          >
            Clear History
          </button>
        </div>
      </div>

      {/* Messages Scroll Area */}
      <div
        ref={scrollRef}
        className="flex-1 overflow-y-auto py-6 space-y-5 scrollbar-thin scrollbar-thumb-slate-200 dark:scrollbar-thumb-white/10"
      >
        <AnimatePresence initial={false}>
          {messages.map((msg) => (
            <motion.div
              key={msg.id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2 }}
              className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
            >
              <div
                className={`max-w-[90%] sm:max-w-[78%] rounded-2xl px-5 py-4 ${
                  msg.role === "user"
                    ? "bg-slate-900 dark:bg-emerald-600 text-white shadow-xs"
                    : "bg-slate-100 dark:bg-white/[0.04] border border-slate-200 dark:border-white/10 text-slate-800 dark:text-slate-200"
                }`}
              >
                <div className="text-[11px] font-semibold tracking-wider uppercase mb-1.5 opacity-60">
                  {msg.role === "user" ? "You" : "Dr. Vox"}
                </div>
                <div className="text-sm leading-relaxed whitespace-pre-wrap font-sans space-y-2">
                  {msg.content}
                </div>

                {msg.sources && msg.sources.length > 0 && (
                  <div className="mt-3 pt-3 border-t border-slate-300/40 dark:border-white/10 flex flex-wrap items-center gap-1.5">
                    <span className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400 mr-1">
                      Referenced Encounters:
                    </span>
                    {msg.sources.map((src) => (
                      <Link
                        key={src.id}
                        href={`/recordings/${src.id}`}
                        className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-md bg-white/70 dark:bg-white/10 border border-slate-300 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:border-emerald-500 dark:hover:border-emerald-400 transition"
                      >
                        📄 {src.title}
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            </motion.div>
          ))}
        </AnimatePresence>

        {loading && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="flex justify-start"
          >
            <div className="bg-slate-100 dark:bg-white/[0.04] border border-slate-200 dark:border-white/10 rounded-2xl px-4 py-3 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <div className="w-2 h-2 rounded-full bg-emerald-500 animate-ping" />
              <span>Analyzing medical records & synthesizing response...</span>
            </div>
          </motion.div>
        )}
      </div>

      {/* Quick Prompts Bar */}
      <div className="pt-2 pb-2">
        <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-none">
          {QUICK_PROMPTS.map((prompt) => (
            <button
              key={prompt}
              disabled={loading}
              onClick={() => handleSendQuery(prompt)}
              className="text-xs px-3 py-1.5 rounded-full border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 text-slate-600 dark:text-slate-300 hover:border-emerald-500 dark:hover:border-emerald-400 whitespace-nowrap transition disabled:opacity-50"
            >
              {prompt}
            </button>
          ))}
        </div>
      </div>

      {/* Input Box */}
      <div className="pt-2 shrink-0">
        <form onSubmit={handleSubmit} className="relative flex items-center">
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            disabled={loading}
            placeholder="Ask Dr. Vox about patients, symptoms, diagnoses, or medications..."
            className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 px-5 py-3.5 pr-24 text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 transition shadow-2xs"
          />
          <button
            type="submit"
            disabled={!query.trim() || loading}
            className="absolute right-2 px-4 py-2 rounded-xl bg-slate-900 dark:bg-emerald-600 text-white text-xs font-semibold hover:opacity-90 active:scale-95 disabled:opacity-40 disabled:hover:opacity-40 transition shadow-xs"
          >
            {loading ? "..." : "Send"}
          </button>
        </form>
        <div className="mt-2 text-center text-[10px] text-slate-400 dark:text-slate-500">
          Dr. Vox synthesized responses are for clinical assistance only. Always verify patient data.
        </div>
      </div>
    </div>
  );
}
