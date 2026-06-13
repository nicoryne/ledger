import { useEffect, useRef, useState } from "react";

import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { DynamicChart } from "./DynamicChart";

/** A single message in the transcript stream. */
export interface ChatMessage {
  id: string;
  conversation_id?: string;
  role: "user" | "assistant";
  content: string;
  timestamp: string;
}

interface ChatStreamProps {
  messages: ChatMessage[];
  isThinking?: boolean;
  userName?: string;
  onContinueTools?: () => void;
}

/**
 * ChatStream — Transcript-style message log.
 *
 * User messages:      "USER //"     prefix, JetBrains Mono
 * Assistant messages:  "LEDGER //"  prefix, Playfair Display
 *
 * Auto-scrolls to the latest message.
 */
export function ChatStream({ messages, isThinking, userName = "USER", onContinueTools }: ChatStreamProps) {
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  return (
    <div
      id="chat-stream"
      className="flex-1 overflow-y-auto px-6 py-8 md:px-12 lg:px-20"
    >
      {messages.length === 0 ? (
        <EmptyState />
      ) : (
        <div className="max-w-3xl mx-auto space-y-0">
          {messages.map((msg) => (
            <MessageEntry key={msg.id} message={msg} userName={userName} onContinueTools={onContinueTools} />
          ))}
          {isThinking && <ThinkingIndicator />}
        </div>
      )}
      <div ref={endRef} />
    </div>
  );
}

const THINKING_MESSAGES = [
  "Doing math really, really fast...",
  "Brewing some digital coffee...",
  "Connecting the dots...",
  "Reticulating splines...",
  "Consulting the ancient scrolls...",
  "Aligning semantic vectors...",
  "Pondering the meaning of life...",
  "Waking up the hamsters...",
  "Thinking outside the box...",
  "Synthesizing thoughts...",
];

function ThinkingIndicator() {
  const [msgIndex, setMsgIndex] = useState<number>(() => Math.floor(Math.random() * THINKING_MESSAGES.length));

  useEffect(() => {
    const interval = setInterval(() => {
      setMsgIndex((prev: number) => (prev + 1) % THINKING_MESSAGES.length);
    }, 2500);
    return () => clearInterval(interval);
  }, []);

  return (
    <div className="py-5 animate-[fade-in_0.3s_ease-out]">
      <div className="flex items-baseline gap-4 mb-2">
        <span className="font-mono text-xs tracking-widest uppercase font-semibold text-accent-dim">
          LEDGER //
        </span>
      </div>
      <div className="flex items-center gap-3 h-7">
        <div className="w-2 h-2 rounded-full bg-accent animate-pulse" />
        <span 
          key={msgIndex} 
          className="font-serif text-[15px] text-charcoal/50 dark:text-cream/50 italic animate-[fade-in_0.4s_ease-out]"
        >
          {THINKING_MESSAGES[msgIndex]}
        </span>
      </div>
    </div>
  );
}

/** Single message entry in the transcript. */
function MessageEntry({ message, userName, onContinueTools }: { message: ChatMessage; userName: string; onContinueTools?: () => void }) {
  const isUser = message.role === "user";
  
  // Parse custom action tags
  const hasContinueTools = message.content.includes("[ACTION:CONTINUE_TOOLS]");
  const displayContent = message.content.replace(/\[ACTION:CONTINUE_TOOLS\]/g, "").trim();

  return (
    <article
      className="
        border-b border-charcoal/10 dark:border-cream/10
        py-5
        animate-[fade-in_0.3s_ease-out]
      "
    >
      {/* Header: role prefix + timestamp */}
      <div className="flex items-baseline gap-4 mb-2">
        <span
          className={`
            font-mono text-xs tracking-widest uppercase font-semibold
            ${isUser ? "text-charcoal/60 dark:text-cream/60" : "text-accent-dim"}
          `}
        >
          {isUser ? `${userName} //` : "LEDGER //"}
        </span>
        <time
          className="font-mono text-[10px] tracking-wider text-charcoal/30 dark:text-cream/30"
          dateTime={message.timestamp}
        >
          {message.timestamp}
        </time>
      </div>

      {/* Message body */}
      <div
        className={`
          leading-relaxed
          ${
            isUser
              ? "font-serif text-lg text-charcoal/90 dark:text-cream/90 pl-0"
              : "font-serif text-lg text-charcoal dark:text-cream pl-0"
          }
        `}
      >
        <ReactMarkdown
          remarkPlugins={[remarkGfm]}
          components={{
            p: ({node, ...props}) => <p className="mb-4 last:mb-0 leading-[1.8]" {...props} />,
            strong: ({node, ...props}) => <strong className="font-bold text-accent" {...props} />,
            em: ({node, ...props}) => <em className="italic" {...props} />,
            ul: ({node, ...props}) => <ul className="list-disc pl-6 mb-4 space-y-2" {...props} />,
            ol: ({node, ...props}) => <ol className="list-decimal pl-6 mb-4 space-y-2" {...props} />,
            li: ({node, ...props}) => <li className="pl-1" {...props} />,
            h1: ({node, ...props}) => <h1 className="text-2xl font-bold mt-6 mb-3 font-serif" {...props} />,
            h2: ({node, ...props}) => <h2 className="text-xl font-bold mt-5 mb-3 font-serif" {...props} />,
            h3: ({node, ...props}) => <h3 className="text-lg font-bold mt-4 mb-2 font-serif" {...props} />,
            code: ({node, inline, className, children, ...props}: any) => {
              const childrenStr = String(children);
              // Handle LLM sometimes using "json" instead of "json_chart" for charts
              const isChartClass = className === "language-json_chart";
              const isFallbackChart = className === "language-json" && childrenStr.trim().startsWith('{"type"');

              if (!inline && (isChartClass || isFallbackChart)) {
                return <DynamicChart jsonStr={childrenStr} />;
              }
              return inline 
                ? <code className="font-mono text-[0.85em] bg-charcoal/5 dark:bg-cream/5 px-1.5 py-0.5 rounded text-accent" {...props}>{children}</code>
                : <pre className="font-mono text-sm bg-charcoal/[0.03] dark:bg-cream/[0.03] p-4 rounded-md overflow-x-auto mb-4 border border-charcoal/10 dark:border-cream/10"><code {...props}>{children}</code></pre>;
            },
            blockquote: ({node, ...props}) => <blockquote className="border-l-4 border-accent pl-4 italic text-charcoal/70 dark:text-cream/70 mb-4" {...props} />
          }}
        >
          {displayContent}
        </ReactMarkdown>
        {hasContinueTools && onContinueTools && (
          <div className="mt-6">
            <button
              onClick={onContinueTools}
              className="px-6 py-2 border border-accent/20 bg-accent/5 hover:bg-accent/10 text-accent rounded-full font-sans text-sm tracking-wide font-medium transition-colors shadow-sm"
            >
              Continue Tool Execution
            </button>
          </div>
        )}
      </div>
    </article>
  );
}

/** Empty state shown when no messages exist. */
function EmptyState() {
  return (
    <div className="max-w-3xl mx-auto flex flex-col items-center justify-center h-full text-center">
      {/* Decorative top ornament */}
      <div className="flex items-center gap-4 mb-8">
        <div className="w-12 h-px bg-charcoal/20 dark:bg-cream/20" />
        <span className="font-mono text-[10px] tracking-[0.5em] uppercase text-charcoal/25 dark:text-cream/25">
          ◆
        </span>
        <div className="w-12 h-px bg-charcoal/20 dark:bg-cream/20" />
      </div>

      {/* Title block */}
      <h1 className="font-serif text-5xl md:text-7xl font-bold text-charcoal dark:text-cream tracking-tight mb-3">
        Project Ledger
      </h1>

      {/* Accent rule */}
      <div className="w-20 h-0.5 bg-accent mb-6" />

      <p className="font-mono text-xs tracking-[0.3em] uppercase text-charcoal/40 dark:text-cream/40 mb-16">
        Offline-First AI Workspace
      </p>

      {/* Subtle instructions in a bordered box */}
      <div className="border border-charcoal/10 dark:border-cream/10 px-8 py-5">
        <div className="font-mono text-xs text-charcoal/35 dark:text-cream/35 space-y-2">
          <p>
            <span className="text-charcoal/50 dark:text-cream/50 font-medium">01</span>
            <span className="mx-3 text-charcoal/15 dark:text-cream/15">—</span>
            Type a command below to begin
          </p>
          <p>
            <span className="text-charcoal/50 dark:text-cream/50 font-medium">02</span>
            <span className="mx-3 text-charcoal/15 dark:text-cream/15">—</span>
            Toggle the microphone for voice input
          </p>
        </div>
      </div>
    </div>
  );
}
