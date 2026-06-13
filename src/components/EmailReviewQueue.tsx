import { useState, useEffect, useCallback, useRef } from "react";
import { getEmailById, type EmailRecord, sendEmail } from "../services/email";
import { sendOllamaMessageStream } from "../services/ollama";
import { getPersona, formatPersonaPrompt } from "../services/persona";
import { searchMemory, formatRagContext } from "../services/memory";

interface EmailReviewQueueProps {
  emailIds: number[];
  onClose: () => void;
  onSend: (emailId: number, body: string) => void;
}

export function EmailReviewQueue({ emailIds, onClose, onSend }: EmailReviewQueueProps) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [currentEmail, setCurrentEmail] = useState<EmailRecord | null>(null);
  const [draft, setDraft] = useState("");
  const [isDrafting, setIsDrafting] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const streamCleanupRef = useRef<(() => void) | null>(null);

  const total = emailIds.length;
  const isDone = currentIndex >= total;

  // Load current email
  useEffect(() => {
    if (isDone) return;
    const loadAndDraft = async () => {
      setDraft("");
      setCurrentEmail(null);
      try {
        const email = await getEmailById(emailIds[currentIndex]);
        if (email) {
          setCurrentEmail(email);
          await generateDraft(email);
        } else {
          console.warn("Email not found for ID:", emailIds[currentIndex]);
        }
      } catch (e) {
        console.error("Failed to load or draft email:", e);
      }
    };
    loadAndDraft();
    
    return () => {
      if (streamCleanupRef.current) {
        streamCleanupRef.current();
        streamCleanupRef.current = null;
      }
    };
  }, [currentIndex, isDone, emailIds]);

  const generateDraft = async (email: EmailRecord, extraInstruction?: string) => {
    setIsDrafting(true);
    setDraft("");
    
    try {
      const persona = await getPersona();
      const personaPrompt = formatPersonaPrompt(persona);
      
      const query = `Email from ${email.from_addr} regarding ${email.subject}:\n${email.body_text}`;
      const searchResults = await searchMemory(query, 5);
      const ragContext = formatRagContext(searchResults);
      
      let prompt = `You are the user's AI assistant tasked with drafting an email reply.

# Original Email Context
From: ${email.from_addr}
To: ${email.to_addr || "Me"}
Subject: ${email.subject}
Message:
${email.body_text}

# Memory Context
The following are relevant past emails, documents, or conversations from the user's memory:
${ragContext || "No relevant memories found."}

# Task
Draft a highly contextual reply to the original email.
Analyze the provided Memory Context to identify the user's typical tone, formatting, and historical responses to similar topics.
Use the Persona rules to ensure the tone matches exactly.
Keep the draft concise, professional, and directly address the sender.
Output ONLY the raw body of the email. Do not include headers, signatures, or meta-commentary.`;

      if (extraInstruction) {
        prompt += `\n\nADDITIONAL INSTRUCTION: ${extraInstruction}`;
      }

      // Default model for background drafting
      const modelName = localStorage.getItem("chatModel") || "llama3.2:3b";

      const cleanup = await sendOllamaMessageStream(
        prompt,
        [],
        personaPrompt,
        ragContext,
        modelName,
        true,
        (chunk) => setDraft(prev => prev + chunk),
        (full) => {
          setDraft(full);
          setIsDrafting(false);
          streamCleanupRef.current = null;
        }
      );
      streamCleanupRef.current = cleanup;
    } catch (e) {
      console.error(e);
      setDraft("Error generating draft.");
      setIsDrafting(false);
    }
  };

  const handleApprove = useCallback(async () => {
    if (!currentEmail || isDrafting || isSending) return;
    
    setIsSending(true);
    try {
      const subject = currentEmail.subject.toLowerCase().startsWith("re:") 
        ? currentEmail.subject 
        : `Re: ${currentEmail.subject}`;
      
      await sendEmail(currentEmail.from_addr, subject, draft);
      onSend(currentEmail.id, draft);
      setCurrentIndex(prev => prev + 1);
    } catch (e) {
      console.error(e);
      alert(`Failed to send email: ${e}`);
    } finally {
      setIsSending(false);
    }
  }, [currentEmail, draft, isDrafting, isSending, onSend]);

  const handleDiscard = useCallback(() => {
    if (streamCleanupRef.current) {
      streamCleanupRef.current();
      streamCleanupRef.current = null;
    }
    setCurrentIndex(prev => prev + 1);
  }, []);

  const handleRegenerate = useCallback(() => {
    if (!currentEmail) return;
    if (streamCleanupRef.current) {
      streamCleanupRef.current();
      streamCleanupRef.current = null;
    }
    const instruction = prompt("Any specific instructions for the rewrite?", "Make it shorter");
    if (instruction) {
      generateDraft(currentEmail, instruction);
    }
  }, [currentEmail]);

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Cmd+Enter or Ctrl+Enter to Approve
      if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        handleApprove();
      }
      // Esc to Discard
      if (e.key === "Escape") {
        e.preventDefault();
        handleDiscard();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleApprove, handleDiscard]);

  if (isDone) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-12 bg-cream dark:bg-charcoal-deep">
        <h2 className="font-serif text-2xl mb-4 text-charcoal dark:text-cream">Queue Complete</h2>
        <p className="font-mono text-xs text-charcoal/40 dark:text-cream/40 mb-8">All selected emails have been reviewed.</p>
        <button onClick={onClose} className="font-mono text-xs tracking-widest uppercase border border-charcoal/20 dark:border-cream/20 px-6 py-3 hover:bg-charcoal/5 dark:hover:bg-cream/5 transition-colors cursor-pointer text-charcoal dark:text-cream">
          Back to Inbox
        </button>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col h-full bg-cream dark:bg-charcoal-deep text-charcoal dark:text-cream">
      {/* Top Bar */}
      <div className="flex-shrink-0 flex items-center justify-between px-6 py-4 border-b border-charcoal/10 dark:border-cream/10 bg-cream-dark dark:bg-charcoal-mid">
        <div className="flex items-center gap-4">
          <h2 className="font-mono text-xs tracking-[0.25em] uppercase text-charcoal/60 dark:text-cream/60">
            Review Queue
          </h2>
          <span className="font-mono text-[10px] text-accent font-semibold">
            {currentIndex + 1} OF {total}
          </span>
        </div>
        <button onClick={onClose} className="font-mono text-[10px] uppercase text-charcoal/40 dark:text-cream/40 hover:text-charcoal dark:hover:text-cream transition-colors cursor-pointer tracking-wider">
          Exit Queue
        </button>
      </div>

      {/* Split Pane */}
      <div className="flex-1 flex overflow-hidden">
        {/* Left: Original Email */}
        <div className="flex-1 flex flex-col border-r border-charcoal/10 dark:border-cream/10 bg-cream/50 dark:bg-charcoal-deep/50 overflow-y-auto">
          {currentEmail ? (
            <div className="p-8">
              <div className="mb-6 pb-6 border-b border-charcoal/10 dark:border-cream/10">
                <h3 className="font-serif text-xl font-bold mb-3">{currentEmail.subject || "(No Subject)"}</h3>
                <div className="font-mono text-[10px] text-charcoal/50 dark:text-cream/50 space-y-1">
                  <p>From: {currentEmail.from_addr}</p>
                  <p>Date: {new Date(currentEmail.date).toLocaleString()}</p>
                </div>
              </div>
              <div className="font-serif text-sm leading-relaxed whitespace-pre-wrap text-charcoal/90 dark:text-cream/90">
                {currentEmail.body_text}
              </div>
            </div>
          ) : (
            <div className="flex-1 flex items-center justify-center font-mono text-xs text-charcoal/30 dark:text-cream/30">
              Loading original email...
            </div>
          )}
        </div>

        {/* Right: Draft Editor */}
        <div className="flex-1 flex flex-col bg-cream dark:bg-charcoal-deep">
          <div className="flex items-center justify-between px-6 py-3 border-b border-charcoal/10 dark:border-cream/10">
            <span className="font-mono text-[10px] tracking-widest uppercase text-charcoal/40 dark:text-cream/40">
              AI Draft Reply
            </span>
            {isDrafting && (
              <span className="font-mono text-[10px] tracking-widest text-accent animate-pulse">
                DRAFTING...
              </span>
            )}
          </div>
          
          <div className="flex-1 p-6 relative">
            <textarea
              className="w-full h-full bg-transparent resize-none focus:outline-none font-serif text-base leading-relaxed text-charcoal dark:text-cream"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={isDrafting ? "AI is typing..." : "Type your reply..."}
            />
          </div>

          {/* Action Bar */}
          <div className="flex-shrink-0 p-4 border-t border-charcoal/10 dark:border-cream/10 bg-cream-dark dark:bg-charcoal-mid flex items-center gap-3">
            <button
              onClick={handleApprove}
              disabled={isDrafting || isSending || !draft.trim()}
              className="flex-1 font-mono text-xs tracking-widest uppercase bg-accent text-cream px-4 py-3 hover:bg-accent-dim disabled:opacity-50 transition-colors cursor-pointer"
            >
              {isSending ? "SENDING..." : "Approve & Send (Cmd+Enter)"}
            </button>
            <button
              onClick={handleRegenerate}
              disabled={isDrafting}
              className="font-mono text-xs tracking-widest uppercase border border-charcoal/20 dark:border-cream/20 px-6 py-3 hover:bg-charcoal/5 dark:hover:bg-cream/5 disabled:opacity-50 transition-colors cursor-pointer"
            >
              Regenerate
            </button>
            <button
              onClick={handleDiscard}
              className="font-mono text-xs tracking-widest uppercase border border-charcoal/20 dark:border-cream/20 px-6 py-3 hover:bg-red-500/10 hover:text-red-500 hover:border-red-500/20 transition-colors cursor-pointer text-charcoal/50 dark:text-cream/50"
            >
              Discard (Esc)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
